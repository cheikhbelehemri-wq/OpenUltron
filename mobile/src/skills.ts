/** Custom skills: the owner's own recipes. A name, a short note, and steps to follow. */
import { redact } from './brain.ts';

export type Skill = { id: string; name: string; description: string; instructions: string; enabled: boolean };

export const MAX_SKILLS = 10;
export const SKILL_NAME_CHARS = 40;
export const SKILL_DESC_CHARS = 160;
export const SKILL_INSTRUCTIONS_CHARS = 1000;

/** Turn whatever was saved into safe skills: redacted, capped, and with no empty ones. */
export function normalizeSkills(value: unknown): Skill[] {
  if (!Array.isArray(value)) return [];
  const out: Skill[] = [];
  value.forEach((item, i) => {
    if (out.length >= MAX_SKILLS || !item || typeof item !== 'object') return;
    const k = item as { id?: unknown; name?: unknown; description?: unknown; instructions?: unknown; enabled?: unknown };
    const instructions = typeof k.instructions === 'string' ? redact(k.instructions).trim().slice(0, SKILL_INSTRUCTIONS_CHARS) : '';
    if (!instructions) return;
    const name = (typeof k.name === 'string' ? redact(k.name).trim() : '').slice(0, SKILL_NAME_CHARS) || `Skill ${out.length + 1}`;
    const description = typeof k.description === 'string' ? redact(k.description).trim().slice(0, SKILL_DESC_CHARS) : '';
    const id = typeof k.id === 'string' && k.id ? k.id : `skill-${i}-${Date.now()}`;
    out.push({ id, name, description, instructions, enabled: k.enabled !== false });
  });
  return out;
}

/** Add one skill, cleaned the same way as saved ones. */
export function addSkill(skills: Skill[], draft: { name: string; description: string; instructions: string }): Skill[] {
  if (skills.length >= MAX_SKILLS) return skills;
  return normalizeSkills([...skills, { id: `skill-${Date.now()}`, ...draft, enabled: true }]);
}

/** The skills that go into the system prompt. */
export function activeSkills(skills: Skill[]): Skill[] {
  return skills.filter((k) => k.enabled && k.instructions.trim());
}
