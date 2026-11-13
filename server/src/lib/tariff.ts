import { CONSTANTS } from '../config/constants';

export function slabCost(kwh: number): number {
  if (!Number.isFinite(kwh) || kwh <= 0) return 0;

  let remaining = kwh;
  let previousLimit = 0;
  let cost = 0;
  for (const slab of CONSTANTS.TARIFF_SLABS) {
    const units = slab.upToKwh === null ? remaining : Math.min(remaining, slab.upToKwh - previousLimit);
    cost += units * slab.ratePerKwh;
    remaining -= units;
    if (remaining <= 0) break;
    if (slab.upToKwh !== null) previousLimit = slab.upToKwh;
  }
  return cost + CONSTANTS.FIXED_CHARGE_INR;
}
