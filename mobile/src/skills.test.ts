import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_SKILLS, SKILL_INSTRUCTIONS_CHARS, SKILL_NAME_CHARS, activeSkills, addSkill, normalizeSkills } from './skills.ts';

test('saved skills are cleaned, redacted and capped', () => {
  const many = Array.from({ length: MAX_SKILLS + 3 }, (_, i) => ({ id: `s${i}`, name: `Skill ${i}`, description: 'd', instructions: 'do it', enabled: true }));
  assert.equal(normalizeSkills(many).length, MAX_SKILLS);
  const [s] = normalizeSkills([{ id: 'x', name: '  Plan a trip  ', description: 'Trips', instructions: '  Step one. My key is nvapi-AAAAAAAAAAAAAAAAAAAAAAAAAAAA  ', enabled: true }]);
  assert.equal(s.name, 'Plan a trip');
  assert.ok(!s.instructions.includes('nvapi-AAAA'));
  assert.ok(s.instructions.includes('[hidden]'));
  const long = normalizeSkills([{ name: 'n'.repeat(80), instructions: 'x'.repeat(SKILL_INSTRUCTIONS_CHARS + 50) }])[0];
  assert.equal(long.name.length, SKILL_NAME_CHARS);
  assert.equal(long.instructions.length, SKILL_INSTRUCTIONS_CHARS);
  assert.equal(normalizeSkills([{ instructions: '   ' }, null, 'bad']).length, 0);
  assert.equal(normalizeSkills('nope').length, 0);
  const off = normalizeSkills([{ name: 'A', instructions: 'step', enabled: false }])[0];
  assert.equal(off.enabled, false);
});

test('addSkill redacts and refuses more than the limit', () => {
  const list = addSkill([], { name: 'Mail', description: 'Answer mail', instructions: 'My password is hunter2, keep it short.' });
  assert.equal(list.length, 1);
  assert.ok(!list[0].instructions.includes('hunter2'));
  assert.equal(list[0].enabled, true);
  let full = list;
  for (let i = 0; i < MAX_SKILLS + 2; i++) full = addSkill(full, { name: `S${i}`, description: '', instructions: 'step' });
  assert.equal(full.length, MAX_SKILLS);
});

test('only enabled skills with steps are active', () => {
  const list = normalizeSkills([
    { id: 'a', name: 'A', instructions: 'do a', enabled: true },
    { id: 'b', name: 'B', instructions: 'do b', enabled: false },
    { id: 'c', name: 'C', instructions: '  ', enabled: true },
  ]);
  assert.deepEqual(activeSkills(list).map((k) => k.id), ['a']);
});
