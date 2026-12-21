import Feather from '@expo/vector-icons/Feather';
import * as Clipboard from 'expo-clipboard';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { AppState, Keyboard, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ATTACH_MESSAGES, MAX_ATTACHMENTS, addAttachment, type Attachment } from '../attachments';
import { SERVICES, problem, type Ai } from '../brain';
import { MarkdownView } from '../Markdown';
import { Orb } from '../Orb';
import type { ProfilesState } from '../profiles';
import { canUseApps, canWake, care, setWake } from '../phone/care';
import type { Settings } from '../storage';
import { C, MONO } from '../theme';
import { Button, IconButton } from '../ui';
import { useUltron } from '../useUltron';
import { Care } from './Care';
import { ReachSheet, useReach } from './Reach';
import { SettingsSheet } from './Settings';
import { translationRequest } from '../translate';
import { HistorySheet } from './History';
import { assistantStep, type AssistantStage } from '../assistant';

/** The pages of Phone care that an answer can open. */
const PAGES = { care: 'clean', built_in: 'built', speed: 'speed' } as const;

type Props = { ai: Ai; profiles: ProfilesState; onProfiles: (p: ProfilesState) => void; settings: Settings; onSettings: (s: Settings) => void };

export function Talk({ ai, profiles, onProfiles, settings, onSettings }: Props) {
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [attachNote, setAttachNote] = useState('');
  const [picking, setPicking] = useState(false);
  const [sheet, setSheet] = useState<keyof typeof PAGES | 'settings' | 'reach' | 'history' | null>(null);
  const u = useUltron(ai, settings, onSettings, setSheet, profiles);
  const reach = useReach();
  const [calls, setCalls] = useState(true); // it hears "Hey Ultron"
  const [typing, setTyping] = useState(false);
  const [assistantMode, setAssistantMode] = useState(false);
  const [assistantError, setAssistantError] = useState('');
  const assistantStage = useRef<AssistantStage>('idle');
  const previousPhase = useRef(u.phase);
  const assistantStarted = useRef(false);
  const log = useRef<ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    let active = true;
    void care?.isAssistantSession().then((isAssistant) => active && setAssistantMode(isAssistant)).catch((e) => {
      if (active) setAssistantError(e instanceof Error ? e.message : 'Could not detect the assistant session.');
    });
    return () => { active = false; };
  }, []);

  const closeAssistant = useCallback(async () => {
    try {
      await care?.finishAssistant();
    } catch (e) {
      setAssistantError(e instanceof Error ? e.message : 'Could not close the assistant session.');
    }
  }, []);

  useEffect(() => {
    if (!assistantMode || assistantStarted.current) return;
    assistantStarted.current = true;
    assistantStage.current = assistantStep(assistantStage.current, 'show');
    u.startAssistant();
  }, [assistantMode, u.startAssistant]);

  useEffect(() => {
    if (!assistantMode) return;
    if (u.phase === 'listening') assistantStage.current = assistantStep(assistantStage.current, 'listen');
    else if (u.phase === 'thinking' || u.phase === 'speaking') assistantStage.current = assistantStep(assistantStage.current, 'work');
    else if (u.phase === 'idle' && previousPhase.current !== 'idle' && assistantStage.current !== 'closed') {
      assistantStage.current = assistantStep(assistantStage.current, 'done');
      const close = setTimeout(() => void closeAssistant(), 700);
      previousPhase.current = u.phase;
      return () => clearTimeout(close);
    }
    previousPhase.current = u.phase;
  }, [assistantMode, closeAssistant, u.phase]);

  useEffect(() => {
    if (!assistantMode) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        assistantStage.current = assistantStep(assistantStage.current, 'dismiss');
        u.stop();
      }
    });
    return () => sub.remove();
  }, [assistantMode, u.stop]);

  const stopAssistant = () => {
    assistantStage.current = assistantStep(assistantStage.current, 'stop');
    u.stop();
    void closeAssistant();
  };

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    if (canWake && !sheet) void care!.wake().then((w) => setCalls(w.on), () => undefined);
  }, [sheet]);

  const asking = u.question !== null;
  useEffect(() => {
    if (asking) Keyboard.dismiss();
  }, [asking]);

  // The screen stays on while Ultron is listening, thinking or talking.
  const busy = u.phase !== 'idle';
  useEffect(() => {
    if (!busy) return;
    activateKeepAwakeAsync('ultron').catch(() => undefined);
    return () => void deactivateKeepAwake('ultron').catch(() => undefined);
  }, [busy]);

  const smart = !problem(ai);
  const hint = {
    idle: canWake && calls && reach === 'on' && settings.access.screen ? 'Tap, or say “Hey Ultron”' : 'Tap to talk',
    listening: u.heard || 'Listening. Tap when you’re done',
    thinking: u.question ? 'Waiting for your answer' : u.working ? `${u.working}…` : 'Thinking…',
    speaking: 'Tap to stop',
  }[u.phase];

  const submit = () => {
    if (!draft.trim() && !attachments.length) return;
    u.send(draft, attachments);
    setDraft('');
    setEditing(null);
    setAttachments([]);
    setAttachNote('');
  };

  const translate = async () => {
    setAttachNote('');
    let source = draft.trim();
    if (!source) source = (await Clipboard.getStringAsync().catch(() => '')).trim();
    const request = translationRequest(source);
    if (!request.ok) {
      setAttachNote(request.message);
      return;
    }
    setDraft('');
    setEditing(null);
    setAttachments([]);
    u.send(request.prompt);
  };

  const pick = async (kind: 'image' | 'document') => {
    setAttachNote('');
    if (!care) {
      setAttachNote('Attachments need the full Ultron app on Android. In Expo Go and the browser, type or paste the text instead.');
      return;
    }
    if (attachments.length >= MAX_ATTACHMENTS) {
      setAttachNote(ATTACH_MESSAGES.limit);
      return;
    }
    setPicking(true);
    try {
      const file = await care.pickAttachment(kind);
      if (!file) return;
      const added = addAttachment(attachments, file);
      if (added.ok) setAttachments((list) => (list.length >= MAX_ATTACHMENTS ? list : [...list, added.attachment]));
      else setAttachNote(added.message);
    } catch (e) {
      setAttachNote(e instanceof Error ? e.message : ATTACH_MESSAGES.unreadable);
    } finally {
      setPicking(false);
    }
  };

  const lastAssistant = u.lines.at(-1)?.role === 'ultron' && u.lines.at(-1)?.text ? u.lines.at(-1) : undefined;
  const lastUser = [...u.lines].reverse().find((l) => l.role === 'user');

  return (
    <SafeAreaView style={s.page}>
      <View style={s.head}>
        <View style={{ flex: 1 }}>
          <Text style={s.brand} accessibilityRole="header">
            ULTRON
          </Text>
          <View style={s.link}>
            <View style={[s.dot, { backgroundColor: smart ? C.ok : C.muted }]} />
            <Text style={s.linkText} numberOfLines={1}>
              {smart ? SERVICES[ai.service].name === 'Other' ? ai.model : SERVICES[ai.service].name : 'Phone commands only'}
            </Text>
          </View>
          {assistantError ? <Text style={s.assistantError} accessibilityLiveRegion="assertive">{assistantError}</Text> : null}
        </View>
        {!assistantMode && u.lines.length > 0 && <IconButton icon="edit" label="New conversation" onPress={u.clear} />}
        {!assistantMode && <IconButton icon="clock" label="Conversation history" onPress={() => setSheet('history')} />}
        {!assistantMode && care && <IconButton icon="smartphone" label="Phone care" onPress={() => setSheet('care')} />}
        {!assistantMode && <IconButton icon="sliders" label="Settings" onPress={() => setSheet('settings')} />}
        {assistantMode && <IconButton icon="square" label="Stop assistant" filled onPress={stopAssistant} />}
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <Pressable
          style={typing ? s.orbSmall : u.lines.length ? s.orb : s.orbAlone}
          onPress={u.tap}
          accessibilityRole="button"
          accessibilityLabel={hint}
        >
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <Orb inputs={u.orb} />
          </View>
        </Pressable>
        <Text style={s.hint} accessibilityLiveRegion="polite">
          {hint}
        </Text>

        {!typing && u.lines.length === 0 && (
          <View style={s.start}>
            {!smart ? (
              <>
                <Text style={s.startText}>Try “play Lonely by Akon”, “set a timer for 10 minutes” or “open WhatsApp”. For questions and whole tasks, add a free AI model.</Text>
                <Button title="Add an AI model" quiet onPress={() => setSheet('settings')} />
              </>
            ) : canUseApps && settings.access.screen && reach !== 'on' ? (
              <>
                <Text style={s.startText}>Let Ultron do whole tasks in your apps, and talk to it from any app.</Text>
                <Button title="Switch it on" onPress={() => setSheet('reach')} />
              </>
            ) : canWake && settings.access.screen && !calls ? (
              <>
                <Text style={s.startText}>Call Ultron from any app by saying “Hey Ultron”, also when it is closed.</Text>
                <Button title="Switch on “Hey Ultron”" onPress={() => void setWake(true, true).then(setCalls, () => undefined)} />
              </>
            ) : (
              <Text style={s.startText}>{canUseApps && settings.access.screen ? 'Try “find the cheapest running shoes on Amazon” or “read my newest message and write a reply”.' : 'Try “play Lonely by Akon” or “wake me at 7”.'}</Text>
            )}
          </View>
        )}

        {u.lines.length > 0 && (
          <ScrollView
            ref={log}
            style={{ flex: 1 }}
            contentContainerStyle={s.log}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => log.current?.scrollToEnd({ animated: true })}
          >
            {u.lines.map((l) =>
              l.text ? (
                l.role === 'ultron' && settings.markdown ? (
                  <View key={l.id} style={s.ultronWrap}>
                    <MarkdownView text={l.text} />
                  </View>
                ) : (
                  <Text key={l.id} style={[s[l.role], /[\u0600-\u06ff]/u.test(l.text) && s.arabic]} selectable>
                    {l.text}
                  </Text>
                )
              ) : null,
            )}
          </ScrollView>
        )}
        {u.lines.length > 0 && !busy && editing === null && (
          <View style={s.actions}>
            {lastAssistant && (
              <>
                <Pressable accessibilityRole="button" accessibilityLabel="Copy the answer" onPress={() => void Clipboard.setStringAsync(lastAssistant.text)} style={s.chip}>
                  <Text style={s.chipText}>Copy</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Regenerate the answer" onPress={() => u.regenerate()} style={s.chip}>
                  <Text style={s.chipText}>Regenerate</Text>
                </Pressable>
              </>
            )}
            {lastUser && (
              <Pressable accessibilityRole="button" accessibilityLabel="Edit your last message" onPress={() => setEditing(lastUser.text)} style={s.chip}>
                <Text style={s.chipText}>Edit</Text>
              </Pressable>
            )}
          </View>
        )}
        {u.question && (
          // What is asked, and the two answers, are always in sight. Only the details scroll.
          <View style={[s.ask, u.question.danger && { borderColor: C.accent }]} accessibilityLiveRegion="assertive">
            <Text style={s.askTitle} accessibilityRole="header">
              {u.question.title}
            </Text>
            <ScrollView style={{ flexGrow: 0, flexShrink: 1 }}>
              {u.question.lines.map((x, i) => (
                <Text key={i} style={s.askLine}>
                  {x}
                </Text>
              ))}
            </ScrollView>
            <View style={[s.confirm, { marginTop: 12 }]}>
              <View style={{ flex: 1 }}>
                <Button title={u.question.yes} onPress={() => u.question?.answer(true)} />
              </View>
              {u.question.always && (
                <View style={{ flex: 1 }}>
                  <Button title={u.question.always} quiet onPress={() => u.question?.answer('always')} />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Button title="Cancel" quiet onPress={() => u.question?.answer(false)} />
              </View>
            </View>
          </View>
        )}

        {editing !== null ? (
          <View style={s.editBar}>
            <TextInput
              value={editing}
              onChangeText={setEditing}
              multiline
              placeholder="Edit your message"
              placeholderTextColor={C.muted}
              accessibilityLabel="Edit your message"
              style={[s.editInput, /[\u0600-\u06ff]/u.test(editing) && s.arabic]}
            />
            <View style={s.confirm}>
              <View style={{ flex: 1 }}>
                <Button
                  title="Send again"
                  onPress={() => {
                    const text = editing;
                    setEditing(null);
                    u.editAndResend(text);
                  }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button title="Cancel" quiet onPress={() => setEditing(null)} />
              </View>
            </View>
          </View>
        ) : (
          <View>
            {(attachments.length > 0 || attachNote || picking) && (
              <View style={s.attachBox}>
                {attachments.length > 0 && (
                  <View style={s.attachRow}>
                    {attachments.map((a) => (
                      <View key={a.id} style={s.attachChip}>
                        <Feather name={a.kind === 'image' ? 'image' : 'file-text'} size={14} color={C.muted} />
                        <Text style={[s.attachName, /[\u0600-\u06ff]/u.test(a.name) && s.arabic]} numberOfLines={1}>
                          {a.name}
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${a.name}`}
                          onPress={() => setAttachments((list) => list.filter((x) => x.id !== a.id))}
                          hitSlop={8}
                        >
                          <Feather name="x" size={14} color={C.text} />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                )}
                {picking ? <Text style={s.attachNote} accessibilityLiveRegion="polite">Preparing attachment…</Text> : null}
                {attachNote ? <Text style={s.attachNote} accessibilityLiveRegion="polite">{attachNote}</Text> : null}
              </View>
            )}
            <View style={s.bar}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="Message Ultron"
                placeholderTextColor={C.muted}
                accessibilityLabel="Message Ultron"
                style={[s.input, /[\u0600-\u06ff]/u.test(draft) && s.arabic]}
                returnKeyType="send"
                submitBehavior="submit"
                onSubmitEditing={submit}
              />
              {!assistantMode && (
                <>
                  <IconButton icon="repeat" label="Translate the message or copied text" disabled={picking || busy} onPress={() => void translate()} />
                  <IconButton icon="image" label="Add a picture" disabled={picking || attachments.length >= MAX_ATTACHMENTS} onPress={() => void pick('image')} />
                  <IconButton icon="paperclip" label="Add a document" disabled={picking || attachments.length >= MAX_ATTACHMENTS} onPress={() => void pick('document')} />
                </>
              )}
              {busy && !draft.trim() && !attachments.length ? (
                <IconButton icon="square" label="Stop" filled onPress={assistantMode ? stopAssistant : u.stop} />
              ) : (
                <IconButton icon="arrow-up" label="Send" filled disabled={picking || (!draft.trim() && !attachments.length)} onPress={submit} />
              )}
            </View>
          </View>
        )}
      </KeyboardAvoidingView>

      {care && <Care open={!!sheet && sheet in PAGES} first={sheet && sheet in PAGES ? PAGES[sheet as keyof typeof PAGES] : 'clean'} onClose={() => setSheet(null)} />}
      {canUseApps && <ReachSheet open={sheet === 'reach'} state={reach} onClose={() => setSheet(null)} />}
      <SettingsSheet
        reach={reach}
        onReach={() => setSheet('reach')}
        open={sheet === 'settings'}
        onClose={() => setSheet(null)}
        settings={settings}
        onChange={onSettings}
        profiles={profiles}
        onProfiles={onProfiles}
      />
      <HistorySheet
        open={sheet === 'history'}
        conversations={u.conversations}
        onClose={() => setSheet(null)}
        onOpen={(conversation) => {
          u.openConversation(conversation);
          setSheet(null);
        }}
        onRename={(id, title) => void u.renameConversation(id, title)}
        onDelete={(id) => void u.deleteConversation(id)}
        onDeleteAll={() => void u.deleteAllConversations()}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.bg },
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 8, paddingVertical: 6 },
  brand: { color: C.text, fontSize: 18, fontWeight: '800', letterSpacing: 5 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 3 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  linkText: { color: C.muted, fontSize: 13, flexShrink: 1 },
  orbAlone: { flex: 1 },
  orb: { height: '42%' },
  orbSmall: { height: 110 },
  hint: { color: C.muted, fontFamily: MONO, fontSize: 14, textAlign: 'center', paddingHorizontal: 20, paddingVertical: 10 },
  assistantError: { color: C.accent, fontSize: 12, paddingHorizontal: 20, paddingVertical: 4 },
  start: { paddingHorizontal: 24, paddingBottom: 20, gap: 14, width: '100%', maxWidth: 480, alignSelf: 'center' },
  startText: { color: C.muted, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  log: { paddingHorizontal: 20, paddingVertical: 8, gap: 14, width: '100%', maxWidth: 640, alignSelf: 'center' },
  user: { alignSelf: 'flex-end', maxWidth: '85%', color: C.text, fontSize: 16, lineHeight: 22, backgroundColor: C.line, borderRadius: 16, borderBottomRightRadius: 4, paddingHorizontal: 14, paddingVertical: 9, overflow: 'hidden' },
  ultron: { color: C.text, fontSize: 18, lineHeight: 27 },
  ultronWrap: { width: '100%' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 4 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel },
  chipText: { color: C.muted, fontSize: 13, fontWeight: '600' },
  editBar: { gap: 8, margin: 12, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel },
  editInput: { minHeight: 72, maxHeight: 160, color: C.text, fontSize: 16, paddingHorizontal: 4 },
  note: { color: C.warn, fontSize: 14, lineHeight: 20 },
  ask: { borderWidth: 1, borderColor: C.line, backgroundColor: C.panel, borderRadius: 16, padding: 16, gap: 4, width: '90%', maxWidth: 600, maxHeight: '75%', alignSelf: 'center' },
  askTitle: { color: C.text, fontSize: 18, fontWeight: '700', marginBottom: 4 },
  askLine: { color: C.text, fontSize: 16, lineHeight: 22 },
  confirm: { flexDirection: 'row', gap: 10 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 6, margin: 12, padding: 5, paddingLeft: 16, borderRadius: 19, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel },
  input: { flex: 1, minWidth: 0, height: 48, color: C.text, fontSize: 16 },
  attachBox: { paddingHorizontal: 16, paddingBottom: 6, gap: 6, width: '100%', maxWidth: 640, alignSelf: 'center' },
  attachRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  attachChip: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel },
  attachName: { color: C.text, fontSize: 13, maxWidth: 180 },
  attachNote: { color: C.warn, fontSize: 13, lineHeight: 18 },
  arabic: { writingDirection: 'rtl', textAlign: 'right' },
});
