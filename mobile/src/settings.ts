/** Saved settings, and the pure rules that turn any saved file into a safe, complete one. */
import { redact } from './brain.ts';
import type { Access } from './phone/commands.ts';
import { normalizeSkills, type Skill } from './skills.ts';
import { DEFAULT_PITCH, DEFAULT_SPEED, clampPitch, clampSpeed, cleanVoiceId } from './speech.ts';
import { normalizeTasks, type Task } from './tasks.ts';
import type { Language, ReplyStyle } from './text.ts';

export type MemoryNote = { id: string; text: string; enabled: boolean };

export type Settings = {
  /** Say the answers aloud. */
  speak: boolean;
  language: Language;
  style: ReplyStyle;
  callMe: string;
  saveHistory: boolean;
  historyWindow: number;
  /** Listen again after each spoken reply. */
  handsFree: boolean;
  /** Phone voice identifier; empty means the phone's default voice. */
  voice: string;
  /** Speaking speed, 0.5 to 2. */
  voiceSpeed: number;
  /** Voice pitch, 0.5 to 2. */
  voicePitch: number;
  /** What on this phone Ultron may use. The system asks for its own permission too, on first use. */
  access: Access;
  /** Apps that Ultron may work in without asking each time, by their ids. */
  apps: string[];
  /** Show markdown, lists and code blocks in the chat. */
  markdown: boolean;
  /** Extra instructions from the owner, placed before the safety rules. */
  customInstructions: string;
  /** The name Ultron goes by. */
  assistantName: string;
  /** Things the owner asked Ultron to remember. Sent with every request. */
  notes: MemoryNote[];
  /** The owner's own skills: recipes with steps. Enabled ones are sent with every request. */
  skills: Skill[];
  /** Scheduled tasks that run when the app opens. */
  tasks: Task[];
  /** True after the first-run wizard was finished or skipped. */
  onboarded: boolean;
  /** Most tokens in one reply. */
  maxReplyTokens: number;
  /** 0 is precise, 2 is creative. */
  temperature: number;
  /** Hide model names behind "Ultron" in what is shown and said. Off by default. */
  maskModelName: boolean;
  /** Try the next enabled profile when one service fails. */
  fallback: boolean;
};

export const REPLY_TOKENS = [400, 800, 1200, 2000];
export const MAX_NOTES = 20;
export const NOTE_CHARS = 200;
export const MAX_INSTRUCTIONS = 2000;

export const DEFAULTS: Settings = {
  speak: true,
  language: 'en',
  style: 'short',
  callMe: 'sir',
  saveHistory: true,
  historyWindow: 12,
  handsFree: true,
  voice: '',
  voiceSpeed: DEFAULT_SPEED,
  voicePitch: DEFAULT_PITCH,
  access: { apps: true, alarms: true, contacts: true, calendar: true, messages: true, location: true, clipboard: true, care: true, screen: true },
  apps: [],
  markdown: true,
  customInstructions: '',
  assistantName: 'Ultron',
  notes: [],
  skills: [],
  tasks: [],
  onboarded: false,
  maxReplyTokens: 1200,
  temperature: 0.7,
  maskModelName: false,
  fallback: false,
};

const LANGS: Language[] = ['en', 'hi', 'ar', 'auto'];
const STYLES: ReplyStyle[] = ['short', 'detailed'];

function notesFrom(value: unknown): MemoryNote[] {
  if (!Array.isArray(value)) return [];
  const out: MemoryNote[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const n = item as { id?: unknown; text?: unknown; enabled?: unknown };
    if (typeof n.text !== 'string' || !n.text.trim()) continue;
    const text = redact(n.text).trim().slice(0, NOTE_CHARS);
    const id = typeof n.id === 'string' && n.id ? n.id : `note-${out.length}-${Date.now()}`;
    out.push({ id, text, enabled: n.enabled !== false });
    if (out.length >= MAX_NOTES) break;
  }
  return out;
}

/** Turn whatever was saved into complete settings. Never throws; missing or wrong values fall back to defaults. */
export function mergeSettings(saved: unknown): Settings {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return { ...DEFAULTS, access: { ...DEFAULTS.access }, notes: [], skills: [], tasks: [], apps: [] };
  const s = saved as Record<string, unknown>;
  const bool = (key: keyof Settings, fallback: boolean) => (typeof s[key] === 'boolean' ? (s[key] as boolean) : fallback);
  const text = (key: keyof Settings, fallback: string) => (typeof s[key] === 'string' ? (s[key] as string) : fallback);
  const accessSaved = s.access && typeof s.access === 'object' ? (s.access as Partial<Access>) : undefined;
  // Before *apps* was there, working in other apps needed another app, and was off for nearly everyone.
  const access = { ...DEFAULTS.access, ...accessSaved, ...(saved && !s.apps ? { screen: true } : {}) };
  const historyWindow = [6, 12, 24, 40].includes(s.historyWindow as number) ? (s.historyWindow as number) : DEFAULTS.historyWindow;
  const language = LANGS.includes(s.language as Language) ? (s.language as Language) : DEFAULTS.language;
  const style = STYLES.includes(s.style as ReplyStyle) ? (s.style as ReplyStyle) : DEFAULTS.style;
  const maxReplyTokens = REPLY_TOKENS.includes(s.maxReplyTokens as number) ? (s.maxReplyTokens as number) : DEFAULTS.maxReplyTokens;
  const temperature = typeof s.temperature === 'number' && Number.isFinite(s.temperature) ? Math.min(2, Math.max(0, s.temperature)) : DEFAULTS.temperature;
  const assistantName = text('assistantName', DEFAULTS.assistantName).trim().slice(0, 30) || DEFAULTS.assistantName;
  return {
    ...DEFAULTS,
    speak: bool('speak', DEFAULTS.speak),
    language,
    style,
    callMe: text('callMe', DEFAULTS.callMe),
    saveHistory: bool('saveHistory', DEFAULTS.saveHistory),
    historyWindow,
    handsFree: bool('handsFree', DEFAULTS.handsFree),
    voice: cleanVoiceId(s.voice),
    voiceSpeed: clampSpeed(s.voiceSpeed),
    voicePitch: clampPitch(s.voicePitch),
    access,
    apps: Array.isArray(s.apps) ? (s.apps as unknown[]).filter((x): x is string => typeof x === 'string') : [],
    markdown: bool('markdown', DEFAULTS.markdown),
    customInstructions: redact(text('customInstructions', '')).slice(0, MAX_INSTRUCTIONS),
    assistantName,
    notes: notesFrom(s.notes),
    skills: normalizeSkills(s.skills),
    tasks: normalizeTasks(s.tasks),
    onboarded: bool('onboarded', DEFAULTS.onboarded),
    maxReplyTokens,
    temperature,
    maskModelName: bool('maskModelName', DEFAULTS.maskModelName),
    fallback: bool('fallback', DEFAULTS.fallback),
  };
}
