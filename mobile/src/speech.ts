/** Saved voice choices: which phone voice, how fast, how high. Pure, so tests can check them. */
export type VoicePrefs = { voice?: string; speed?: number; pitch?: number };

export const DEFAULT_SPEED = 1;
export const DEFAULT_PITCH = 0.8;
export const SPEEDS: [number, string][] = [[0.8, 'Slow'], [1, 'Normal'], [1.2, 'Fast'], [1.5, 'Very fast']];
export const PITCHES: [number, string][] = [[0.6, 'Low'], [0.8, 'Default'], [1, 'High'], [1.2, 'Higher']];

const clamp = (value: unknown, fallback: number, low: number, high: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(high, Math.max(low, Math.round(value * 10) / 10)) : fallback;

export const clampSpeed = (value: unknown): number => clamp(value, DEFAULT_SPEED, 0.5, 2);
export const clampPitch = (value: unknown): number => clamp(value, DEFAULT_PITCH, 0.5, 2);

export function cleanVoiceId(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 200) : '';
}

/** Options for expo-speech. The phone's default voice is used when *voice* is empty. */
export function speechOptions(prefs: VoicePrefs = {}): { voice?: string; rate: number; pitch: number } {
  const voice = cleanVoiceId(prefs.voice);
  return { ...(voice ? { voice } : {}), rate: clampSpeed(prefs.speed), pitch: clampPitch(prefs.pitch) };
}

/** True when the owner changed something from the phone's default. */
export function tuned(prefs: VoicePrefs): boolean {
  const options = speechOptions(prefs);
  return !!options.voice || options.rate !== DEFAULT_SPEED || options.pitch !== DEFAULT_PITCH;
}
