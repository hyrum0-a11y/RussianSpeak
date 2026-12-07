// Offline word lookup for press-and-hold: any form of a word → its dictionary form + a short meaning.
// Data: src/data/dictData.ts (built by scripts/build-dict.py from OpenRussian.org, CC BY-SA 4.0).
// Pure (no Expo imports) so it can be unit-tested; the data is passed in or loaded on first use.

const ACUTE = '́';

export type Kind = 'n' | 'v' | 'a' | 'o';

export type Sense = {
  /** Dictionary form with stress mark, e.g. "идти́". */
  lemma: string;
  kind: Kind;
  /** Noun gender (m/f/n/pl) or verb aspect (i = imperfective, p = perfective). */
  extra: string;
  /** Short English meaning. */
  en: string;
  /** Which form the held word is (e.g. ["pf"] = past, feminine). Empty when it is the dictionary form. */
  tags: string[];
};

export type WordInfo = {
  /** The held word as written, with a stress mark when the dictionary knows it. */
  form: string;
  senses: Sense[];
};

/** Lowercase, no stress marks, ё→е, letters and hyphens only. */
export function lexKey(w: string): string {
  return w
    .toLowerCase()
    .replace(/́/g, '')
    .replace(/ё/g, 'е')
    .replace(/[^а-я-]/g, '')
    .replace(/^-+|-+$/g, '');
}

const stress = (s: string) => s.replace(/'/g, ACUTE);

type Line = { lemma: string; kind: Kind; extra: string; en: string; forms: { tags: string[]; form: string }[] };

function parseLine(line: string): Line {
  const [lemma, kind, extra, en, stem, items] = line.split('|');
  const forms = (items === undefined ? [] : items.split(',')).map((it) => {
    const eq = it.indexOf('=');
    return eq === -1 ? { tags: [], form: stem + it } : { tags: it.slice(0, eq).split('.'), form: stem + it.slice(eq + 1) };
  });
  return { lemma, kind: kind as Kind, extra, en, forms };
}

export class Lexicon {
  private lines: string[];
  private stems: string[] | null = null;

  constructor(data: string) {
    this.lines = data.split('\n');
  }

  /**
   * Lines whose forms could spell `key`: every form is stem + ending, so the stem must be a
   * prefix of the key. Scanning stems is fast and needs no big lookup table in memory.
   */
  private candidates(key: string): number[] {
    const stems = (this.stems ??= this.lines.map((l) => {
      const parts = l.split('|', 5);
      return lexKey(parts[4] ?? '');
    }));
    const out: number[] = [];
    for (let i = 0; i < stems.length; i++) {
      if (!key.startsWith(stems[i])) continue;
      if (parseLine(this.lines[i]).forms.some((f) => lexKey(f.form) === key)) out.push(i);
    }
    return out;
  }

  /** Look a word up. Returns null when the offline dictionary doesn't know it. */
  find(word: string): WordInfo | null {
    const raw = word.replace(/^[^\p{L}]+|[^\p{L}́]+$/gu, '');
    const key = lexKey(raw);
    if (!key) return null;
    // "что-то", "по-русски": try the whole word, then the part before the hyphen.
    for (const k of key.includes('-') ? [key, key.split('-')[0], key.replace(/-/g, '')] : [key]) {
      const hits = this.candidates(k);
      if (!hits.length) continue;
      let form = raw;
      const senses = hits.slice(0, 3).map((i) => {
        const line = parseLine(this.lines[i]);
        const tags: string[] = [];
        for (const f of line.forms) {
          if (lexKey(f.form) !== k) continue;
          if (form === raw && f.form.includes("'") && !raw.includes(ACUTE)) form = stress(f.form);
          for (const t of f.tags) if (!tags.includes(t)) tags.push(t);
        }
        const isLemma = lexKey(line.lemma) === k && (tags.length === 0 || tags.some((t) => ['inf', 's0', 'm0', ''].includes(t)));
        return { lemma: stress(line.lemma), kind: line.kind, extra: line.extra, en: line.en, tags: isLemma ? [] : tags };
      });
      // Keep the writer's own capital letter.
      if (form !== raw && raw[0] !== raw[0].toLowerCase()) form = form[0].toUpperCase() + form.slice(1);
      return { form, senses };
    }
    return null;
  }
}

let shared: Lexicon | null = null;

/** The app's dictionary, loaded the first time a word is held. */
export function lexicon(): Lexicon {
  if (!shared) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const data: string = require('../data/dictData').default;
    shared = new Lexicon(data);
  }
  return shared;
}

// ---- Labels (Russian, with English for press-and-hold) ----

export type Label = { ru: string; en: string };

