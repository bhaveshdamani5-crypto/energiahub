import { CONSTANTS } from '../config/constants';

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export interface SolarEstimateInput {
  roofAreaM2: number;
  peakSunHours: number;
  monthlyConsumptionKwh?: number;
  tariffInrPerKwh?: number;
  costPerKwInr?: number;
  stateCategory?: SolarStateCategory;
  performanceRatio?: number;
  usableFraction?: number;
  subsidyEnabled?: boolean;
}

export type SolarStateCategory = 'GENERAL' | 'SPECIAL';

export interface SolarProjectionYear {
  year: number;
  generationKwh: number;
  savingsInr: number;
  cumulativeSavingsInr: number;
  netPositionInr: number;
}

export function calcSubsidy(
  kw: number,
  enabled = CONSTANTS.SUBSIDY_ENABLED,
  stateCategory: SolarStateCategory = 'GENERAL',
): number {
  if (!enabled || !Number.isFinite(kw) || kw <= 0) return 0;
  const first2KwInrPerKw = stateCategory === 'SPECIAL'
    ? CONSTANTS.SUBSIDY_SPECIAL_FIRST_2KW_INR_PER_KW
    : CONSTANTS.SUBSIDY_FIRST_2KW_INR_PER_KW;
  const thirdKwInr = stateCategory === 'SPECIAL'
    ? CONSTANTS.SUBSIDY_SPECIAL_3RD_KW_INR
    : CONSTANTS.SUBSIDY_3RD_KW_INR;
  const maxInr = stateCategory === 'SPECIAL'
    ? CONSTANTS.SUBSIDY_SPECIAL_MAX_INR
    : CONSTANTS.SUBSIDY_MAX_INR;
  const subsidy =
    Math.min(kw, 2) * first2KwInrPerKw +
    Math.max(0, Math.min(kw, 3) - 2) * thirdKwInr;
  return Math.min(subsidy, maxInr);
}

export function estimateSolar(input: SolarEstimateInput) {
  const {
    roofAreaM2,
    peakSunHours,
    monthlyConsumptionKwh,
    tariffInrPerKwh = CONSTANTS.DEFAULT_TARIFF_INR_PER_KWH,
    costPerKwInr = CONSTANTS.COST_PER_KW_INR,
    stateCategory = 'GENERAL',
    performanceRatio = CONSTANTS.PERFORMANCE_RATIO,
    usableFraction = CONSTANTS.USABLE_ROOF_FRACTION,
    subsidyEnabled = CONSTANTS.SUBSIDY_ENABLED,
  } = input;

  if (!Number.isFinite(roofAreaM2) || roofAreaM2 <= 0) throw new RangeError('Roof area must be a positive number');
  if (!Number.isFinite(peakSunHours) || peakSunHours <= 0) throw new RangeError('Peak sun hours must be a positive number');
  if (monthlyConsumptionKwh !== undefined && (!Number.isFinite(monthlyConsumptionKwh) || monthlyConsumptionKwh < 0)) {
    throw new RangeError('Monthly consumption cannot be negative');
  }
  if (!Number.isFinite(tariffInrPerKwh) || tariffInrPerKwh <= 0) throw new RangeError('Tariff must be a positive number');
  if (!Number.isFinite(costPerKwInr) || costPerKwInr <= 0) throw new RangeError('Cost per kW must be a positive number');
  if (!Number.isFinite(performanceRatio) || performanceRatio <= 0 || performanceRatio > 1) {
    throw new RangeError('Performance ratio must be greater than 0 and no more than 1');
  }
  if (!Number.isFinite(usableFraction) || usableFraction <= 0 || usableFraction > 1) {
    throw new RangeError('Usable roof fraction must be greater than 0 and no more than 1');
  }

  const usableAreaM2 = roofAreaM2 * usableFraction;
  const maxCapacityKw = usableAreaM2 / CONSTANTS.AREA_PER_KW_M2;
  const kwhPerKwPerMonth = peakSunHours * performanceRatio * CONSTANTS.DAYS_PER_MONTH;
  const capacity = monthlyConsumptionKwh === undefined
    ? maxCapacityKw
    : Math.min(maxCapacityKw, monthlyConsumptionKwh / kwhPerKwPerMonth);
  const recommendedCapacityKw = Math.round(capacity * 100) / 100;
  const dailyGenerationKwh = round2(recommendedCapacityKw * peakSunHours * performanceRatio);
  const monthlyGenerationKwh = round2(dailyGenerationKwh * CONSTANTS.DAYS_PER_MONTH);
  const monthlySavingsInr = round2(monthlyGenerationKwh * tariffInrPerKwh);
  const annualSavingsInr = round2(monthlySavingsInr * 12);
  const grossCostInr = round2(recommendedCapacityKw * costPerKwInr);
  const subsidyInr = calcSubsidy(recommendedCapacityKw, subsidyEnabled, stateCategory);
  const netCostInr = round2(grossCostInr - subsidyInr);
  const co2AvoidedKgPerYear = round2(monthlyGenerationKwh * 12 * CONSTANTS.GRID_EMISSION_FACTOR_KG_PER_KWH);
  const projection: SolarProjectionYear[] = [];
  let cumulativeSavingsInr = 0;

  for (let year = 1; year <= CONSTANTS.PROJECTION_YEARS; year += 1) {
    const generationKwh = round2(monthlyGenerationKwh * 12 * (1 - CONSTANTS.PANEL_DEGRADATION_PER_YEAR) ** (year - 1));
    const savingsInr = round2(generationKwh * tariffInrPerKwh);
    cumulativeSavingsInr = round2(cumulativeSavingsInr + savingsInr);
    projection.push({
      year,
      generationKwh,
      savingsInr,
      cumulativeSavingsInr,
      netPositionInr: cumulativeSavingsInr - netCostInr,
    });
  }

  return {
    usableAreaM2,
    maxCapacityKw: Math.round(maxCapacityKw * 100) / 100,
    recommendedCapacityKw,
    dailyGenerationKwh,
    monthlyGenerationKwh,
    monthlySavingsInr,
    annualSavingsInr,
    grossCostInr,
    subsidyInr,
    netCostInr,
    paybackYears: annualSavingsInr > 0 ? netCostInr / annualSavingsInr : null,
    co2AvoidedKgPerYear,
    treesEquivalent: co2AvoidedKgPerYear / CONSTANTS.CO2_PER_TREE_KG_PER_YEAR,
    projection,
    warnings: recommendedCapacityKw < 0.5 ? ['Roof/consumption too small'] : [],
  };
}

