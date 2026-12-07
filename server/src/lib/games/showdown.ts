import { CONSTANTS } from '../../config/constants';

export type Appliance = typeof CONSTANTS.APPLIANCES[number];
export interface AppliancePair {
  left: Appliance;
  right: Appliance;
  answerIndex: 0 | 1;
}

function hashSeed(seed: string): number {
  let value = 2_166_136_261;
  for (let index = 0; index < seed.length; index += 1) {
    value ^= seed.charCodeAt(index);
    value = Math.imul(value, 16_777_619);
  }
  return value >>> 0;
}

function randomGenerator(seed: string): () => number {
  let state = hashSeed(seed) || 1;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function monthlyApplianceKwh(appliance: Appliance): number {
  return Math.round(appliance.watts * appliance.hoursPerDay * appliance.dutyCycle * 30 / 1000 * 10) / 10;
}

function isClearDifference(first: Appliance, second: Appliance): boolean {
  const firstKwh = monthlyApplianceKwh(first);
  const secondKwh = monthlyApplianceKwh(second);
  return Math.min(firstKwh, secondKwh) <= Math.max(firstKwh, secondKwh) * 0.8;
}

function shuffledPairs(seed: string): AppliancePair[] {
  const candidates: AppliancePair[] = [];
  for (let first = 0; first < CONSTANTS.APPLIANCES.length; first += 1) {
    for (let second = first + 1; second < CONSTANTS.APPLIANCES.length; second += 1) {
      const left = CONSTANTS.APPLIANCES[first];
      const right = CONSTANTS.APPLIANCES[second];
      if (!isClearDifference(left, right)) continue;
      candidates.push({
        left,
        right,
        answerIndex: monthlyApplianceKwh(left) > monthlyApplianceKwh(right) ? 0 : 1,
      });
    }
  }
  if (!candidates.length) throw new Error('Appliance dataset has no clearly different pairs.');

  const random = randomGenerator(seed);
  for (let index = candidates.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [candidates[index], candidates[other]] = [candidates[other], candidates[index]];
  }

  return candidates;
}

export function generatePairs(seed: string, count = 10): AppliancePair[] {
  const candidates = shuffledPairs(seed);
  return Array.from({ length: count }, (_, index) => candidates[index % candidates.length]);
}

export function generatePair(seed: string, index: number): AppliancePair | undefined {
  const candidates = shuffledPairs(seed);
  return candidates[index % candidates.length];
}
