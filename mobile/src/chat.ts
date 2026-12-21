/** Pure helpers for regenerating a reply and editing the last message. */
import { textOf, type Message } from './brain.ts';

/** Text of the last user message, and the history before it. */
export function cutLastTurn(messages: Message[]): { text: string; before: Message[] } | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'user') return { text: textOf(messages[i].content), before: messages.slice(0, i) };
  }
  return null;
}

/** The last user message of a saved conversation, for the edit box. */
export function lastUserText(messages: { role: string; content: string }[]): string {
  for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === 'user') return messages[i].content;
  return '';
}

/** Keep the lines up to and including the last user line. Used when a turn is repeated or edited. */
export function linesThroughLastUser<T extends { role: string }>(lines: T[]): T[] {
  for (let i = lines.length - 1; i >= 0; i--) if (lines[i].role === 'user') return lines.slice(0, i + 1);
  return [];
}
