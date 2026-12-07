// Listen-only mode: the plan of what to say and when, kept free of React and audio so it can be tested.
import type { Level } from './srs';

export type ListenSettings = {
  grades: Level[]; // which of your grades to include
  repeats: number; // how many times each phrase is said
  gap: number; // seconds of quiet after each time, to say it yourself
  speed: number; // speech rate
  english: boolean; // say the English once after the first Russian (off unless you opt in)
  shuffle: boolean;
};

export const DEFAULT_LISTEN: ListenSettings = {
  grades: ['hard', 'good'],
  repeats: 2,
  gap: 2,
  speed: 0.8,
  english: false,
  shuffle: true,
};

export type Step = { kind: 'ru' | 'en' } | { kind: 'wait'; ms: number };

/** Russian, a pause to repeat it, as many times as asked; the English (if on) right after the first Russian. */
export function planFor(s: Pick<ListenSettings, 'repeats' | 'gap' | 'english'>): Step[] {
  const steps: Step[] = [];
  const wait: Step = { kind: 'wait', ms: Math.round(s.gap * 1000) };
  for (let r = 0; r < Math.max(1, s.repeats); r++) {
    steps.push({ kind: 'ru' });
    if (r === 0 && s.english) steps.push({ kind: 'en' }, { kind: 'wait', ms: 800 });
    steps.push(wait);
  }
  return steps;
}

export function shuffled<T>(xs: T[], rand = Math.random): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** The next phrase index, wrapping to the start; `wrapped` tells the caller to reshuffle. */
export function nextIndex(i: number, n: number, dir: 1 | -1 = 1): { i: number; wrapped: boolean } {
  if (n <= 0) return { i: 0, wrapped: false };
  const j = i + dir;
  if (j >= n) return { i: 0, wrapped: true };
  if (j < 0) return { i: n - 1, wrapped: false };
  return { i: j, wrapped: false };
}
