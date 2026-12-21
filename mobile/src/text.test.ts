import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scriptLanguage, speechTag, systemPrompt } from './text.ts';

test('Arabic recognition locale follows the device locale or uses Saudi Arabic', () => {
  assert.equal(speechTag('ar', 'ar-EG'), 'ar-EG');
  assert.equal(speechTag('ar', 'en-GB'), 'ar-SA');
  assert.equal(speechTag('auto', 'ar-MA'), 'ar-MA');
  assert.equal(speechTag('hi', 'en-IN'), 'hi-IN');
});

test('language instructions cover Arabic, automatic replies, and English', () => {
  const prompt = (language: 'ar' | 'auto' | 'en') => systemPrompt({ language, style: 'short', callMe: '' });
  assert.match(prompt('ar'), /Modern Standard Arabic/);
  assert.match(prompt('ar'), /dialect/);
  assert.match(prompt('auto'), /language the user wrote in/);
  assert.match(prompt('en'), /Always reply in English/);
});

test('enabled skills go into the prompt as user data before the rules', () => {
  const prompt = systemPrompt({ language: 'en', style: 'short', callMe: '' }, '', false, '', {
    skills: [
      { name: 'Trip planner', instructions: 'Always list three choices first.', enabled: true },
      { name: 'Off', instructions: 'Never used.', enabled: false },
    ],
  });
  assert.match(prompt, /<user_skills>- Trip planner: Always list three choices first\.<\/user_skills>/);
  assert.ok(!prompt.includes('Never used'));
  assert.ok(prompt.indexOf('<user_skills>') < prompt.indexOf('Speech-to-text can mishear'));
  assert.deepEqual(
    systemPrompt({ language: 'en', style: 'short', callMe: '' }, '', false, '', { skills: [{ name: 'Empty', instructions: '  ', enabled: true }] }).includes('<user_skills>'),
    false,
  );
});

test('speech language follows Arabic and Hindi script within mixed-language text', () => {
  assert.equal(scriptLanguage('مرحبًا Ultron'), 'ar');
  assert.equal(scriptLanguage('नमस्ते Ultron'), 'hi');
  assert.equal(scriptLanguage('Hello Ultron'), 'en');
});
