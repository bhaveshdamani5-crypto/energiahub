import { Prisma, PrismaClient } from '@prisma/client';
import { CONSTANTS } from '../config/constants';
import { buildDailySeries, buildIntervals } from '../lib/usage';

type Db = Prisma.TransactionClient | PrismaClient;
const evaluatedSaverPeriods = new Set<string>();

function localDateKey(date: Date): string {
  return new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

function weekStart(date: Date): string {
  const shifted = new Date(`${localDateKey(date)}T00:00:00.000Z`);
  shifted.setUTCDate(shifted.getUTCDate() - ((shifted.getUTCDay() + 6) % 7));
  return shifted.toISOString().slice(0, 10);
}

export function currentIstWeekRange(date: Date) {
  const startDate = weekStart(date);
  const startLocal = new Date(`${startDate}T00:00:00.000Z`);
  const start = new Date(startLocal.getTime() - 330 * 60_000);
  return {
    start,
    end: new Date(start.getTime() + 7 * 86_400_000),
    weekStart: startDate,
  };
}

export async function awardPoints(
  db: Prisma.TransactionClient,
  userId: string,
  type: string,
  points: number,
  meta?: unknown,
  eventId?: string,
): Promise<boolean> {
  if (points <= 0) return false;
  if (eventId && (await db.pointEvent.findUnique({ where: { id: eventId }, select: { id: true } }))) return false;
  await db.pointEvent.create({
    data: { ...(eventId ? { id: eventId } : {}), userId, type, points, ...(meta === undefined ? {} : { meta: JSON.stringify(meta) }) },
  });
  await db.user.update({ where: { id: userId }, data: { points: { increment: points } } });
  return true;
}

export async function awardBadge(db: Db, userId: string, code: string, period = ''): Promise<boolean> {
  try {
    await db.badge.create({ data: { userId, code, period } });
    return true;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return false;
    throw error;
  }
}

export async function weeklyStreak(db: Db, userId: string, today = new Date()): Promise<number> {
  const readings = await db.meterReading.findMany({ where: { userId }, select: { readAt: true } });
  const weeks = new Set(readings.map((reading) => weekStart(reading.readAt)));
  const currentWeek = new Date(`${weekStart(today)}T00:00:00.000Z`);
  let count = 0;
  for (let offset = 0; offset < 520; offset += 1) {
    const week = new Date(currentWeek);
    week.setUTCDate(week.getUTCDate() - offset * 7);
    if (!weeks.has(week.toISOString().slice(0, 10))) {
      if (offset === 0 && !weeks.has(weekStart(new Date(today.getTime() - 7 * 86_400_000)))) continue;
      break;
    }
    count += 1;
  }
  return count;
}

export async function onReadingSaved(db: Prisma.TransactionClient, userId: string, readingId: string) {
  const readings = await db.meterReading.findMany({
    where: { userId },
    orderBy: { readAt: 'asc' },
    select: { id: true, readingKwh: true, readAt: true, isBaseline: true },
  });
  const latest = readings[readings.length - 1];
  if (!latest || latest.id !== readingId) return { pointsEarned: 0, newBadges: [] as string[] };

  const newBadges: string[] = [];
  const todayKey = localDateKey(latest.readAt);
  const existingDailyEvent = await db.pointEvent.findFirst({
    where: { userId, type: 'READING', meta: { contains: `"date":"${todayKey}"` } },
  });
  let pointsEarned = 0;
  if (!existingDailyEvent) {
    if (await awardPoints(db, userId, 'READING', CONSTANTS.POINTS.READING, { readingId, date: todayKey }, `reading-${userId}-${todayKey}`)) {
      pointsEarned += CONSTANTS.POINTS.READING;
    }
  }

  if (readings.length === 1 && (await awardBadge(db, userId, 'FIRST_READING'))) newBadges.push('FIRST_READING');
  const intervals = buildIntervals(readings);
  if (
    intervals.length >= 2 &&
    intervals[intervals.length - 1].perDay < intervals[intervals.length - 2].perDay &&
    !(await db.pointEvent.findFirst({ where: { userId, type: 'SAVER_BONUS', meta: { contains: readings[readings.length - 1].id } } }))
  ) {
    if (await awardPoints(db, userId, 'SAVER_BONUS', CONSTANTS.POINTS.SAVER_BONUS, { readingId }, `saver-${userId}-${readingId}`)) {
      pointsEarned += CONSTANTS.POINTS.SAVER_BONUS;
    }
  }

  if ((await weeklyStreak(db, userId)) >= 4) {
    const streakBadge = await awardBadge(db, userId, 'STREAK_4');
    if (streakBadge) {
      newBadges.push('STREAK_4');
      if (await awardPoints(db, userId, 'STREAK_4', CONSTANTS.POINTS.STREAK_4, undefined, `streak-${userId}`)) {
        pointsEarned += CONSTANTS.POINTS.STREAK_4;
      }
    }
  }
  return { pointsEarned, newBadges };
}

export async function onSolarAssessmentSaved(db: Prisma.TransactionClient, userId: string, assessmentId: string) {
  const existing = await db.pointEvent.findFirst({
    where: { userId, type: 'SOLAR_ASSESSMENT', meta: { contains: assessmentId } },
  });
  if (existing) return false;
  const awarded = await awardPoints(
    db,
    userId,
    'SOLAR_ASSESSMENT',
    CONSTANTS.POINTS.SOLAR_ASSESSMENT,
    { assessmentId },
    `solar-${userId}-${assessmentId}`,
  );
  if (!awarded) return false;
  await awardBadge(db, userId, 'SOLAR_CHAMPION');
  return true;
}

export async function awardMonthlySavers(db: Db, period: string) {
  const existingAward = await db.badge.findFirst({ where: { code: 'ENERGY_SAVER', period } });
  if (existingAward) return existingAward.userId;
  if (evaluatedSaverPeriods.has(period)) return null;
  const [year, month] = period.split('-').map(Number);
  const currentStart = new Date(Date.UTC(year, month - 1, 1));
  const previousStart = new Date(Date.UTC(year, month - 2, 1));
  const nextStart = new Date(Date.UTC(year, month, 1));
  const users = await db.user.findMany({ select: { id: true } });
  const reductions: { userId: string; reduction: number }[] = [];
  for (const user of users) {
    const readings = await db.meterReading.findMany({
      where: { userId: user.id },
      orderBy: { readAt: 'asc' },
      select: { readingKwh: true, readAt: true, isBaseline: true },
    });
    const daily = buildDailySeries(buildIntervals(readings));
    const previousDays = daily.filter((row) => row.date >= previousStart.toISOString().slice(0, 10) && row.date < currentStart.toISOString().slice(0, 10));
    const currentDays = daily.filter((row) => row.date >= currentStart.toISOString().slice(0, 10) && row.date < nextStart.toISOString().slice(0, 10));
    if (!previousDays.length || !currentDays.length) continue;
    const previousAverage = previousDays.reduce((sum, row) => sum + row.kwh, 0) / previousDays.length;
    const currentAverage = currentDays.reduce((sum, row) => sum + row.kwh, 0) / currentDays.length;
    if (previousAverage > 0) {
      const reduction = (previousAverage - currentAverage) / previousAverage;
      if (reduction > 0) reductions.push({ userId: user.id, reduction });
    }
  }
  reductions.sort((a, b) => b.reduction - a.reduction);
  if (reductions[0]) await awardBadge(db, reductions[0].userId, 'ENERGY_SAVER', period);
  evaluatedSaverPeriods.add(period);
  return reductions[0]?.userId ?? null;
}

export function weeklyStreakFromDates(dates: Date[], today = new Date()): number {
  const weeks = new Set(dates.map(weekStart));
  const current = new Date(`${weekStart(today)}T00:00:00.000Z`);
  if (!weeks.has(current.toISOString().slice(0, 10))) current.setUTCDate(current.getUTCDate() - 7);
  let count = 0;
  while (weeks.has(current.toISOString().slice(0, 10))) {
    count += 1;
    current.setUTCDate(current.getUTCDate() - 7);
  }
  return count;
}
