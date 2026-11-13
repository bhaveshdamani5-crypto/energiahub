import { describe, expect, it } from 'vitest';
import { slabCost } from '../lib/tariff';
import { buildDailySeries, buildIntervals, co2Kg, monthCompare, summarisePeriod, weeklySeries } from '../lib/usage';

const reading = (readingKwh: number, readAt: string, isBaseline = false) => ({
  readingKwh,
  readAt: new Date(readAt),
  isBaseline,
});

describe('slabCost', () => {
  it.each([
    [50, 200],
    [100, 400],
    [150, 675],
    [250, 1300],
    [0, 0],
  ])('charges %s kWh as %s INR', (kwh, expected) => {
    expect(slabCost(kwh)).toBe(expected);
  });
});

describe('usage calculations', () => {
  it('spreads a valid interval across local calendar days', () => {
    const intervals = buildIntervals([
      reading(1000, '2026-10-01T04:30:00.000Z'),
      reading(1100, '2026-10-11T04:30:00.000Z'),
    ]);
    expect(intervals[0].perDay).toBe(10);
    expect(buildDailySeries(intervals)).toHaveLength(10);
    expect(buildDailySeries(intervals).every((row) => row.kwh === 10)).toBe(true);
  });

  it('skips reset intervals and malformed spans', () => {
    const intervals = buildIntervals([
      reading(1000, '2026-10-01T00:00:00.000Z'),
      reading(10, '2026-10-11T00:00:00.000Z', true),
      reading(40, '2026-10-21T00:00:00.000Z'),
    ]);
    expect(intervals).toHaveLength(1);
    expect(intervals[0].kwh).toBe(30);
    expect(buildIntervals([reading(1, '2026-10-01T00:00:00Z'), reading(2, '2026-10-01T01:00:00Z')])).toEqual([]);
  });

  it('returns zero summaries for empty data and compares matching month spans', () => {
    expect(summarisePeriod([], '2026-10-01', '2026-10-31')).toEqual({ kwh: 0, days: 0, avgPerDay: 0 });
    const comparison = monthCompare(
      [
        { date: '2026-09-01', kwh: 20 },
        { date: '2026-09-02', kwh: 20 },
        { date: '2026-10-01', kwh: 10 },
        { date: '2026-10-02', kwh: 10 },
      ],
      new Date('2026-10-02T04:30:00.000Z'),
    );
    expect(comparison.thisMonth.kwh).toBe(20);
    expect(comparison.lastMonth.kwh).toBe(40);
    expect(comparison.changePct).toBe(-50);
  });

  it('creates twelve weekly buckets and computes emissions', () => {
    const weeks = weeklySeries([{ date: '2026-10-26', kwh: 30 }], 12, new Date('2026-11-11T04:30:00.000Z'));
    expect(weeks).toHaveLength(12);
    expect(weeks[11].weekStart).toBe('2026-11-09');
    expect(co2Kg(10)).toBeCloseTo(8.2);
  });
});
