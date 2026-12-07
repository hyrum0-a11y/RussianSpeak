/** Pure helpers for the opt-in "card of the day" notification (no React Native imports, so tests can run them). */

export type DailyPick = { id: string; deck: string; ru: string };

/** The next `n` times at hour:minute, starting today if that time hasn't passed yet. */
export function nextTimes(now: number, hour: number, minute: number, n: number): number[] {
  const d = new Date(now);
  d.setHours(hour, minute, 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    out.push(d.getTime());
    d.setDate(d.getDate() + 1);
  }
  return out;
}

/**
 * One card per day, shuffled, cycling through the whole pool before any card repeats.
 * `rand` is injectable for tests.
 */
export function pickDaily<T>(pool: T[], n: number, rand: () => number = Math.random): T[] {
  if (!pool.length) return [];
  const out: T[] = [];
  while (out.length < n) {
    const round = [...pool];
    for (let i = round.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [round[i], round[j]] = [round[j], round[i]];
    }
    // Don't show the same card two days running across a round boundary.
    if (out.length && round.length > 1 && round[0] === out[out.length - 1]) round.push(round.shift()!);
    out.push(...round);
  }
  return out.slice(0, n);
}

/** "8:05" style label for a time. */
export function timeLabel(hour: number, minute: number): string {
  return `${hour}:${String(minute).padStart(2, '0')}`;
}
