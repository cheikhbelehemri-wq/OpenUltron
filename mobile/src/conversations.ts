import { redact } from './brain.ts';

export type SavedMessage = { role: 'user' | 'assistant'; content: string };
export type Conversation = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: SavedMessage[];
};
export type ConversationAdapter = {
  read: () => Promise<string | null>;
  write: (contents: string) => Promise<void>;
  delete: () => Promise<void>;
};

function isConversation(value: unknown): value is Conversation {
  if (!value || typeof value !== 'object') return false;
  const c = value as Partial<Conversation>;
  return typeof c.id === 'string' && typeof c.title === 'string' && typeof c.createdAt === 'string' &&
    typeof c.updatedAt === 'string' && Array.isArray(c.messages) &&
    c.messages.every((m) => !!m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string');
}

/** JSON-backed conversation store. Invalid or absent files behave like an empty history. */
export function createConversationStore(adapter: ConversationAdapter) {
  let pending = Promise.resolve();
  const run = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = pending.then(operation, operation);
    pending = result.then(() => undefined, () => undefined);
    return result;
  };
  const read = async (): Promise<Conversation[]> => {
    try {
      const raw = await adapter.read();
      if (!raw) return [];
      const value: unknown = JSON.parse(raw);
      if (!Array.isArray(value)) return [];
      return value.filter(isConversation).map((c) => ({
        ...c,
        title: redact(c.title),
        messages: c.messages.map(({ role, content }) => ({ role, content: redact(content) })),
      }));
    } catch {
      return [];
    }
  };
  const write = async (conversations: Conversation[]) => {
    await adapter.write(JSON.stringify(conversations));
  };
  return {
    load: () => run(read),
    upsert: (conversation: Conversation) => run(async () => {
      const conversations = await read();
      const safe = {
        ...conversation,
        title: redact(conversation.title),
        messages: conversation.messages.map(({ role, content }) => ({ role, content: redact(content) })),
      };
      const index = conversations.findIndex((c) => c.id === safe.id);
      if (index < 0) conversations.unshift(safe);
      else conversations[index] = safe;
      await write(conversations);
      return conversations;
    }),
    rename: (id: string, title: string) => run(async () => {
      const conversations = await read();
      const found = conversations.find((c) => c.id === id);
      if (found) {
        found.title = redact(title.trim()).slice(0, 80) || found.title;
        found.updatedAt = new Date().toISOString();
        await write(conversations);
      }
      return conversations;
    }),
    remove: (id: string) => run(async () => {
      const conversations = (await read()).filter((c) => c.id !== id);
      await write(conversations);
      return conversations;
    }),
    clear: () => run(async () => {
      await adapter.delete();
      return [];
    }),
  };
}
