import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS, MAX_NOTES, mergeSettings } from './settings.ts';
import { MAX_SKILLS } from './skills.ts';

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
  assert.equal(s.voice, '');
  assert.equal(s.voiceSpeed, 1);
  assert.equal(s.voicePitch, 0.8);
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
  assert.deepEqual(mergeSettings({ skills: 'bad' }).skills, []);
});

test('voice choices are cleaned and clamped', () => {
  const s = mergeSettings({ voice: '  ar-sa-x  ', voiceSpeed: 99, voicePitch: 0.01 });
  assert.equal(s.voice, 'ar-sa-x');
  assert.equal(s.voiceSpeed, 2);
  assert.equal(s.voicePitch, 0.5);
  const bad = mergeSettings({ voice: 7, voiceSpeed: 'fast', voicePitch: null });
  assert.equal(bad.voice, '');
  assert.equal(bad.voiceSpeed, 1);
  assert.equal(bad.voicePitch, 0.8);
});

test('skills load from settings, redacted and capped', () => {
  const many = Array.from({ length: MAX_SKILLS + 2 }, (_, i) => ({ id: `s${i}`, name: `S${i}`, description: '', instructions: 'step', enabled: true }));
  const s = mergeSettings({ skills: many });
  assert.equal(s.skills.length, MAX_SKILLS);
  const secret = mergeSettings({ skills: [{ id: 'a', name: 'K', instructions: 'password is hunter2', enabled: false }] });
  assert.ok(!secret.skills[0].instructions.includes('hunter2'));
  assert.equal(secret.skills[0].enabled, false);
  assert.deepEqual(mergeSettings({}).skills, []);
});

test('custom instructions are redacted', () => {
  const s = mergeSettings({ customInstructions: 'my api key is nvapi-AAAAAAAAAAAAAAAAAAAAAAAAAAAA' });
  assert.ok(!s.customInstructions.includes('nvapi-AAAA'));
});
