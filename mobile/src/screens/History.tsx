import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Conversation } from '../conversations';
import { C } from '../theme';
import { Button, Sheet } from '../ui';

type Props = {
  open: boolean;
  conversations: Conversation[];
  onClose: () => void;
  onOpen: (conversation: Conversation) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onDeleteAll: () => void;
};

export function HistorySheet({ open, conversations, onClose, onOpen, onRename, onDelete, onDeleteAll }: Props) {
  const [query, setQuery] = useState('');
  const [titles, setTitles] = useState<Record<string, string>>({});
  const needle = query.trim().toLowerCase();
  const shown = conversations.filter((c) => c.title.toLowerCase().includes(needle) || c.messages.some((m) => m.content.toLowerCase().includes(needle)));
  const deleteAll = () => Alert.alert('Delete all conversations?', 'This cannot be undone.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete all', style: 'destructive', onPress: onDeleteAll },
  ]);
  const deleteOne = (id: string, title: string) => Alert.alert('Delete conversation?', title, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => onDelete(id) },
  ]);
  return (
    <Sheet title="History" open={open} onClose={onClose}>
      <View style={s.body}>
        <TextInput value={query} onChangeText={setQuery} style={s.input} placeholder="Search conversations" placeholderTextColor={C.muted} accessibilityLabel="Search conversations" />
        {conversations.length > 0 && <Button title="Delete all conversations" quiet onPress={deleteAll} />}
        <ScrollView contentContainerStyle={s.list} keyboardShouldPersistTaps="handled">
          {shown.map((conversation) => (
            <View key={conversation.id} style={s.card}>
              <TextInput
                style={s.input}
                value={titles[conversation.id] ?? conversation.title}
                onChangeText={(title) => setTitles((all) => ({ ...all, [conversation.id]: title }))}
                onSubmitEditing={() => onRename(conversation.id, titles[conversation.id] ?? conversation.title)}
                accessibilityLabel="Conversation title"
                maxLength={80}
              />
              <Text style={s.preview} numberOfLines={2}>{conversation.messages.at(-1)?.content ?? 'No messages'}</Text>
              <Text style={s.date}>{new Date(conversation.updatedAt).toLocaleString()}</Text>
              <View style={s.actions}>
                <Button title="Open" onPress={() => onOpen(conversation)} />
                <Button title="Rename" quiet onPress={() => onRename(conversation.id, titles[conversation.id] ?? conversation.title)} />
                <Button title="Delete" quiet onPress={() => deleteOne(conversation.id, conversation.title)} />
              </View>
            </View>
          ))}
          {shown.length === 0 && <Text style={s.empty}>{conversations.length ? 'No conversations found.' : 'No saved conversations yet.'}</Text>}
        </ScrollView>
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  body: { flex: 1, paddingHorizontal: 20, gap: 12 },
  list: { gap: 12, paddingVertical: 12 },
  card: { padding: 14, gap: 8, borderRadius: 14, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel },
  input: { minHeight: 46, borderRadius: 10, borderWidth: 1, borderColor: C.line, color: C.text, paddingHorizontal: 12, fontSize: 16 },
  preview: { color: C.muted, fontSize: 14, lineHeight: 20 },
  date: { color: C.muted, fontSize: 12 },
  actions: { flexDirection: 'row', gap: 6 },
  empty: { color: C.muted, fontSize: 15, paddingVertical: 24, textAlign: 'center' },
});
