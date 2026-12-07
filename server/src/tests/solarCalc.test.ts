import { describe, expect, it } from 'vitest';
import { calcSubsidy, estimateSolar } from '../lib/solarCalc';

describe('solar calculator', () => {
  it('matches the 100 m² golden estimate', () => {
    const result = estimateSolar({
      roofAreaM2: 100,
      peakSunHours: 5.2,
      tariffInrPerKwh: 7,
      costPerKwInr: 55000,
      performanceRatio: 0.75,
    });
    expect(result.usableAreaM2).toBe(70);
    expect(result.recommendedCapacityKw).toBe(7);
    expect(result.dailyGenerationKwh).toBe(27.3);
    expect(result.monthlyGenerationKwh).toBe(819);
    expect(result.monthlySavingsInr).toBe(5733);
    expect(result.annualSavingsInr).toBe(68796);
    expect(result.grossCostInr).toBe(385000);
    expect(result.subsidyInr).toBe(78000);
    expect(result.netCostInr).toBe(307000);
    expect(result.paybackYears).toBeCloseTo(4.46, 2);
    expect(result.co2AvoidedKgPerYear).toBeCloseTo(8058.96, 2);
  });

  it.each([0, -1, Number.NaN])('rejects invalid roof area %s', (roofAreaM2) => {
    expect(() => estimateSolar({ roofAreaM2, peakSunHours: 5 })).toThrow(RangeError);
  });

  it('caps recommended capacity to estimated monthly consumption', () => {
    const result = estimateSolar({
      roofAreaM2: 100,
      peakSunHours: 5,
      monthlyConsumptionKwh: 200,
    });
    expect(result.recommendedCapacityKw).toBe(1.78);
  });

  it('uses the lower scheme planning cost and consumption-sized capacity by default', () => {
    const result = estimateSolar({
      roofAreaM2: 100,
      peakSunHours: 5,
      monthlyConsumptionKwh: 300,
    });
    expect(result.recommendedCapacityKw).toBe(2.67);
    expect(result.grossCostInr).toBe(133500);
    expect(result.subsidyInr).toBe(72060);
    expect(result.netCostInr).toBe(61440);
  });

  it.each([
    [1, 30000],
    [2, 60000],
    [3, 78000],
    [10, 78000],
  ])('calculates the subsidy for %s kW', (capacity, subsidy) => {
    expect(calcSubsidy(capacity)).toBe(subsidy);
  });

  it.each([
    [1, 33000],
    [2, 66000],
    [3, 85800],
    [10, 85800],
  ])('calculates special-category CFA for %s kW', (capacity, subsidy) => {
    expect(calcSubsidy(capacity, true, 'SPECIAL')).toBe(subsidy);
  });

  it('projects 25 years with increasing cumulative savings', () => {
    const result = estimateSolar({ roofAreaM2: 100, peakSunHours: 5 });
    expect(result.projection).toHaveLength(25);
    for (let index = 1; index < result.projection.length; index += 1) {
      expect(result.projection[index].cumulativeSavingsInr).toBeGreaterThan(result.projection[index - 1].cumulativeSavingsInr);
    }
  });

  it('returns a warning and no payback for zero consumption', () => {
    const result = estimateSolar({ roofAreaM2: 100, peakSunHours: 5, monthlyConsumptionKwh: 0 });
    expect(result.recommendedCapacityKw).toBe(0);
    expect(result.warnings).toContain('Roof/consumption too small');
    expect(result.paybackYears).toBeNull();
  });
});