const CASES: Label[] = [
  { ru: 'имени́тельный', en: 'nominative: the subject' },
  { ru: 'роди́тельный', en: 'genitive: "of", after нет, мно́го, у, из, без…' },
  { ru: 'да́тельный', en: 'dative: "to / for" someone, after к, по' },
  { ru: 'вини́тельный', en: 'accusative: the object, after в / на (motion), про' },
  { ru: 'твори́тельный', en: 'instrumental: "with / by", after с, ме́жду, над, под' },
  { ru: 'предло́жный', en: 'prepositional: after о (about), в / на (place)' },
];
const PERSON = ['я', 'ты', 'он / она́', 'мы', 'вы', 'они́'];
const PERSON_EN = ['I', 'you', 'he / she', 'we', 'you (pl./formal)', 'they'];
const GENDER: Record<string, Label> = {
  m: { ru: 'м. р.', en: 'masculine' },
  f: { ru: 'ж. р.', en: 'feminine' },
  n: { ru: 'ср. р.', en: 'neuter' },
  x: { ru: 'мн. ч.', en: 'plural' },
};

/** What a form tag means, e.g. "pf" → проше́дшее вре́мя, она́. */
export function tagLabel(tag: string): Label | null {
  const c = Number(tag.slice(1));
  switch (tag) {
    case 'inf':
      return { ru: 'инфинити́в', en: 'infinitive: "to …"' };
    case 'imp':
      return { ru: 'повели́тельное наклоне́ние', en: 'command: "do it!"' };
    case 'pm':
      return { ru: 'проше́дшее вре́мя, он', en: 'past tense, he / masculine' };
    case 'pf':
      return { ru: 'проше́дшее вре́мя, она́', en: 'past tense, she / feminine' };
    case 'pn':
      return { ru: 'проше́дшее вре́мя, оно́', en: 'past tense, it / neuter' };
    case 'pp':
      return { ru: 'проше́дшее вре́мя, они́', en: 'past tense, they / plural' };
    case 'sh':
      return { ru: 'кра́ткая фо́рма', en: 'short form (used after the noun: он рад, она́ права́)' };
    case 'cmp':
      return { ru: 'сравни́тельная сте́пень', en: 'comparative: "more …, …er"' };
    case 'sup':
      return { ru: 'превосхо́дная сте́пень', en: 'superlative: "the most …"' };
  }
  const kind = tag[0];
  if (kind === 'r' && PERSON[c]) return { ru: `настоя́щее вре́мя, ${PERSON[c]}`, en: `present tense, ${PERSON_EN[c]}` };
  if (kind === 'f' && tag.length === 2 && PERSON[c]) return { ru: `бу́дущее вре́мя, ${PERSON[c]}`, en: `future tense, ${PERSON_EN[c]}` };
  if ((kind === 's' || kind === 'p') && CASES[c])
    return { ru: `${CASES[c].ru} паде́ж, ${kind === 's' ? 'ед. ч.' : 'мн. ч.'}`, en: `${CASES[c].en}; ${kind === 's' ? 'singular' : 'plural'}` };
  if (kind === 'q' && CASES[c]) return { ru: `${CASES[c].ru} паде́ж`, en: CASES[c].en };
  if (GENDER[kind] && CASES[c]) return { ru: `${CASES[c].ru} паде́ж, ${GENDER[kind].ru}`, en: `${CASES[c].en}; ${GENDER[kind].en}` };
  return null;
}

/** Part of speech line, e.g. "глаго́л, несоверше́нный вид". */
export function kindLabel(s: Pick<Sense, 'kind' | 'extra'>): Label {
  if (s.kind === 'v') {
    const asp = s.extra === 'p' ? { ru: 'соверше́нный вид', en: 'perfective (finished, one-time action)' } : s.extra === 'i' ? { ru: 'несоверше́нный вид', en: 'imperfective (ongoing or repeated action)' } : null;
    return asp ? { ru: `глаго́л, ${asp.ru}`, en: `verb, ${asp.en}` } : { ru: 'глаго́л', en: 'verb' };
  }
  if (s.kind === 'n') {
    const g = GENDER[s.extra === 'pl' ? 'x' : s.extra];
    return g ? { ru: `существи́тельное, ${g.ru}`, en: `noun, ${g.en}` } : { ru: 'существи́тельное', en: 'noun' };
  }
  if (s.kind === 'a') return { ru: 'прилага́тельное', en: 'adjective' };
  return { ru: '', en: '' };
}

/** Up to two readings of a form, joined: "роди́тельный паде́ж, ед. ч. / вини́тельный паде́ж, ед. ч.". */
export function formLabel(tags: string[]): Label | null {
  const labels = tags.map(tagLabel).filter((l): l is Label => !!l);
  // Same ending in several cases (e.g. ед. ч. род. = вин.): show at most two.
  const uniq = labels.filter((l, i) => labels.findIndex((x) => x.ru === l.ru) === i).slice(0, 2);
  if (!uniq.length) return null;
  return { ru: uniq.map((l) => l.ru).join(' / '), en: uniq.map((l) => l.en).join(' / ') };
}
