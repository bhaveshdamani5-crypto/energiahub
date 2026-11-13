import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { HttpError } from '../lib/httpError';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { onReadingSaved } from '../services/gamification';

const router = Router();
const readingSchema = z.object({
  readingKwh: z.coerce.number().finite().min(0).max(9_999_999),
  readAt: z.coerce.date().optional(),
  ocrRawText: z.string().max(200).optional(),
  ocrConfidence: z.coerce.number().min(0).max(100).optional(),
  manuallyCorrected: z.coerce.boolean().optional().default(false),
  isBaseline: z.coerce.boolean().optional().default(false),
});
const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

router.post('/', requireAuth, validate(readingSchema), async (req, res, next) => {
  try {
    const input = req.body as z.infer<typeof readingSchema>;
    const readAt = input.readAt ?? new Date();
    if (readAt.getTime() > Date.now()) throw new HttpError('VALIDATION_ERROR', 'Reading date cannot be in the future');
    const previous = await prisma.meterReading.findFirst({
      where: { userId: req.auth!.id },
      orderBy: [{ readAt: 'desc' }, { createdAt: 'desc' }],
    });
    if (previous && input.readingKwh < previous.readingKwh && !input.isBaseline) {
      throw new HttpError(
        'CONFLICT',
        'Reading is lower than your last one. If your meter was replaced or reset, tick "New meter / reset".',
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const reading = await tx.meterReading.create({
        data: {
          userId: req.auth!.id,
          readingKwh: input.readingKwh,
          readAt,
          isBaseline: input.isBaseline || !previous,
          ocrRawText: input.ocrRawText,
          ocrConfidence: input.ocrConfidence,
          manuallyCorrected: input.manuallyCorrected,
        },
      });
      const rewards = await onReadingSaved(tx, req.auth!.id, reading.id);
      return { reading, ...rewards };
    });
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

router.get('/', requireAuth, validate(listSchema, 'query'), async (req, res, next) => {
  try {
    const { page, limit } = req.query as unknown as z.infer<typeof listSchema>;
    const [readings, total] = await Promise.all([
      prisma.meterReading.findMany({
        where: { userId: req.auth!.id },
        orderBy: [{ readAt: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.meterReading.count({ where: { userId: req.auth!.id } }),
    ]);
    res.json({ success: true, data: { readings, page, limit, total } });
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const result = await prisma.meterReading.deleteMany({
      where: { id: req.params.id, userId: req.auth!.id },
    });
    if (!result.count) throw new HttpError('NOT_FOUND', 'Reading not found');
    res.json({ success: true, data: { deleted: true } });
  } catch (error) {
    next(error);
  }
});

export default router;
