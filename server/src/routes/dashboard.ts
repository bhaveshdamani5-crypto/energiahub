import { Router } from 'express';
import { co2Kg, buildDailySeries, buildIntervals, monthCompare, weeklySeries } from '../lib/usage';
import { slabCost } from '../lib/tariff';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/auth';
import { currentIstWeekRange, weeklyStreak } from '../services/gamification';

const router = Router();

function monthDays(date: Date) {
  const local = new Date(date.getTime() + 330 * 60_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 0)).getUTCDate();
}

function dateKey(date: Date) {
  return new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

async function peerSummary(user: { id: string; ward: string | null; city: string; householdSize: number }, now: Date) {
  const cutoff = new Date(now.getTime() - 30 * 86_400_000);
  async function getPeers(scope: 'ward' | 'city') {
    const candidates = await prisma.user.findMany({
      where: {
        id: { not: user.id },
        ...(scope === 'ward' ? { ward: user.ward ?? undefined } : { city: user.city }),
        householdSize: { gte: Math.max(1, user.householdSize - 1), lte: user.householdSize + 1 },
      },
      select: {
        id: true,
        readings: {
          where: { readAt: { gte: cutoff } },
          select: { readingKwh: true, readAt: true, isBaseline: true },
          orderBy: { readAt: 'asc' },
        },
      },
    });
    const dailyAverages: number[] = [];
    for (const candidate of candidates) {
      const anchor = await prisma.meterReading.findFirst({
        where: { userId: candidate.id, readAt: { lt: cutoff } },
        orderBy: { readAt: 'desc' },
        select: { readingKwh: true, readAt: true, isBaseline: true },
      });
      const readings = [...(anchor ? [anchor] : []), ...candidate.readings];
      const daily = buildDailySeries(buildIntervals(readings));
      if (daily.length >= 7) dailyAverages.push(daily.reduce((sum, row) => sum + row.kwh, 0) / daily.length);
    }
    return dailyAverages;
  }

  if (user.ward) {
    const wardPeers = await getPeers('ward');
    if (wardPeers.length >= 3) {
      const avgPerDay = wardPeers.reduce((sum, value) => sum + value, 0) / wardPeers.length;
      return { scope: 'ward' as const, sampleSize: wardPeers.length, avgPerDay };
    }
  }
  const cityPeers = await getPeers('city');
  if (cityPeers.length >= 3) {
    const avgPerDay = cityPeers.reduce((sum, value) => sum + value, 0) / cityPeers.length;
    return { scope: 'city' as const, sampleSize: cityPeers.length, avgPerDay };
  }
  return { scope: 'none' as const, sampleSize: 0, avgPerDay: 0 };
}

router.get('/summary', requireAuth, async (req, res, next) => {
  try {
    const now = new Date();
    const currentWeek = currentIstWeekRange(now);
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: req.auth!.id },
      select: { id: true, name: true, city: true, ward: true, householdSize: true, points: true },
    });
    const readings = await prisma.meterReading.findMany({
      where: { userId: user.id },
      orderBy: { readAt: 'asc' },
      select: { id: true, readingKwh: true, readAt: true, isBaseline: true },
    });
    const daily = buildDailySeries(buildIntervals(readings));
    const comparison = monthCompare(daily, now);
    const thisMonth = comparison.thisMonth;
    const lastMonth = comparison.lastMonth;
    const sixtyDaysAgo = new Date(now.getTime() - 59 * 86_400_000);
    const dayStartKey = dateKey(sixtyDaysAgo);
    const todayKey = dateKey(now);
    const thisMonthRows = daily.filter((row) => row.date >= dayStartKey && row.date <= todayKey);
    const thisMonthData = {
      ...thisMonth,
      costInr: slabCost(thisMonth.kwh),
      projectedMonthCostInr: slabCost(thisMonth.avgPerDay * monthDays(now)),
      co2Kg: co2Kg(thisMonth.kwh),
    };
    const lastMonthData = {
      ...lastMonth,
      costInr: slabCost(lastMonth.kwh),
      co2Kg: co2Kg(lastMonth.kwh),
    };
    const peers = await peerSummary(user, now);
    const latest = readings[readings.length - 1];
    const differencePct =
      thisMonthData.avgPerDay > 0 && peers.avgPerDay > 0
        ? ((thisMonthData.avgPerDay - peers.avgPerDay) / peers.avgPerDay) * 100
        : 0;
    const cityUsers = await prisma.user.findMany({
      where: { city: user.city },
      select: { id: true, name: true, ward: true },
    });
    const [badges, streakWeeks, pointEvents, weeklyPointTotals] = await Promise.all([
      prisma.badge.findMany({ where: { userId: user.id }, orderBy: { awardedAt: 'desc' } }),
      weeklyStreak(prisma, user.id, now),
      prisma.pointEvent.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: { id: true, type: true, points: true, createdAt: true },
      }),
      prisma.pointEvent.groupBy({
        by: ['userId'],
        where: {
          userId: { in: cityUsers.map((candidate) => candidate.id) },
          createdAt: { gte: currentWeek.start, lt: currentWeek.end },
        },
        _sum: { points: true },
      }),
    ]);
    const weeklyPointsByUser = new Map(weeklyPointTotals.map((row) => [row.userId, row._sum.points ?? 0]));
    const weeklyRank = (members: typeof cityUsers) => members
      .map((member) => ({ ...member, points: weeklyPointsByUser.get(member.id) ?? 0 }))
      .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name))
      .findIndex((member) => member.id === user.id) + 1;
    const wardUsers = user.ward ? cityUsers.filter((member) => member.ward === user.ward) : cityUsers;
    const hasReadingThisWeek = readings.some((reading) => reading.readAt >= currentWeek.start && reading.readAt < currentWeek.end);
    const hasData = readings.length > 1;
    let tip = 'Add your first meter reading to start tracking your energy.';
    if (hasData && peers.scope !== 'none' && differencePct > 0) {
      tip = `Homes like yours use ${Math.round(differencePct)}% less — try cutting standby loads.`;
    } else if (hasData && thisMonthData.kwh > 0 && comparison.changePct < 0) {
      tip = 'Great progress — your usage is lower than last month.';
    } else if (hasData) {
      tip = 'Small changes add up. Keep checking your usage each week.';
    }

    res.json({
      success: true,
      data: {
        hasData,
        latestReading: latest ? { readingKwh: latest.readingKwh, readAt: latest.readAt } : null,
        thisMonth: hasData ? thisMonthData : { kwh: 0, avgPerDay: 0, days: 0, costInr: 0, projectedMonthCostInr: 0, co2Kg: 0 },
        lastMonth: hasData ? lastMonthData : { kwh: 0, avgPerDay: 0, days: 0, costInr: 0, co2Kg: 0 },
        changePct: hasData ? comparison.changePct : 0,
        peers: {
          ...peers,
          differencePct: hasData ? differencePct : 0,
        },
        dailySeries: hasData ? thisMonthRows.slice(-60) : [],
        weeklySeries: hasData ? weeklySeries(daily, 12, now) : [],
        gamification: {
          points: user.points,
          weeklyPoints: weeklyPointsByUser.get(user.id) ?? 0,
          streakWeeks,
          hasReadingThisWeek,
          rank: { ward: weeklyRank(wardUsers), city: weeklyRank(cityUsers) },
          badges: badges.map((badge) => ({ code: badge.code, period: badge.period, awardedAt: badge.awardedAt })),
          recentAwards: pointEvents,
        },
        tip,
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/notifications', requireAuth, async (req, res, next) => {
  try {
    const now = new Date();
    const currentWeek = currentIstWeekRange(now);
    const [user, weeklyPoints, streakWeeks, hasReadingThisWeek, recentAwards, badges] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { id: req.auth!.id }, select: { points: true } }),
      prisma.pointEvent.aggregate({
        where: { userId: req.auth!.id, createdAt: { gte: currentWeek.start, lt: currentWeek.end } },
        _sum: { points: true },
      }),
      weeklyStreak(prisma, req.auth!.id, now),
      prisma.meterReading.findFirst({
        where: { userId: req.auth!.id, readAt: { gte: currentWeek.start, lt: currentWeek.end } },
        select: { id: true },
      }),
      prisma.pointEvent.findMany({
        where: { userId: req.auth!.id },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, type: true, points: true, createdAt: true },
      }),
      prisma.badge.findMany({
        where: { userId: req.auth!.id },
        orderBy: { awardedAt: 'desc' },
        take: 5,
        select: { code: true, awardedAt: true },
      }),
    ]);
    res.json({
      success: true,
      data: {
        pointsTotal: user.points,
        weeklyPoints: weeklyPoints._sum.points ?? 0,
        streakWeeks,
        hasReadingThisWeek: Boolean(hasReadingThisWeek),
        recentAwards,
        recentBadges: badges,
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
