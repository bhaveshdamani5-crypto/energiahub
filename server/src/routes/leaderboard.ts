import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { awardMonthlySavers, currentIstWeekRange } from '../services/gamification';
import { isSeedDemoAccount } from '../lib/leaderboard';

const router = Router();
const querySchema = z.object({
  scope: z.enum(['ward', 'city']).default('ward'),
  period: z.enum(['week', 'alltime']).default('week'),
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
    const { scope, period, limit } = req.query as unknown as z.infer<typeof querySchema>;
    await awardMonthlySavers(prisma, monthPeriod(new Date()));
    const me = await prisma.user.findUniqueOrThrow({
      where: { id: req.auth!.id },
      select: { id: true, name: true, email: true, ward: true, city: true, points: true },
    });
    const where = scope === 'ward' && me.ward ? { ward: me.ward } : { city: me.city };
    const { start, end, weekStart } = currentIstWeekRange(new Date());
    const users = await prisma.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        ward: true,
        points: true,
        _count: { select: { badges: true } },
      },
    });
    const rankedUsers = users.filter((user) => !isSeedDemoAccount(user.email));
    const pointTotals = period === 'week'
      ? await prisma.pointEvent.groupBy({
        by: ['userId'],
        where: {
          userId: { in: rankedUsers.map((user) => user.id) },
          createdAt: { gte: start, lt: end },
        },
        _sum: { points: true },
      })
      : [];
    const pointsByUser = new Map(pointTotals.map((row) => [row.userId, row._sum.points ?? 0]));
    const ranked = rankedUsers
      .map((user) => ({
        ...user,
        points: period === 'alltime' ? user.points : pointsByUser.get(user.id) ?? 0,
      }))
      .filter((user) => user.points > 0)
      .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
    const leaderboard = ranked.slice(0, limit);
    const currentUserRank = ranked.findIndex((user) => user.id === me.id);
    if (currentUserRank >= limit) leaderboard.push(ranked[currentUserRank]);
    const myPoints = period === 'alltime' ? me.points : pointsByUser.get(me.id) ?? 0;
    res.json({
      success: true,
      data: {
        scope: scope === 'ward' && me.ward ? 'ward' : 'city',
        period,
        weekStart: period === 'week' ? weekStart : null,
        myStanding: {
          name: displayName(me.name),
          rank: currentUserRank >= 0 ? currentUserRank + 1 : null,
          points: myPoints,
          rankedMembers: ranked.length,
          isDemoAccount: isSeedDemoAccount(me.email),
        },
        leaderboard: leaderboard.map((user) => ({
          rank: ranked.findIndex((entry) => entry.id === user.id) + 1,
          name: displayName(user.name),
          ward: user.ward,
          points: user.points,
          badges: user._count.badges,
          isMe: user.id === me.id,
        })),
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
