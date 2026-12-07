import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { HttpError } from '../lib/httpError';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';

const router = Router();
const categories = ['POWER_OUTAGE', 'PLANNED_MAINTENANCE', 'VOLTAGE_ISSUE', 'DAMAGED_INFRASTRUCTURE', 'OTHER'] as const;
const severities = ['LOW', 'MODERATE', 'HIGH', 'CRITICAL'] as const;
const statuses = ['ACTIVE', 'RESOLVED'] as const;

const reportFields = {
  id: true,
  description: true,
  category: true,
  severity: true,
  status: true,
  lat: true,
  lng: true,
  ward: true,
  street: true,
  startedAt: true,
  resolvedAt: true,
  createdAt: true,
  updatedAt: true,
};

const createReportBody = z.object({
  description: z.string().trim().min(8).max(500),
  category: z.enum(categories).default('POWER_OUTAGE'),
  severity: z.enum(severities).default('MODERATE'),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  ward: z.string().trim().max(80).nullable().optional(),
  street: z.string().trim().max(120).nullable().optional(),
  startedAt: z.string().datetime().transform((value) => new Date(value)).optional(),
}).strict();

const reportUpdateBody = createReportBody.partial()
  .omit({ category: true, severity: true, lat: true, lng: true })
  .extend({
    category: z.enum(categories).optional(),
    severity: z.enum(severities).optional(),
    lat: z.number().finite().min(-90).max(90).optional(),
    lng: z.number().finite().min(-180).max(180).optional(),
    status: z.enum(statuses).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');

const pageQuery = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  lat: z.coerce.number().finite().min(-90).max(90).optional(),
  lng: z.coerce.number().finite().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().finite().min(0.1).max(25).default(5),
}).refine((value) => (value.lat === undefined) === (value.lng === undefined), {
  message: 'Latitude and longitude must be provided together',
});
const idParams = z.object({ id: z.string().trim().min(1).max(100) });

function reportAreaWhere(lat: number, lng: number, radiusKm: number): Prisma.OutageReportWhereInput {
  const latDelta = radiusKm / 110.574;
  const lngDelta = Math.min(180, radiusKm / (111.32 * Math.max(0.01, Math.cos(lat * Math.PI / 180))));
  const minLng = lng - lngDelta;
  const maxLng = lng + lngDelta;
  let longitudeFilter: Prisma.OutageReportWhereInput;
  if (minLng < -180) {
    longitudeFilter = { OR: [{ lng: { gte: minLng + 360 } }, { lng: { lte: maxLng } }] };
  } else if (maxLng > 180) {
    longitudeFilter = { OR: [{ lng: { gte: minLng } }, { lng: { lte: maxLng - 360 } }] };
  } else {
    longitudeFilter = { lng: { gte: minLng, lte: maxLng } };
  }
  return {
    lat: { gte: Math.max(-90, lat - latDelta), lte: Math.min(90, lat + latDelta) },
    ...longitudeFilter,
  };
}

router.get('/', validate(pageQuery, 'query'), async (req, res, next) => {
  try {
    const { page, pageSize, lat, lng, radiusKm } = req.query as unknown as z.infer<typeof pageQuery>;
    const recentCutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const conditions: Prisma.OutageReportWhereInput[] = [{
      OR: [
        { status: 'ACTIVE' },
        { status: 'RESOLVED', createdAt: { gte: recentCutoff } },
      ],
    }];
    if (lat !== undefined && lng !== undefined) conditions.push(reportAreaWhere(lat, lng, radiusKm));
    const where: Prisma.OutageReportWhereInput = { AND: conditions };
    const [reports, total] = await Promise.all([
      prisma.outageReport.findMany({
        where,
        select: reportFields,
        orderBy: [{ status: 'asc' }, { startedAt: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.outageReport.count({ where }),
    ]);

    res.json({
      success: true,
      data: { reports, page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/mine', requireAuth, async (req, res, next) => {
  try {
    const reports = await prisma.outageReport.findMany({
      where: { reporterId: req.auth!.id },
      select: reportFields,
      orderBy: [{ status: 'asc' }, { startedAt: 'desc' }],
    });
    res.json({ success: true, data: { reports } });
  } catch (error) {
    next(error);
  }
});

router.post('/', requireAuth, validate(createReportBody), async (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof createReportBody>;
    const report = await prisma.$transaction(async (tx) => {
      const reporter = await tx.user.findUnique({
        where: { id: req.auth!.id },
        select: { city: true },
      });
      const createdReport = await tx.outageReport.create({
        data: { ...body, reporterId: req.auth!.id },
        select: reportFields,
      });
      const areaFilters: Prisma.UserWhereInput[] = [];
      if (reporter?.city) areaFilters.push({ city: reporter.city });
      if (body.ward) areaFilters.push({ ward: body.ward });
      if (areaFilters.length) {
        const recipients = await tx.user.findMany({
          where: {
            id: { not: req.auth!.id },
            OR: areaFilters,
          },
          select: { id: true },
        });
        if (recipients.length) {
          const area = body.ward ?? reporter?.city ?? 'your area';
          await tx.notification.createMany({
            data: recipients.map(({ id }) => ({
              userId: id,
              type: 'OUTAGE_REPORT',
              title: 'New outage report in your area',
              message: `${body.severity.toLowerCase()} severity ${body.category.toLowerCase().replaceAll('_', ' ')} reported in ${area}.`,
              href: '/outages',
            })),
          });
        }
      }
      return createdReport;
    });
    res.status(201).json({ success: true, data: { report } });
  } catch (error) {
    next(error);
  }
});

router.patch(
  '/:id',
  requireAuth,
  validate(idParams, 'params'),
  validate(reportUpdateBody),
  async (req, res, next) => {
    try {
      const { id } = req.params as z.infer<typeof idParams>;
      const existing = await prisma.outageReport.findUnique({
        where: { id },
        select: { id: true, reporterId: true, status: true, resolvedAt: true },
      });
      if (!existing) throw new HttpError('NOT_FOUND', 'Outage report not found');
      if (req.auth!.role !== 'ADMIN' && existing.reporterId !== req.auth!.id) {
        throw new HttpError('FORBIDDEN', 'You cannot update this outage report');
      }

      const body = req.body as z.infer<typeof reportUpdateBody>;
      const data: Prisma.OutageReportUpdateInput = { ...body };
      if (body.status === 'RESOLVED') data.resolvedAt = existing.resolvedAt ?? new Date();
      if (body.status === 'ACTIVE') data.resolvedAt = null;
      const report = await prisma.outageReport.update({
        where: { id },
        data,
        select: reportFields,
      });
      res.json({ success: true, data: { report } });
    } catch (error) {
      next(error);
    }
  },
);

export default router;
