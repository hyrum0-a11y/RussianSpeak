import { test } from 'node:test';
import assert from 'node:assert/strict';
import data from '../data/dictData.ts';
import { Lexicon, formLabel, kindLabel, lexKey } from './lexicon.ts';

const lex = new Lexicon(data);
const first = (w: string) => lex.find(w)?.senses[0];

test('finds the dictionary form of inflected words', () => {
  assert.equal(first('шла')?.lemma, 'идти́');
  assert.deepEqual(first('шла')?.tags, ['pf']);
  assert.equal(first('людьми')?.lemma, 'челове́к');
  assert.ok(lex.find('лучше')?.senses.some((s) => s.lemma.replace(/\u0301/g, '') === 'хороший'));
  assert.equal(first('на')?.lemma, 'на');
  assert.equal(lex.find('ему')?.form, 'ему́');
  assert.equal(first('скажу')?.lemma, 'сказа́ть');
  assert.equal(first('ему')?.lemma.replace(/́/g, ''), 'он');
  assert.equal(first('нему')?.lemma.replace(/́/g, ''), 'он');
});

test('handles stress marks, capitals, ё and punctuation', () => {
  assert.equal(first('Шла́,')?.lemma, 'идти́');
  assert.equal(first('«Идёт»')?.lemma, 'идти́');
  assert.equal(lex.find('шла')?.form, 'шла́');
  assert.equal(lex.find('Шла')?.form, 'Шла́');
});

test('the dictionary form itself has no form label', () => {
  assert.deepEqual(first('идти')?.tags, []);
  assert.deepEqual(first('дом')?.tags, []);
});

test('unknown words return null', () => {
  assert.equal(lex.find('бзжщ'), null);
  assert.equal(lex.find('hello'), null);
});

test('labels', () => {
  assert.equal(formLabel(['pf'])?.ru, 'проше́дшее вре́мя, она́');
  assert.match(formLabel(['s1', 's3'])?.ru ?? '', /роди́тельный.*вини́тельный/);
  assert.equal(kindLabel({ kind: 'v', extra: 'i' }).ru, 'глаго́л, несоверше́нный вид');
  assert.equal(lexKey('Ёлка́!'), 'елка');
});
