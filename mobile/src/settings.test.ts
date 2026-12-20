import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS, MAX_NOTES, mergeSettings } from './settings.ts';

test('old settings load without losing anything', () => {
  const s = mergeSettings({ speak: false, language: 'ar', callMe: 'chef', historyWindow: 24, access: { apps: false, contacts: false } });
  assert.equal(s.speak, false);
  assert.equal(s.language, 'ar');
  assert.equal(s.callMe, 'chef');
  assert.equal(s.historyWindow, 24);
  assert.equal(s.access.apps, false);
  assert.equal(s.access.calendar, true);
  assert.equal(s.screen, undefined);
  assert.equal(s.markdown, DEFAULTS.markdown);
  assert.equal(s.maskModelName, false);
  assert.equal(s.maxReplyTokens, 1200);
});

test('a corrupt or empty file falls back to defaults', () => {
  for (const bad of [null, undefined, 'oops', 42, []]) {
    const s = mergeSettings(bad);
    assert.equal(s.language, 'en');
    assert.equal(s.assistantName, 'Ultron');
    assert.deepEqual(s.notes, []);
  }
});

test('wrong values are replaced by safe ones', () => {
  const s = mergeSettings({ language: 'xx', historyWindow: 999, maxReplyTokens: 999999, temperature: 9, notes: [{ text: '' }, { text: 'ok' }, 'bad'] });
  assert.equal(s.language, 'en');
  assert.equal(s.historyWindow, 12);
  assert.equal(s.maxReplyTokens, 1200);
  assert.equal(s.temperature, 2);
  assert.equal(s.notes.length, 1);
  assert.equal(s.notes[0].text, 'ok');
});

test('notes are redacted and capped', () => {
  const many = Array.from({ length: MAX_NOTES + 5 }, (_, i) => ({ id: `n${i}`, text: `note ${i}`, enabled: true }));
  const s = mergeSettings({ notes: many });
  assert.equal(s.notes.length, MAX_NOTES);
  const secret = mergeSettings({ notes: [{ id: 'a', text: 'password is hunter2', enabled: true }] });
  assert.ok(!secret.notes[0].text.includes('hunter2'));
  const off = mergeSettings({ notes: [{ id: 'a', text: 'keep', enabled: false }] });
  assert.equal(off.notes[0].enabled, false);
});

test('custom instructions are redacted', () => {
  const s = mergeSettings({ customInstructions: 'my api key is nvapi-AAAAAAAAAAAAAAAAAAAAAAAAAAAA' });
  assert.ok(!s.customInstructions.includes('nvapi-AAAA'));
});
