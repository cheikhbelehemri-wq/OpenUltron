/** Local usage totals per profile. No network; only counts what the app sent and received. */

export type UsageEntry = { day: string; month: string; today: number; monthTotal: number };
export type UsageStore = Record<string, UsageEntry>;

export function usageDays(now: Date): { day: string; month: string } {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return { day: `${y}-${m}-${d}`, month: `${y}-${m}` };
}

/** Rough count when the service sends no usage: about four characters per token. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function addUsage(store: UsageStore, profileId: string, tokens: number, now: Date): UsageStore {
  const { day, month } = usageDays(now);
  const old = store[profileId];
  const today = old && old.day === day ? old.today : 0;
  const monthTotal = old && old.month === month ? old.monthTotal : 0;
  const amount = Math.max(0, Math.round(tokens));
  return { ...store, [profileId]: { day, month, today: today + amount, monthTotal: monthTotal + amount } };
}

export function usageFor(store: UsageStore, profileId: string, now: Date): { today: number; month: number } {
  const { day, month } = usageDays(now);
  const e = store[profileId];
  return { today: e && e.day === day ? e.today : 0, month: e && e.month === month ? e.monthTotal : 0 };
}

export function resetUsage(store: UsageStore, profileId?: string): UsageStore {
  if (!profileId) return {};
  const next = { ...store };
  delete next[profileId];
  return next;
}

export function normalizeUsage(value: unknown): UsageStore {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: UsageStore = {};
  for (const [id, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Partial<UsageEntry>;
    if (typeof e.day !== 'string' || typeof e.month !== 'string') continue;
    out[id] = {
      day: e.day,
      month: e.month,
      today: typeof e.today === 'number' && e.today >= 0 ? e.today : 0,
      monthTotal: typeof e.monthTotal === 'number' && e.monthTotal >= 0 ? e.monthTotal : 0,
    };
  }
  return out;
}
