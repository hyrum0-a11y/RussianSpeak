// Tiny store for the press-and-hold word popup, so any screen can open it.

export type PopupRequest = {
  /** Words to offer. One word opens straight on its entry. */
  words: string[];
  /** The word to show first. */
  word?: string;
  /** English of the whole label or button that was held, if any. */
  en?: string;
  /** An extra button, e.g. "this lyric line is playing now" (holding a lyric line used to do that). */
  action?: PopupAction;
};

export type PopupAction = { label: string; en: string; run: () => void };

type Listener = (r: PopupRequest | null) => void;
const listeners = new Set<Listener>();

export function onPopup(l: Listener): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

function emit(r: PopupRequest | null) {
  for (const l of listeners) l(r);
}

const WORD = /[А-Яа-яЁё́]+(?:-[А-Яа-яЁё́]+)*/g;

/** Russian words in a piece of text, in order, without repeats. */
export function russianWords(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(WORD)) if (!out.some((w) => w.toLowerCase() === m[0].toLowerCase())) out.push(m[0]);
  return out;
}

/** Hold on one word: show its dictionary form and meaning. `context` is the label/sentence it sits in. */
export function showWord(word: string, opts: { en?: string; context?: string; action?: PopupAction } = {}) {
  const words = opts.en && opts.context ? russianWords(opts.context) : [word];
  emit({ words: words.length ? words : [word], word, en: opts.en, action: opts.action });
}

/** Hold on a whole button or label: show its English, plus its words to look up. */
export function showLabel(ru: string, en?: string) {
  emit({ words: russianWords(ru), en });
}

export function closePopup() {
  emit(null);
}
