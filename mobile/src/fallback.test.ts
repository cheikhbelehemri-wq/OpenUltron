import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AiError, NO_AI, mayFallBack, thinkWithFallback, type Ai, type Status } from './brain.ts';

const P = (name: string, model = 'm'): { ai: Ai; name: string } => ({ ai: { ...NO_AI, model, key: 'k' }, name });

function service(...replies: [number, string][]) {
  const asked: { url: string; body: any }[] = [];
  const fetch = async (url: string, init: { headers: Record<string, string>; body: string }) => {
    asked.push({ url, body: JSON.parse(init.body) });
    const [status, text] = replies.shift()!;
    const bytes = new TextEncoder().encode(text);
    let at = 0;
    const read = async () => (at < bytes.length ? { done: false, value: bytes.slice(at, (at += 7)) } : { done: true });
    return { ok: status === 200, status, text: async () => text, body: { getReader: () => ({ read, cancel: async () => undefined }) } };
  };
  return { asked, fetch };
}
const say = (content: string) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\ndata: [DONE]\n\n`;
const use = (id: string, name: string, args: string) => `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id, function: { name, arguments: args } }] } }] })}\n\n`;

async function run(s: ReturnType<typeof service>, profiles: { ai: Ai; name: string }[], act = async (..._a: unknown[]): Promise<unknown> => ({ ok: true })) {
  let text = '';
  const who: string[] = [];
  const tools: string[] = [];
  for await (const item of thinkWithFallback(profiles, [{ role: 'user', content: 'hi' }], [{ type: 'function', function: { name: 'phone_timer', description: '', parameters: {} } }] as never, act, new AbortController().signal, s.fetch, { waits: [1, 1], onProfile: (n) => who.push(n) })) {
    if (typeof item === 'string') text += item;
    else if ((item as Status).type === 'tool') tools.push((item as { name: string }).name);
  }
  return { text, who, tools };
}

test('a busy or failing service moves on to the next profile before any action ran', async () => {
  const s = service([429, ''], [200, say('Ready.')]);
  const r = await run(s, [P('First'), P('Second')]);
  assert.equal(r.text, 'Ready.');
  assert.deepEqual(r.who, ['Second']);
});

test('a wrong key or missing model never falls back', () => {
  for (const status of [401, 403, 404]) {
    assert.equal(mayFallBack(status === 401 || status === 403 ? 'auth' : 'notfound'), false);
  }
});

test('no fallback after a phone action already ran in this turn', async () => {
  const s = service(
    [200, use('a', 'phone_timer', '{"seconds":5}')],
    [500, ''],
    [500, ''],
    [500, ''],
    [200, say('Done.')],
  );
  const acts: unknown[] = [];
  await assert.rejects(
    () => run(s, [P('First'), P('Second')], async (...a: unknown[]) => (acts.push(a), { ok: true, say: 'set' })),
    (e: unknown) => e instanceof AiError && e.kind === 'server',
  );
  assert.equal(acts.length, 1, 'the action ran once and was not sent to another service');
  assert.equal(s.asked.length, 4, 'only the first profile was retried, the second was never asked');
});

test('every profile is tried at most once', async () => {
  const s = service([503, ''], [429, '']);
  await assert.rejects(() => run(s, [P('A'), P('B')]), (e: unknown) => e instanceof AiError);
  assert.equal(s.asked.length, 2);
});

test('the answer reports which profile answered, and uses the chosen limits', async () => {
  const s = service([200, say('Hello.')]);
  let text = '';
  const who: string[] = [];
  for await (const item of thinkWithFallback([P('Main')], [{ role: 'user', content: 'hi' }], [], async () => null, new AbortController().signal, s.fetch, { maxTokens: 800, temperature: 0.2, onProfile: (n) => who.push(n) })) if (typeof item === 'string') text += item;
  assert.equal(text, 'Hello.');
  assert.deepEqual(who, ['Main']);
  assert.equal(s.asked[0].body.max_tokens, 800);
  assert.equal(s.asked[0].body.temperature, 0.2);
});
