/** Saved AI profiles, their migration from the old single-model file, and the fallback order. */
import { NO_AI, SERVICES, problem, type Ai, type Service } from './brain.ts';

export type AiProfile = Ai & { id: string; name: string; enabled: boolean };
export type ProfilesState = { activeId: string; profiles: AiProfile[] };

const SERVICES_OK: Service[] = ['nvidia', 'openrouter', 'other'];

function cleanAi(value: unknown): Ai {
  const v = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const service = SERVICES_OK.includes(v.service as Service) ? (v.service as Service) : 'nvidia';
  const preset = SERVICES[service];
  return {
    service,
    url: typeof v.url === 'string' ? v.url : preset.url,
    model: typeof v.model === 'string' ? v.model : preset.model,
    key: typeof v.key === 'string' ? v.key : '',
  };
}

/** Build a complete, valid profiles state from anything saved, including the old single `ultron.ai` file. */
export function normalizeProfiles(saved: unknown, legacy: unknown): ProfilesState {
  if (saved && typeof saved === 'object' && Array.isArray((saved as { profiles?: unknown }).profiles)) {
    const s = saved as { activeId?: unknown; profiles: unknown[] };
    const profiles: AiProfile[] = [];
    for (const item of s.profiles) {
      if (!item || typeof item !== 'object') continue;
      const p = item as Record<string, unknown>;
      const id = typeof p.id === 'string' && p.id ? p.id : `p${profiles.length + 1}`;
      if (profiles.some((x) => x.id === id)) continue;
      profiles.push({ ...cleanAi(p), id, name: typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 60) : 'Model', enabled: p.enabled !== false });
      if (profiles.length >= 20) break;
    }
    if (profiles.length) {
      const activeId = profiles.some((p) => p.id === s.activeId) ? (s.activeId as string) : profiles[0].id;
      return { activeId, profiles };
    }
  }
  const legacyAi = legacy && typeof legacy === 'object' ? cleanAi(legacy) : { ...NO_AI };
  return { activeId: 'default', profiles: [{ ...legacyAi, id: 'default', name: 'My model', enabled: true }] };
}

export function activeProfile(state: ProfilesState): AiProfile {
  return state.profiles.find((p) => p.id === state.activeId) ?? state.profiles[0];
}

/** The active profile first, then the other enabled profiles that can actually be used. */
export function fallbackChain(state: ProfilesState): AiProfile[] {
  const active = activeProfile(state);
  const ready = active && problem(active) === '' ? [active] : [];
  for (const p of state.profiles) {
    if (p.id === active?.id || !p.enabled) continue;
    if (problem(p) === '') ready.push(p);
  }
  return ready;
}

export function upsertProfile(state: ProfilesState, profile: AiProfile): ProfilesState {
  const exists = state.profiles.some((p) => p.id === profile.id);
  return {
    ...state,
    activeId: state.activeId,
    profiles: exists ? state.profiles.map((p) => (p.id === profile.id ? profile : p)) : [...state.profiles, profile],
  };
}

export function removeProfile(state: ProfilesState, id: string): ProfilesState {
  if (state.profiles.length <= 1) return state;
  const profiles = state.profiles.filter((p) => p.id !== id);
  return { activeId: state.activeId === id ? profiles[0].id : state.activeId, profiles };
}

export function addProfile(state: ProfilesState): ProfilesState {
  if (state.profiles.length >= 20) return state;
  let n = state.profiles.length + 1;
  while (state.profiles.some((p) => p.id === `p${n}`)) n++;
  const fresh: AiProfile = { ...NO_AI, id: `p${n}`, name: `Model ${n}`, enabled: true };
  return { activeId: state.activeId, profiles: [...state.profiles, fresh] };
}
