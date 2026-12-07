import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextIndex, planFor, shuffled } from './listen.ts';

test('plan repeats Russian with a pause after each, no English by default', () => {
  assert.deepEqual(planFor({ repeats: 2, gap: 1.5, english: false }), [
    { kind: 'ru' },
    { kind: 'wait', ms: 1500 },
    { kind: 'ru' },
    { kind: 'wait', ms: 1500 },
  ]);
});

test('English, when opted in, is said once after the first Russian', () => {
  const p = planFor({ repeats: 3, gap: 2, english: true });
  assert.equal(p.filter((s) => s.kind === 'en').length, 1);
  assert.equal(p[1].kind, 'en');
  assert.equal(p.filter((s) => s.kind === 'ru').length, 3);
});

test('at least one Russian even with 0 repeats', () => {
  assert.equal(planFor({ repeats: 0, gap: 1, english: false })[0].kind, 'ru');
});

test('next index wraps and flags a reshuffle; back wraps to the end', () => {
  assert.deepEqual(nextIndex(1, 3), { i: 2, wrapped: false });
  assert.deepEqual(nextIndex(2, 3), { i: 0, wrapped: true });
  assert.deepEqual(nextIndex(0, 3, -1), { i: 2, wrapped: false });
});

test('shuffle keeps every item', () => {
  assert.deepEqual(shuffled([1, 2, 3, 4]).sort(), [1, 2, 3, 4]);
});
