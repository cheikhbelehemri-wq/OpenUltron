import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_PITCH, DEFAULT_SPEED, clampPitch, clampSpeed, cleanVoiceId, speechOptions, tuned } from './speech.ts';

test('default voice choices use the phone voice at normal speed', () => {
  assert.deepEqual(speechOptions({}), { rate: DEFAULT_SPEED, pitch: DEFAULT_PITCH });
  assert.equal(tuned({}), false);
});

test('speed and pitch are clamped to safe values', () => {
  assert.equal(clampSpeed(9), 2);
  assert.equal(clampSpeed(0), 0.5);
  assert.equal(clampSpeed(1.26), 1.3);
  assert.equal(clampSpeed('fast'), DEFAULT_SPEED);
  assert.equal(clampSpeed(NaN), DEFAULT_SPEED);
  assert.equal(clampPitch(5), 2);
  assert.equal(clampPitch(0.1), 0.5);
  assert.equal(clampPitch(undefined), DEFAULT_PITCH);
});

test('a chosen voice id is trimmed, capped and passed to expo-speech', () => {
  assert.equal(cleanVoiceId('  en-us-x-sfg-local  '), 'en-us-x-sfg-local');
  assert.equal(cleanVoiceId(42), '');
  assert.equal(cleanVoiceId('v'.repeat(300)).length, 200);
  assert.deepEqual(speechOptions({ voice: ' ar-sa-1 ', speed: 1.2, pitch: 1 }), { voice: 'ar-sa-1', rate: 1.2, pitch: 1 });
  assert.equal(tuned({ speed: 1.2 }), true);
  assert.equal(tuned({ voice: 'ar-sa-1' }), true);
  assert.equal(tuned({ voice: '   ' }), false);
});
