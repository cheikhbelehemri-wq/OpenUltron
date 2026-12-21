import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { parseMarkdown } from './markdown';
import { C, MONO } from './theme';

/** Renders the safe markdown blocks of an answer. No remote images and no links that open by themselves. */
export function MarkdownView({ text }: { text: string }) {
  const blocks = parseMarkdown(text);
  const arabic = /[\u0600-\u06ff]/u.test(text);
  return (
    <View style={{ gap: 10 }}>
      {blocks.map((b, i) => {
        if (b.type === 'code') return <CodeBlock key={i} code={b.code} lang={b.lang} />;
        if (b.type === 'heading')
          return (
            <Text key={i} style={[s.heading, arabic && s.arabic]} selectable>
              {b.text}
            </Text>
          );
        if (b.type === 'list')
          return (
            <View key={i} style={{ gap: 6 }}>
              {b.items.map((item, j) => (
                <View key={j} style={s.row}>
                  <Text style={s.marker}>{b.ordered ? `${j + 1}.` : '•'}</Text>
                  <Text style={[s.body, s.grow, arabic && s.arabic]} selectable>
                    {item}
                  </Text>
                </View>
              ))}
            </View>
          );
        return (
          <Text key={i} style={[s.body, arabic && s.arabic]} selectable>
            {b.text}
          </Text>
        );
      })}
    </View>
  );
}

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <View style={s.code}>
      <View style={s.codeHead}>
        <Text style={s.lang}>{lang || 'code'}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Copy the code"
          onPress={() => {
            void Clipboard.setStringAsync(code).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          <Text style={s.copy}>{copied ? 'Copied' : 'Copy'}</Text>
        </Pressable>
      </View>
      <Text style={s.codeText} selectable>
        {code}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  body: { color: C.text, fontSize: 17, lineHeight: 25 },
  heading: { color: C.text, fontSize: 19, fontWeight: '700', lineHeight: 26 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  marker: { color: C.muted, fontSize: 17, lineHeight: 25 },
  grow: { flex: 1 },
  arabic: { writingDirection: 'rtl', textAlign: 'right' },
  code: { backgroundColor: C.panel, borderRadius: 12, borderWidth: 1, borderColor: C.line, paddingVertical: 8 },
  codeHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 12, paddingBottom: 6 },
  lang: { color: C.muted, fontSize: 12, fontFamily: MONO },
  copy: { color: C.accent, fontSize: 13, fontWeight: '700' },
  codeText: { color: C.text, fontFamily: MONO, fontSize: 13, lineHeight: 19, paddingHorizontal: 12 },
});
