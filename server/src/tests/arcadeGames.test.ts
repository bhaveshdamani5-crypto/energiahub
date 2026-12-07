import { describe, expect, it } from 'vitest';
import { CONSTANTS } from '../config/constants';
import { generatePair, generatePairs, monthlyApplianceKwh } from '../lib/games/showdown';
import { scoreWattleGuess, WATTLE_ALLOWED_GUESSES, WATTLE_WORDS, getWattleWord, wattleDayNumber } from '../lib/games/wattleWords';

describe('Watt-le game rules', () => {
  it('handles duplicate letters without marking more tiles than the answer contains', () => {
    expect(scoreWattleGuess('PANEL', 'LLAMA')).toEqual(['present', 'absent', 'present', 'absent', 'absent']);
    expect(scoreWattleGuess('WATTS', 'STATS')).toEqual(['absent', 'present', 'present', 'correct', 'correct']);
  });

  it('uses a stable daily answer and accepts only valid five-letter words', () => {
    const day = wattleDayNumber('2026-12-06');
    expect(getWattleWord(day)).toEqual(getWattleWord(day));
    expect(WATTLE_WORDS.every(({ word }) => word.length === 5 && WATTLE_ALLOWED_GUESSES.has(word))).toBe(true);
    expect(WATTLE_ALLOWED_GUESSES.has('CHARG')).toBe(false);
    expect(WATTLE_ALLOWED_GUESSES.has('FRUGA')).toBe(false);
  });
});

describe('Appliance Showdown calculations and rounds', () => {
  it('computes monthly kWh from the published appliance assumptions', () => {
    const fan = CONSTANTS.APPLIANCES.find(({ id }) => id === 'ceiling-fan');
    expect(fan).toBeDefined();
    expect(monthlyApplianceKwh(fan!)).toBe(27);
  });

  it('generates stable pairs with a meaningful usage difference', () => {
    const first = generatePairs('2026-12-06', 10);
    expect(generatePairs('2026-12-06', 10)).toEqual(first);
    expect(first).toHaveLength(10);
    for (const pair of first) {
      const high = Math.max(monthlyApplianceKwh(pair.left), monthlyApplianceKwh(pair.right));
      const low = Math.min(monthlyApplianceKwh(pair.left), monthlyApplianceKwh(pair.right));
      expect(low).toBeLessThanOrEqual(high * 0.8);
      expect(pair.answerIndex).toBe(monthlyApplianceKwh(pair.left) > monthlyApplianceKwh(pair.right) ? 0 : 1);
    }
    expect(generatePair('2026-12-06', 4)).toEqual(first[4]);
  });
});
