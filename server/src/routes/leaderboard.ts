import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { awardMonthlySavers } from '../services/gamification';

const router = Router();
const querySchema = z.object({
  scope: z.enum(['ward', 'city']).default('ward'),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

function monthPeriod(date: Date) {
  const local = new Date(date.getTime() + 330 * 60_000);
  const previous = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - 1, 1));
  return `${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(2, '0')}`;
}

function displayName(name: string) {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
}

router.get('/', requireAuth, validate(querySchema, 'query'), async (req, res, next) => {
  try {
    const { scope, limit } = req.query as unknown as z.infer<typeof querySchema>;
    const me = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.id }, select: { id: true, ward: true, city: true } });
    await awardMonthlySavers(prisma, monthPeriod(new Date()));
    const where = scope === 'ward' && me.ward ? { ward: me.ward } : { city: me.city };
    const users = await prisma.user.findMany({
      where,
      orderBy: [{ points: 'desc' }, { name: 'asc' }],
      take: limit,
      select: {
        id: true,
        name: true,
        ward: true,
        points: true,
        _count: { select: { badges: true } },
      },
    });
    const explicitRanks = new Map<string, number>();
    const meIncluded = users.some((user) => user.id === me.id);
    if (!meIncluded) {
      const current = await prisma.user.findUnique({
        where: { id: me.id },
        select: { id: true, name: true, ward: true, points: true, _count: { select: { badges: true } } },
      });
      if (current) {
        const ahead = await prisma.user.count({
          where: {
            ...where,
            OR: [{ points: { gt: current.points } }, { points: current.points, name: { lt: current.name } }],
          },
        });
        explicitRanks.set(current.id, ahead + 1);
        users.push(current);
      }
    }

    const ranked = users
      .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name))
      .map((user, index) => ({
        rank: explicitRanks.get(user.id) ?? index + 1,
        name: displayName(user.name),
        ward: user.ward,
        points: user.points,
        badges: user._count.badges,
        isMe: user.id === me.id,
      }));
    res.json({ success: true, data: { scope: scope === 'ward' && me.ward ? 'ward' : 'city', leaderboard: ranked } });
  } catch (error) {
    next(error);
  }
});

export default router;
