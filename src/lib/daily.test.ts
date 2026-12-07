import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextTimes, pickDaily, timeLabel } from './daily.ts';

test('nextTimes starts today if the time is still ahead, else tomorrow', () => {
  const morning = new Date(2026, 11, 7, 7, 0).getTime();
  const [a, b] = nextTimes(morning, 9, 30, 2);
  assert.deepEqual(new Date(a), new Date(2026, 11, 7, 9, 30));
  assert.deepEqual(new Date(b), new Date(2026, 11, 8, 9, 30));
  const evening = new Date(2026, 11, 7, 20, 0).getTime();
  assert.deepEqual(new Date(nextTimes(evening, 9, 30, 1)[0]), new Date(2026, 11, 8, 9, 30));
});

test('pickDaily uses every card before repeating, never twice in a row', () => {
  const pool = ['a', 'b', 'c'];
  const days = pickDaily(pool, 30);
  assert.equal(days.length, 30);
  assert.deepEqual([...days.slice(0, 3)].sort(), pool);
  for (let i = 1; i < days.length; i++) assert.notEqual(days[i], days[i - 1]);
  assert.deepEqual(pickDaily([], 5), []);
  assert.deepEqual(pickDaily(['x'], 3), ['x', 'x', 'x']);
});

test('timeLabel pads minutes', () => {
  assert.equal(timeLabel(8, 5), '8:05');
  assert.equal(timeLabel(21, 30), '21:30');
});
