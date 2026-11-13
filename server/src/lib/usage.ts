import { CONSTANTS } from '../config/constants';

export interface ReadingInput {
  readingKwh: number;
  readAt: Date;
  isBaseline: boolean;
}

export interface UsageInterval {
  from: Date;
  to: Date;
  kwh: number;
  days: number;
  perDay: number;
}

export interface DailyUsage {
  date: string;
  kwh: number;
}

export interface PeriodSummary {
  kwh: number;
  days: number;
  avgPerDay: number;
}

function localDateKey(date: Date): string {
  return new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

function nextDateKey(date: string): string {
  const next = new Date(`${date}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

export function buildIntervals(readings: ReadingInput[]): UsageInterval[] {
  const sorted = [...readings].sort((a, b) => a.readAt.getTime() - b.readAt.getTime());
  const intervals: UsageInterval[] = [];
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = sorted[index - 1];
    const current = sorted[index];
    if (current.isBaseline) continue;

    const days = (current.readAt.getTime() - previous.readAt.getTime()) / 86_400_000;
    const kwh = current.readingKwh - previous.readingKwh;
    if (days < 0.5 || kwh < 0) continue;
    intervals.push({ from: previous.readAt, to: current.readAt, kwh, days, perDay: kwh / days });
  }
  return intervals;
}

export function buildDailySeries(intervals: UsageInterval[]): DailyUsage[] {
  const daily = new Map<string, number>();
  for (const interval of intervals) {
    const perDay = interval.perDay;
    const endDate = localDateKey(interval.to);
    let date = nextDateKey(localDateKey(interval.from));
    while (date <= endDate) {
      daily.set(date, (daily.get(date) ?? 0) + perDay);
      date = nextDateKey(date);
    }
  }
  return [...daily.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, kwh]) => ({ date, kwh }));
}

export function summarisePeriod(series: DailyUsage[], startDate: string, endDate: string): PeriodSummary {
  const rows = series.filter((row) => row.date >= startDate && row.date <= endDate);
  const kwh = rows.reduce((total, row) => total + row.kwh, 0);
  return { kwh, days: rows.length, avgPerDay: rows.length ? kwh / rows.length : 0 };
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

export function monthCompare(series: DailyUsage[], today = new Date()) {
  const currentKey = localDateKey(today);
  const [year, month, day] = currentKey.split('-').map(Number);
  const thisStart = `${year}-${String(month).padStart(2, '0')}-01`;
  const thisEnd = currentKey;
  const previousMonth = month === 1 ? 12 : month - 1;
  const previousYear = month === 1 ? year - 1 : year;
  const previousDays = daysInMonth(previousYear, previousMonth - 1);
  const sameSpanEnd = Math.min(day, previousDays);
  const lastStart = `${previousYear}-${String(previousMonth).padStart(2, '0')}-01`;
  const lastEnd = `${previousYear}-${String(previousMonth).padStart(2, '0')}-${String(sameSpanEnd).padStart(2, '0')}`;
  const thisMonth = summarisePeriod(series, thisStart, thisEnd);
  const lastMonth = summarisePeriod(series, lastStart, lastEnd);
  const changePct = lastMonth.kwh > 0 ? ((thisMonth.kwh - lastMonth.kwh) / lastMonth.kwh) * 100 : 0;
  return { thisMonth, lastMonth, changePct };
}

export function weeklySeries(series: DailyUsage[], weeks = 12, today = new Date()) {
  const current = new Date(`${localDateKey(today)}T00:00:00.000Z`);
  const mondayOffset = (current.getUTCDay() + 6) % 7;
  current.setUTCDate(current.getUTCDate() - mondayOffset);
  current.setUTCDate(current.getUTCDate() - (weeks - 1) * 7);
  const totals = new Map<string, number>();
  for (const row of series) {
    const date = new Date(`${row.date}T00:00:00.000Z`);
    const offset = (date.getUTCDay() + 6) % 7;
    date.setUTCDate(date.getUTCDate() - offset);
    const weekStart = date.toISOString().slice(0, 10);
    totals.set(weekStart, (totals.get(weekStart) ?? 0) + row.kwh);
  }
  return Array.from({ length: weeks }, (_, index) => {
    const week = new Date(current);
    week.setUTCDate(week.getUTCDate() + index * 7);
    const weekStart = week.toISOString().slice(0, 10);
    return { weekStart, kwh: totals.get(weekStart) ?? 0 };
  });
}

export function co2Kg(kwh: number): number {
  return kwh * CONSTANTS.GRID_EMISSION_FACTOR_KG_PER_KWH;
}
