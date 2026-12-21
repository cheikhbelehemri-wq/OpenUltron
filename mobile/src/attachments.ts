/** Chat attachments: limits, checks and turning picked files into safe message content. Pure, so tests can check it. */
import { redact, type Content, type ContentPart } from './brain.ts';

export type Attachment = {
  id: string;
  name: string;
  kind: 'image' | 'text';
  /** Size in bytes: the shrunk JPEG for images, the file size for text files. */
  bytes: number;
  /** Text files only: redacted content, capped. */
  text?: string;
  chars?: number;
  truncated?: boolean;
  /** Images only: the shrunk JPEG as base64. */
  base64?: string;
  mime?: string;
  width?: number;
  height?: number;
};

/** What the native picker gives back. Nothing is stored on disk; only the message keeps the text. */
export type Picked = {
  name: string;
  mime?: string;
  size?: number;
  base64?: string;
  text?: string;
  truncated?: boolean;
  width?: number;
  height?: number;
  binary?: boolean;
};

export const MAX_ATTACHMENTS = 3;
export const MAX_IMAGE_BYTES = 1_500_000;
export const MAX_TEXT_CHARS = 20_000;
export const MAX_TEXT_BYTES = 100_000;

export const ATTACH_MESSAGES = {
  limit: `You can add up to ${MAX_ATTACHMENTS} attachments to one message.`,
  imageBig: 'That image is still too big after shrinking. Try a smaller one.',
  pdf: 'PDF files are not supported yet. Send a text file, a picture, or copy the text into the message.',
  unsupported: 'This file type is not supported yet. Use an image, or a text file like TXT, MD, CSV, JSON or code.',
  binary: 'That file looks binary, so it is not supported. Use an image, or a text file.',
  empty: 'That file is empty.',
  unreadable: 'I could not read that file. Try another one.',
};

const TEXT_EXT = new Set([
  'txt', 'md', 'markdown', 'csv', 'json', 'log', 'xml', 'yaml', 'yml', 'html', 'htm', 'css', 'js', 'mjs', 'ts', 'tsx', 'jsx',
  'py', 'java', 'kt', 'kts', 'c', 'h', 'cpp', 'hpp', 'cs', 'go', 'rs', 'rb', 'php', 'sh', 'sql', 'ini', 'conf', 'toml',
  'gradle', 'properties', 'tex', 'srt', 'vtt',
]);
const TEXT_MIME = /^(text\/|application\/(json|xml|javascript|typescript|x-sh|x-yaml|yaml|x-httpd-php))/i;
const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'heic', 'heif']);

export type Kind = 'image' | 'text' | 'pdf' | 'other';

