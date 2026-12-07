import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../lib/httpError';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';

const router = Router();
const idParams = z.object({ id: z.string().trim().min(1).max(100) });

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const where = { userId: req.auth!.id };
    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        select: { id: true, title: true, message: true, href: true, readAt: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      prisma.notification.count({ where: { ...where, readAt: null } }),
    ]);
    res.json({ success: true, data: { notifications, unreadCount } });
  } catch (error) {
    next(error);
  }
});

router.patch('/:id/read', requireAuth, validate(idParams, 'params'), async (req, res, next) => {
  try {
    const { id } = req.params as z.infer<typeof idParams>;
    const where = { id, userId: req.auth!.id };
    const notification = await prisma.notification.findFirst({ where, select: { id: true } });
    if (!notification) throw new HttpError('NOT_FOUND', 'Notification not found');
    await prisma.notification.updateMany({
      where: { ...where, readAt: null },
      data: { readAt: new Date() },
    });
    res.json({ success: true, data: { read: true } });
  } catch (error) {
    next(error);
  }
});

export default router;
