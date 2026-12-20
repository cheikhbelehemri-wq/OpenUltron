import { File, Paths } from 'expo-file-system';
import { createConversationStore } from './conversations';

const file = new File(Paths.document, 'ultron-conversations.json');

export const conversationStore = createConversationStore({
  read: async () => file.exists ? file.text() : null,
  write: async (contents) => {
    if (!file.exists) file.create({ intermediates: true });
    await file.write(contents);
  },
  delete: async () => {
    if (file.exists) file.delete();
  },
});