export function kindOf(name: string, mime = ''): Kind {
  const m = mime.toLowerCase();
  const ext = name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';
  if (m === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (m.startsWith('image/') || IMAGE_EXT.has(ext)) return 'image';
  if (TEXT_MIME.test(m) || TEXT_EXT.has(ext)) return 'text';
  return 'other';
}

export type Added = { ok: true; attachment: Attachment } | { ok: false; message: string };

/** Check one picked file against the limits and clean it. Text is redacted here, before it is sent or saved. */
export function addAttachment(existing: Attachment[], picked: Picked, now = Date.now()): Added {
  if (existing.length >= MAX_ATTACHMENTS) return { ok: false, message: ATTACH_MESSAGES.limit };
  const name = redact(String(picked.name || 'file')).trim().slice(0, 80) || 'file';
  const mime = typeof picked.mime === 'string' ? picked.mime : '';
  const kind = kindOf(name, mime);
  const bytes = typeof picked.size === 'number' && Number.isFinite(picked.size) && picked.size >= 0 ? Math.round(picked.size) : 0;
  const id = `att-${now}-${existing.length}`;
  if (kind === 'pdf') return { ok: false, message: ATTACH_MESSAGES.pdf };
  if (picked.binary) return { ok: false, message: ATTACH_MESSAGES.binary };
  if (kind === 'other') return { ok: false, message: ATTACH_MESSAGES.unsupported };
  if (kind === 'image') {
    if (!picked.base64) return { ok: false, message: ATTACH_MESSAGES.unreadable };
    if (bytes > MAX_IMAGE_BYTES || Math.floor((picked.base64.length * 3) / 4) > MAX_IMAGE_BYTES) return { ok: false, message: ATTACH_MESSAGES.imageBig };
    return {
      ok: true,
      attachment: {
        id, name, kind: 'image', bytes, base64: picked.base64, mime: mime.startsWith('image/') ? mime : 'image/jpeg',
        ...(picked.width ? { width: picked.width } : {}), ...(picked.height ? { height: picked.height } : {}),
      },
    };
  }
  if (typeof picked.text !== 'string') return { ok: false, message: ATTACH_MESSAGES.unreadable };
  const all = Array.from(picked.text);
  const clean = redact(all.slice(0, MAX_TEXT_CHARS).join(''));
  if (!clean.trim()) return { ok: false, message: ATTACH_MESSAGES.empty };
  const truncated = !!picked.truncated || all.length > MAX_TEXT_CHARS;
  return { ok: true, attachment: { id, name, kind: 'text', bytes, text: clean, chars: clean.length, truncated } };
}

/** True when this service can take images as image input. */
export function supportsImages(ai: { service: string; model: string }): boolean {
  if (ai.service === 'openrouter' || ai.service === 'other') return true;
  return /(^|[/_-])vl([/_-]|$)|vision|llava|pixtral/i.test(ai.model);
}

const kb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** The plain text shown in the chat bubble. */
export function displayText(text: string, attachments: Attachment[]): string {
  const names = attachments.map((a) => `[Attached: ${a.name}]`).join('\n');
  return [text.trim(), names].filter(Boolean).join('\n');
}

export type Built = { display: string; plain: string; content: Content; note: string };

/**
 * Build the message. Text files go inside the text as a code block with the file name, after redaction.
 * Images go as image input when the model can see them. Otherwise only clear file details are sent,
 * and *note* tells the owner that the model cannot see the picture.
 */
export function buildUserMessage(text: string, attachments: Attachment[], vision: boolean): Built {
  const parts: ContentPart[] = [];
  let plain = redact(text.trim());
  let unseen = 0;
  for (const a of attachments) {
    const name = redact(a.name).slice(0, 80);
    if (a.kind === 'text') {
      const body = redact(a.text ?? '').slice(0, MAX_TEXT_CHARS);
      plain += `${plain ? '\n\n' : ''}Attached file: ${name}\n\`\`\`\n${body}\n\`\`\`` +
        (a.truncated ? `\n(Only the first ${MAX_TEXT_CHARS.toLocaleString('en-US')} characters are included.)` : '');
    } else if (a.kind === 'image' && a.base64) {
      const mime = a.mime || 'image/jpeg';
      const dims = a.width && a.height ? `${a.width}×${a.height}, ` : '';
      const about = `${mime}, ${dims}${kb(a.bytes)}`;
      if (vision) {
        parts.push({ type: 'image_url', image_url: { url: `data:${mime};base64,${a.base64}` } });
        plain += `${plain ? '\n\n' : ''}Attached image: ${name} (${about}).`;
      } else {
        unseen++;
        plain += `${plain ? '\n\n' : ''}Attached image: ${name} (${about}). You cannot see images with this model: only the file name, type, size and dimensions are known. Do not guess what it shows; say that you cannot see it and ask the user to describe it.`;
      }
    }
  }
  const note = unseen > 0
    ? 'The current model can’t see images, so only the file details were sent. Switch to a model that can see images, or describe the picture in your message.'
    : '';
  const content: Content = parts.length ? [{ type: 'text', text: plain }, ...parts] : plain;
  return { display: displayText(text, attachments), plain, content, note };
}
