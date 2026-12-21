/** Translation mode: turn typed or pasted text into a clear request for the model. No phone actions. */
import { redact } from './brain.ts';

export type Target = 'ar' | 'en';
export type Translation = { ok: true; prompt: string; target: Target } | { ok: false; message: string };

export const MAX_TRANSLATE_CHARS = 4000;

const ARABIC = /[\u0600-\u06ff]/;

/** Arabic text goes to English; anything else goes to Arabic. */
export function translationTarget(text: string): Target {
  return ARABIC.test(text) ? 'en' : 'ar';
}

const PREFIX = /^(?:ترجم(?:\s+لي)?|translate)(?:\s+(?:إلى|الى|to|into)\s+(العربية|الانجليزية|الإنجليزية|arabic|english))?\s*[:،,-]?\s*/iu;

/**
 * Read "ترجم …" or "translate …", or any plain text, and build the request.
 * An explicit target ("إلى الإنجليزية" / "into English") wins; otherwise Arabic goes to English and the rest to Arabic.
 */
export function translationRequest(input: string, target?: Target): Translation {
  let text = input.trim();
  let wanted: Target | undefined = target;
  const m = text.match(PREFIX);
  if (m) {
    const named = (m[1] ?? '').toLowerCase();
    if (named) wanted = /^(العربية|arabic)$/.test(named) ? 'ar' : 'en';
    text = text.slice(m[0].length).trim();
  }
  const clean = redact(text).trim();
  if (!clean) return { ok: false, message: 'Type or paste the text to translate, or copy it first and tap Translate again.' };
  if (clean.length > MAX_TRANSLATE_CHARS) {
    return { ok: false, message: `That text is too long to translate. Keep it under ${MAX_TRANSLATE_CHARS.toLocaleString('en-US')} characters.` };
  }
  const to: Target = wanted ?? translationTarget(clean);
  const language = to === 'ar' ? 'Arabic' : 'English';
  const prompt =
    `Translate the text between <text> and </text> into ${language}. Reply with the translation only. ` +
    `Do not use any tools or phone actions.\n<text>\n${clean}\n</text>`;
  return { ok: true, prompt, target: to };
}
