import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_TRANSLATE_CHARS, translationRequest, translationTarget } from './translate.ts';

test('Arabic text goes to English and other text goes to Arabic', () => {
  assert.equal(translationTarget('مرحبا'), 'en');
  assert.equal(translationTarget('Hello'), 'ar');
  const ar = translationRequest('Good morning');
  assert.equal(ar.ok, true);
  if (ar.ok) {
    assert.equal(ar.target, 'ar');
    assert.match(ar.prompt, /into Arabic/);
    assert.match(ar.prompt, /<text>\nGood morning\n<\/text>/);
    assert.match(ar.prompt, /Do not use any tools or phone actions/);
  }
  const en = translationRequest('صباح الخير');
  assert.equal(en.ok && en.target, 'en');
});

test('the Translate word is removed, and an explicit target wins', () => {
  const a = translationRequest('ترجم Hello world');
  assert.equal(a.ok, true);
  if (a.ok) {
    assert.equal(a.target, 'ar');
    assert.ok(a.prompt.includes('<text>\nHello world\n</text>'));
    assert.ok(!a.prompt.includes('ترجم'));
  }
  const b = translationRequest('translate صباح الخير');
  assert.equal(b.ok && b.target, 'en');
  const c = translationRequest('ترجم إلى الإنجليزية: مرحبا');
  assert.equal(c.ok && c.target, 'en');
  if (c.ok) assert.ok(!c.prompt.includes('الإنجليزية'));
  const d = translationRequest('translate into Arabic: Good night');
  assert.equal(d.ok && d.target, 'ar');
  if (d.ok) assert.ok(d.prompt.includes('<text>\nGood night\n</text>'));
  const e = translationRequest('Hello', 'en');
  assert.equal(e.ok && e.target, 'en');
});

test('empty and too long text get clear messages, and secrets are redacted', () => {
  assert.equal(translationRequest('   ').ok, false);
  assert.equal(translationRequest('ترجم').ok, false);
  const long = translationRequest('a'.repeat(MAX_TRANSLATE_CHARS + 1));
  assert.equal(long.ok, false);
  if (!long.ok) assert.match(long.message, /too long/);
  const secret = translationRequest('my password is hunter2 and my key is nvapi-AAAAAAAAAAAAAAAAAAAAAAAAAAAA');
  assert.equal(secret.ok, true);
  if (secret.ok) {
    assert.ok(!secret.prompt.includes('hunter2'));
    assert.ok(!secret.prompt.includes('nvapi-AAAA'));
  }
});
