const IST_OFFSET_MS = 330 * 60_000;

export function millisecondsUntilNextIstMidnight(now = new Date()): number {
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  const nextMidnightUtc = Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate() + 1);
  return nextMidnightUtc - IST_OFFSET_MS - now.getTime();
}
