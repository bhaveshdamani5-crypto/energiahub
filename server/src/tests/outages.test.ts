import express from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const mockPrisma = vi.hoisted(() => ({
  $transaction: vi.fn(),
  user: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
  },
  notification: {
    createMany: vi.fn(),
  },
  outageReport: {
    findMany: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock('../lib/prisma', () => ({ prisma: mockPrisma }));

import outagesRoutes from '../routes/outages';
import { signToken } from '../middleware/auth';
import { errorHandler, notFound } from '../middleware/error';

const app = express();
app.use(express.json());
app.use('/api/outages', outagesRoutes);
app.use(notFound);
app.use(errorHandler);

const reporterToken = signToken({ id: 'reporter-id', role: 'USER' });
const otherToken = signToken({ id: 'other-id', role: 'USER' });
const adminToken = signToken({ id: 'admin-id', role: 'ADMIN' });
const validReport = {
  description: 'Power is unavailable across the block.',
  category: 'POWER_OUTAGE',
  severity: 'HIGH',
  lat: 12.9716,
  lng: 77.5946,
  ward: 'Ward 12',
  street: 'MG Road',
};

function publicReport(id = 'report-1') {
  return {
    id,
    description: validReport.description,
    category: validReport.category,
    severity: validReport.severity,
    status: 'ACTIVE',
    lat: validReport.lat,
    lng: validReport.lng,
    ward: validReport.ward,
    street: validReport.street,
    startedAt: new Date('2026-12-01T10:00:00.000Z'),
    resolvedAt: null,
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    updatedAt: new Date('2026-12-01T10:00:00.000Z'),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockPrisma.$transaction.mockImplementation(async (callback) => callback(mockPrisma));
  mockPrisma.user.findUnique.mockResolvedValue({ city: 'Bengaluru' });
  mockPrisma.user.findMany.mockResolvedValue([{ id: 'neighbor-id' }]);
  mockPrisma.notification.createMany.mockResolvedValue({ count: 1 });
  mockPrisma.outageReport.findMany.mockResolvedValue([publicReport()]);
  mockPrisma.outageReport.count.mockResolvedValue(1);
  mockPrisma.outageReport.create.mockImplementation(async ({ data }) => ({
    ...publicReport(),
    description: data.description,
  }));
  mockPrisma.outageReport.findUnique.mockResolvedValue({
    id: 'report-1',
    reporterId: 'reporter-id',
    status: 'ACTIVE',
    resolvedAt: null,
  });
  mockPrisma.outageReport.update.mockImplementation(async ({ data }) => ({
    ...publicReport(),
    ...data,
  }));
});

describe('community outages API', () => {
  it('requires authentication and validates report creation and bounded pagination', async () => {
    const unauthenticated = await request(app).post('/api/outages').send(validReport);
    expect(unauthenticated.status).toBe(401);

    const invalid = await request(app)
      .post('/api/outages')
      .set('Authorization', `Bearer ${reporterToken}`)
      .send({ ...validReport, description: 'No', lat: 91 });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');

    const invalidPage = await request(app).get('/api/outages?page=0&pageSize=500');
    expect(invalidPage.status).toBe(400);
    expect(mockPrisma.outageReport.findMany).not.toHaveBeenCalled();
  });

  it('creates reports and returns paginated public data without reporter identity', async () => {
    const created = await request(app)
      .post('/api/outages')
      .set('Authorization', `Bearer ${reporterToken}`)
      .send(validReport);
    expect(created.status).toBe(201);
    expect(created.body.data.report).toMatchObject({
      description: validReport.description,
      severity: 'HIGH',
      status: 'ACTIVE',
    });
    expect(created.body.data.report).not.toHaveProperty('reporterId');
    expect(mockPrisma.outageReport.create.mock.calls[0][0].data.reporterId).toBe('reporter-id');
    expect(mockPrisma.user.findMany).toHaveBeenCalledWith({
      where: { id: { not: 'reporter-id' }, OR: [{ city: 'Bengaluru' }, { ward: 'Ward 12' }] },
      select: { id: true },
    });
    expect(mockPrisma.notification.createMany).toHaveBeenCalledWith({
      data: [{
        userId: 'neighbor-id',
        type: 'OUTAGE_REPORT',
        title: 'New outage report in your area',
        message: 'high severity power outage reported in Ward 12.',
        href: '/outages',
      }],
    });

    mockPrisma.outageReport.findMany.mockResolvedValue([publicReport()]);
    mockPrisma.outageReport.count.mockResolvedValue(2);
    const page = await request(app).get('/api/outages?page=1&pageSize=1');
    expect(page.status).toBe(200);
    expect(page.body.data).toMatchObject({ page: 1, pageSize: 1, total: 2, totalPages: 2 });
    expect(page.body.data.reports).toHaveLength(1);
    expect(page.body.data.reports[0]).not.toHaveProperty('reporterId');
    expect(JSON.stringify(page.body)).not.toContain('reporter-id');
    expect(mockPrisma.outageReport.findMany.mock.calls[0][0].take).toBe(1);
    expect(mockPrisma.outageReport.findMany.mock.calls[0][0].select).not.toHaveProperty('reporterId');

    const mine = await request(app)
      .get('/api/outages/mine')
      .set('Authorization', `Bearer ${reporterToken}`);
    expect(mine.status).toBe(200);
    expect(mine.body.data.reports[0]).not.toHaveProperty('reporterId');
    expect(mockPrisma.outageReport.findMany.mock.calls[1][0].where.reporterId).toBe('reporter-id');
  });

  it('filters public outage reports around a selected locality', async () => {
    const response = await request(app).get('/api/outages?lat=12.9716&lng=77.5946&radiusKm=5&pageSize=100');

    expect(response.status).toBe(200);
    const where = mockPrisma.outageReport.findMany.mock.calls[0][0].where;
    expect(where.AND[1].lat.gte).toBeLessThan(12.9716);
    expect(where.AND[1].lat.lte).toBeGreaterThan(12.9716);
    expect(where.AND[1].lng.gte).toBeLessThan(77.5946);
    expect(where.AND[1].lng.lte).toBeGreaterThan(77.5946);
    expect(mockPrisma.outageReport.findMany.mock.calls[0][0].take).toBe(100);
  });

  it('allows the reporter or an admin to update and resolve a report, but rejects other users', async () => {
    const forbidden = await request(app)
      .patch('/api/outages/report-1')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ description: 'Attempt to alter a report owned by another user.' });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');
    expect(mockPrisma.outageReport.update).not.toHaveBeenCalled();

    const updated = await request(app)
      .patch('/api/outages/report-1')
      .set('Authorization', `Bearer ${reporterToken}`)
      .send({ description: 'Updated: crews are inspecting the area now.' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.report.description).toMatch(/^Updated:/);

    const resolved = await request(app)
      .patch('/api/outages/report-1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'RESOLVED' });
    expect(resolved.status).toBe(200);
    expect(resolved.body.data.report.status).toBe('RESOLVED');
    expect(resolved.body.data.report.resolvedAt).toBeTruthy();
    expect(resolved.body.data.report).not.toHaveProperty('reporterId');
  });
});
