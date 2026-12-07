#!/usr/bin/env python3
"""Build src/data/dict.json, the offline word dictionary used by press-and-hold.

Source: OpenRussian.org dictionary data (CC BY-SA 4.0),
https://github.com/Badestrand/russian-dictionary — download nouns.csv, verbs.csv,
adjectives.csv and others.csv into one folder and pass it as the argument:

    python3 scripts/build-dict.py /path/to/csvs

Output format (compact so the app stays small):
  { "e": [[lemma, kind, english, extra], ...],    lemma has stress marks (U+0301)
    "f": "form:entry.tag,entry.tag;form:..." }    forms without stress, ё→е; tag = which form it is
The app builds a lookup table from "f" the first time a word is held.
"""
import csv, json, os, re, sys

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'data', 'dictData.ts')
LIMIT = {'nouns': 14000, 'verbs': 7500, 'adjectives': 7000, 'others': 5100}
ACUTE = '́'

def accent(s):
    return s.strip().replace("'", ACUTE)

def key(s):
    s = s.strip().lower().replace("'", '').replace(ACUTE, '').replace('ё', 'е')
    return s

def en_short(s):
    # First two senses, at most ~60 characters.
    seen, parts = set(), []
    for sense in re.split(r'[;]', s):
        words = []
        for w in (x.strip() for x in sense.split(',')):
            if w and w.lower() not in seen:
                seen.add(w.lower())
                words.append(w)
        if words:
            parts.append(', '.join(words))
    out = '; '.join(parts[:2])
    if len(out) > 60:
        out = out[:60].rsplit(',', 1)[0].rsplit(' ', 1)[0] + '…'
    return out

def rows(name):
    with open(os.path.join(SRC, name + '.csv'), encoding='utf-8') as f:
        return list(csv.DictReader(f, delimiter='\t'))

entries = []   # [lemma, kind, en, extra]
forms = {}     # key -> list of "idx.tag"
acc_of = {}    # (idx, key) -> spelling with stress

def add_form(form_cell, idx, tag):
    for raw in (form_cell or '').split(','):
        k = key(raw)
        if not k or not re.fullmatch(r'[а-я-]+', k):
            continue
        a = raw.strip().lower().replace(ACUTE, "'")
        if "'" in a or (idx, k) not in acc_of:
            acc_of[(idx, k)] = a
        lst = forms.setdefault(k, [])
        v = f'{idx}.{tag}' if tag else str(idx)
        # One tag per entry is enough when several forms are spelled the same (e.g. acc = gen);
        # keep the first, but remember the others in the same tag list.
        for i, old in enumerate(lst):
            if old.split('.')[0] == str(idx):
                if tag and tag not in old.split('.')[1:]:
                    lst[i] = old + '.' + tag
                break
        else:
            lst.append(v)

CASES = ['nom', 'gen', 'dat', 'acc', 'inst', 'prep']

