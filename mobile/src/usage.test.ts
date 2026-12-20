import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addUsage, estimateTokens, normalizeUsage, resetUsage, usageDays, usageFor } from './usage.ts';

const day1 = new Date(2026, 11, 20, 10, 0, 0);
const day2 = new Date(2026, 11, 21, 9, 0, 0);
const nextMonth = new Date(2027, 0, 2, 9, 0, 0);

test('usage days are local dates', () => {
  assert.deepEqual(usageDays(day1), { day: '2026-12-20', month: '2026-12' });
});

test('tokens add up for today and this month, and roll over', () => {
  let store = addUsage({}, 'p1', 100, day1);
  store = addUsage(store, 'p1', 50, day1);
  assert.deepEqual(usageFor(store, 'p1', day1), { today: 150, month: 150 });
  store = addUsage(store, 'p1', 40, day2);
  assert.deepEqual(usageFor(store, 'p1', day2), { today: 40, month: 190 });
  store = addUsage(store, 'p1', 10, nextMonth);
  assert.deepEqual(usageFor(store, 'p1', nextMonth), { today: 10, month: 10 });
});

test('profiles are counted apart, and reset works', () => {
  let store = addUsage({}, 'a', 5, day1);
  store = addUsage(store, 'b', 7, day1);
  assert.equal(usageFor(store, 'a', day1).today, 5);
  assert.equal(usageFor(store, 'b', day1).today, 7);
  store = resetUsage(store, 'a');
  assert.equal(usageFor(store, 'a', day1).today, 0);
  assert.equal(usageFor(store, 'b', day1).today, 7);
  assert.deepEqual(resetUsage(store), {});
});

test('estimate is about four characters per token', () => {
  assert.equal(estimateTokens('12345678'), 2);
  assert.equal(estimateTokens(''), 0);
});

test('broken saved totals are ignored', () => {
  const store = normalizeUsage({ good: { day: '2026-12-20', month: '2026-12', today: 3, monthTotal: 9 }, bad: { today: 5 }, nope: null });
  assert.deepEqual(Object.keys(store), ['good']);
  assert.deepEqual(normalizeUsage('x'), {});
});
