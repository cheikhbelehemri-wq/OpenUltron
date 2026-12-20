import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assistantStep } from './assistant.ts';

test('assistant session moves from listening through work and closes when done', () => {
  assert.equal(assistantStep('idle', 'show'), 'listening');
  assert.equal(assistantStep('listening', 'work'), 'working');
  assert.equal(assistantStep('working', 'listen'), 'listening');
  assert.equal(assistantStep('working', 'done'), 'closed');
});

test('Stop and external dismissal close the session permanently', () => {
  for (const event of ['stop', 'dismiss'] as const) {
    assert.equal(assistantStep('listening', event), 'closed');
    assert.equal(assistantStep('closed', 'listen'), 'closed');
  }
});
