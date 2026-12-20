import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { normalizeProfiles, type ProfilesState } from './profiles';
import { DEFAULTS, mergeSettings, type Settings } from './settings';
import { normalizeUsage, type UsageStore } from './usage';

export { DEFAULTS, mergeSettings };
export type { Settings };

// The browser preview (development only) has no secure store.
const web = Platform.OS === 'web';

async function readRaw(key: string): Promise<string | null> {
  try {
    return web ? localStorage.getItem(key) : await SecureStore.getItemAsync(key);
  } catch {
    return null; // unreadable (e.g. restored to a new phone): start fresh
  }
}

async function read<T>(key: string): Promise<T | null> {
  try {
    const raw = await readRaw(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

async function write(key: string, value: unknown): Promise<void> {
  const raw = JSON.stringify(value);
  if (web) localStorage.setItem(key, raw);
  else await SecureStore.setItemAsync(key, raw, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
}

/** The active AI profile, kept in the Keychain / Keystore. */
export const loadAi = async (): Promise<ProfilesState> => {
  const saved = await read<unknown>('ultron.profiles');
  const legacy = await read<unknown>('ultron.ai');
  return normalizeProfiles(saved, legacy);
};
export const saveAi = (state: ProfilesState) => write('ultron.profiles', state);

export const loadSettings = async (): Promise<Settings> => mergeSettings(await read<unknown>('ultron.settings'));
export const saveSettings = (s: Settings) => write('ultron.settings', s);

export const loadUsage = async (): Promise<UsageStore> => normalizeUsage(await read<unknown>('ultron.usage'));
export const saveUsage = (u: UsageStore) => write('ultron.usage', u);
