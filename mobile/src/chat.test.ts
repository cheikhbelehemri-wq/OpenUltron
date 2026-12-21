import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cutLastTurn, lastUserText, linesThroughLastUser } from './chat.ts';

const turn = [
  { role: 'user' as const, content: 'first' },
  { role: 'assistant' as const, content: 'answer one' },
  { role: 'user' as const, content: 'second' },
  { role: 'assistant' as const, content: 'answer two' },
];

test('the last turn is cut back to just after the earlier answer', () => {
  const cut = cutLastTurn(turn);
  assert.ok(cut);
  assert.equal(cut.text, 'second');
  assert.deepEqual(cut.before.map((m) => m.content), ['first', 'answer one']);
});

test('nothing to repeat without a user message', () => {
  assert.equal(cutLastTurn([{ role: 'assistant', content: 'hi' }]), null);
  assert.equal(cutLastTurn([]), null);
});

test('the last user text is found for editing', () => {
  assert.equal(lastUserText(turn), 'second');
  assert.equal(lastUserText([]), '');
});

test('chat lines keep the last user line and drop the answer after it', () => {
  const lines = [
    { id: 1, role: 'user', text: 'first' },
    { id: 2, role: 'ultron', text: 'answer one' },
    { id: 3, role: 'note', text: 'note' },
    { id: 4, role: 'user', text: 'second' },
    { id: 5, role: 'ultron', text: 'answer two' },
  ];
  const kept = linesThroughLastUser(lines);
  assert.deepEqual(kept.map((l) => l.id), [1, 2, 3, 4]);
});
