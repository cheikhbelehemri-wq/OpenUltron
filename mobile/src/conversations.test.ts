import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createConversationStore, type Conversation } from './conversations.ts';

const sample: Conversation = {
  id: 'one',
  title: 'Verification code 482913',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  messages: [{ role: 'user', content: 'verification code: 482913' }, { role: 'assistant', content: 'Done.' }],
};
function memory(initial: string | null = null) {
  let contents = initial;
  const store = createConversationStore({
    read: async () => contents,
    write: async (value) => { contents = value; },
    delete: async () => { contents = null; },
  });
  return { store, contents: () => contents };
}

test('conversation save/load redacts message and title text', async () => {
  const db = memory();
  await db.store.upsert(sample);
  assert.deepEqual((await db.store.load())[0].messages[0], { role: 'user', content: 'verification code: [hidden]' });
  assert.equal((await db.store.load())[0].title, 'Verification code [hidden]');
  assert.ok(!db.contents()?.includes('482913'));
});

test('missing and corrupt conversation files start as empty history', async () => {
  assert.deepEqual(await memory().store.load(), []);
  assert.deepEqual(await memory('{broken').store.load(), []);
});

test('conversations can be renamed, deleted individually, and deleted all at once', async () => {
  const db = memory();
  await db.store.upsert(sample);
  await db.store.rename('one', 'A safer title');
  assert.equal((await db.store.load())[0].title, 'A safer title');
  assert.deepEqual(await db.store.remove('one'), []);
  await db.store.upsert(sample);
  assert.deepEqual(await db.store.clear(), []);
  assert.deepEqual(await db.store.load(), []);
});