export function solarAssumptions(input: SolarEstimateInput, peakSunHours: number) {
  const stateCategory = input.stateCategory ?? 'GENERAL';
  return {
    areaPerKwM2: CONSTANTS.AREA_PER_KW_M2,
    usableRoofFraction: input.usableFraction ?? CONSTANTS.USABLE_ROOF_FRACTION,
    performanceRatio: input.performanceRatio ?? CONSTANTS.PERFORMANCE_RATIO,
    peakSunHours,
    daysPerMonth: CONSTANTS.DAYS_PER_MONTH,
    degradationPerYear: CONSTANTS.PANEL_DEGRADATION_PER_YEAR,
    projectionYears: CONSTANTS.PROJECTION_YEARS,
    tariffInrPerKwh: input.tariffInrPerKwh ?? CONSTANTS.DEFAULT_TARIFF_INR_PER_KWH,
    costPerKwInr: input.costPerKwInr ?? CONSTANTS.COST_PER_KW_INR,
    stateCategory,
    subsidyEnabled: input.subsidyEnabled ?? CONSTANTS.SUBSIDY_ENABLED,
    subsidyFirst2KwInrPerKw: stateCategory === 'SPECIAL'
      ? CONSTANTS.SUBSIDY_SPECIAL_FIRST_2KW_INR_PER_KW
      : CONSTANTS.SUBSIDY_FIRST_2KW_INR_PER_KW,
    subsidy3rdKwInr: stateCategory === 'SPECIAL'
      ? CONSTANTS.SUBSIDY_SPECIAL_3RD_KW_INR
      : CONSTANTS.SUBSIDY_3RD_KW_INR,
    subsidyMaxInr: stateCategory === 'SPECIAL'
      ? CONSTANTS.SUBSIDY_SPECIAL_MAX_INR
      : CONSTANTS.SUBSIDY_MAX_INR,
    gridEmissionFactorKgPerKwh: CONSTANTS.GRID_EMISSION_FACTOR_KG_PER_KWH,
    co2PerTreeKgPerYear: CONSTANTS.CO2_PER_TREE_KG_PER_YEAR,
  };
}
