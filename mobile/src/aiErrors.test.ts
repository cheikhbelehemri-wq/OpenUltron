import assert from 'node:assert/strict';
import { test } from 'node:test';
import { friendlyError, friendlyLine } from './aiErrors.ts';

test('every problem has a cause and a next step in the three languages', () => {
  const kinds = ['auth', 'quota', 'notfound', 'limit', 'network', 'timeout', 'server', 'unknown'] as const;
  for (const kind of kinds) {
    for (const lang of ['en', 'hi', 'ar'] as const) {
      const f = friendlyError(kind, lang);
      assert.ok(f.cause.length > 5 && f.next.length > 5, `${kind} ${lang}`);
      assert.ok(!/[{}]/.test(f.cause + f.next), 'no raw JSON');
    }
  }
});

test('each language answers in its own script and mentions the right next step', () => {
  assert.match(friendlyLine('auth', 'en'), /key/i);
  assert.match(friendlyLine('auth', 'ar'), /المفتاح/);
  assert.match(friendlyLine('notfound', 'en'), /model list/i);
  assert.match(friendlyLine('limit', 'hi'), /सीमा/);
  assert.equal(friendlyError('auth', 'auto').cause, friendlyError('auth', 'en').cause);
});

test('no key or model name is ever part of an error message', () => {
  const text = friendlyLine('auth', 'en');
  assert.ok(!/sk-|nvapi|Bearer/i.test(text));
});
