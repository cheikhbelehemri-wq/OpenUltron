import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NO_AI, SERVICES } from './brain.ts';
import { activeProfile, addProfile, fallbackChain, normalizeProfiles, removeProfile, upsertProfile } from './profiles.ts';

const ready = (id: string, name: string, model = 'm') => ({ ...NO_AI, id, name, model, key: 'k', enabled: true });

test('the old single AI file becomes one profile with its key kept', () => {
  const state = normalizeProfiles(null, { service: 'openrouter', url: SERVICES.openrouter.url, model: 'free-model', key: 'sk-secret' });
  assert.equal(state.profiles.length, 1);
  assert.equal(state.activeId, state.profiles[0].id);
  assert.equal(state.profiles[0].key, 'sk-secret');
  assert.equal(state.profiles[0].model, 'free-model');
  assert.equal(state.profiles[0].enabled, true);
});

test('missing or broken data gives a usable default profile', () => {
  const state = normalizeProfiles('bad', null);
  assert.equal(state.profiles.length, 1);
  assert.equal(activeProfile(state).service, 'nvidia');
  assert.equal(state.activeId, state.profiles[0].id);
});

test('saved profiles are cleaned, and a missing active id falls back to the first', () => {
  const state = normalizeProfiles({ activeId: 'gone', profiles: [{ id: 'a', name: 'A' }, { id: 'a', name: 'dup' }, null] }, null);
  assert.equal(state.profiles.length, 1);
  assert.equal(state.activeId, 'a');
});

test('fallback list starts with the active profile, then enabled ready profiles', () => {
  const state = { activeId: 'a', profiles: [ready('a', 'A'), { ...ready('b', 'B'), enabled: false }, { ...ready('c', 'C'), key: '' , service: 'nvidia' as const }, ready('d', 'D')] };
  const chain = fallbackChain(state).map((p) => p.id);
  assert.equal(chain[0], 'a');
  assert.ok(!chain.includes('b'), 'disabled profile is not used');
  assert.ok(chain.includes('d'));
});

test('adding, updating and removing profiles', () => {
  let state = { activeId: 'default', profiles: [{ ...ready('default', 'My model') }] };
  state = addProfile(state);
  assert.equal(state.profiles.length, 2);
  state = upsertProfile(state, { ...state.profiles[1], name: 'Renamed' });
  assert.equal(state.profiles[1].name, 'Renamed');
  state = removeProfile(state, 'default');
  assert.equal(state.profiles.length, 1);
  assert.equal(state.activeId, state.profiles[0].id);
  assert.equal(removeProfile(state, state.profiles[0].id).profiles.length, 1, 'the last profile is never removed');
});