for name in ['others', 'nouns', 'verbs', 'adjectives']:
    n = 0
    for r in rows(name):
        if n >= LIMIT[name]:
            break
        en = en_short(r.get('translations_en', ''))
        bare = r['bare'].strip()
        if not en or ' ' in bare or not re.fullmatch(r'[а-яё-]+', bare.lower()):
            continue
        n += 1
        idx = len(entries)
        if name == 'nouns':
            g = r.get('gender', '')
            extra = g if g in ('m', 'f', 'n') else ('pl' if r.get('pl_only') == '1' else '')
            entries.append([accent(r['accented']), 'n', en, extra])
            add_form(r['bare'], idx, '')
            for num in ('sg', 'pl'):
                for ci, c in enumerate(CASES):
                    add_form(r.get(f'{num}_{c}'), idx, f'{num[0]}{ci}')
        elif name == 'verbs':
            asp = {'imperfective': 'i', 'perfective': 'p'}.get(r.get('aspect', ''), '')
            entries.append([accent(r['accented']), 'v', en, asp])
            add_form(r['bare'], idx, 'inf')
            for c, t in [('imperative_sg', 'imp'), ('imperative_pl', 'imp'), ('past_m', 'pm'), ('past_f', 'pf'),
                         ('past_n', 'pn'), ('past_pl', 'pp')]:
                add_form(r.get(c), idx, t)
            for i, p in enumerate(['sg1', 'sg2', 'sg3', 'pl1', 'pl2', 'pl3']):
                add_form(r.get(f'presfut_{p}'), idx, f'f{i}' if asp == 'p' else f'r{i}')
        elif name == 'adjectives':
            entries.append([accent(r['accented']), 'a', en, ''])
            add_form(r['bare'], idx, '')
            for g in ('m', 'f', 'n', 'pl'):
                for ci, c in enumerate(CASES):
                    add_form(r.get(f'decl_{g}_{c}'), idx, f'{g[0]}{ci}' if g != 'pl' else f'x{ci}')
                add_form(r.get(f'short_{g}'), idx, 'sh')
            add_form(r.get('comparative'), idx, 'cmp')
            add_form(r.get('superlative'), idx, 'sup')
        else:
            entries.append([accent(r['accented']), 'o', en, ''])
            add_form(r['bare'], idx, '')

# Personal pronouns: OpenRussian lists them without their case forms.
PRON = {
    'я': "меня' мне' меня' мно'й мне'", 'ты': "тебя' тебе' тебя' тобо'й тебе'", 'он': "его' ему' его' и'м нём",
    'она': "её е'й её е'й/е'ю не'й", 'оно': "его' ему' его' и'м нём",
    'мы': "на'с на'м на'с на'ми на'с", 'вы': "ва'с ва'м ва'с ва'ми ва'с", 'они': "и'х и'м и'х и'ми ни'х",
}
lemma_idx = {key(e[0]): i for i, e in reversed(list(enumerate(entries))) if e[1] == 'o'}
for lemma, fs in PRON.items():
    i = lemma_idx.get(lemma)
    if i is None:
        continue
    for ci, f in enumerate(fs.split(' '), start=1):
        for v in f.split('/'):
            add_form(v, i, f'q{ci}')
            # After prepositions он/она/оно/они take н-: к нему, с ней, о них.
            if ci > 1 and lemma not in ('я', 'ты', 'мы', 'вы') and not v.startswith('н'):
                # её → неё, его' → него'
                add_form('н' + v, i, f'q{ci}')


# Compact text: one line per entry, forms written as a shared stem plus endings.
#   lemma|kind|extra|english|stem|tag=ending,tag=ending.ending,...
# lemma and endings keep stress marks as an apostrophe after the vowel.
by_entry = {}
for k, lst in forms.items():
    for v in lst:
        parts = v.split('.')
        by_entry.setdefault(int(parts[0]), []).append((acc_of.get((int(parts[0]), k), k), parts[1:]))
lines = []
for i, (lemma, kind, en, extra) in enumerate(entries):
    fs = by_entry.get(i, [])
    words = [w for w, _ in fs]
    stem = os.path.commonprefix(words) if words else ''
    # Group by tag list so "a.b=ending" is written once.
    items = []
    for w, tags in fs:
        items.append(('.'.join(tags) + '=' if tags else '') + w[len(stem):])
    lines.append('|'.join([lemma.replace(ACUTE, "'"), kind, extra, en.replace('|', '/'), stem, ','.join(items)]))
text = '\n'.join(lines)
with open(OUT, 'w', encoding='utf-8') as f:
    f.write('// Generated by scripts/build-dict.py from OpenRussian.org data (CC BY-SA 4.0). Do not edit.\n')
    f.write('export default ' + json.dumps(text, ensure_ascii=False) + ';\n')
print(len(entries), 'entries', len(forms), 'forms', os.path.getsize(OUT) // 1024, 'KB')
