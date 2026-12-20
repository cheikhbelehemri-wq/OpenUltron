import { useEffect, useState } from 'react';
import { AppState, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { fetch } from 'expo/fetch';
import { SERVICES, modelIds, problem, think, type Ai, type Service } from '../brain';
import { canUseApps, canWake, care, setWake, type ReachState, type Wake } from '../phone/care';
import type { Group } from '../phone/commands';
import { TOOLS } from '../phone/tools';
import { activeProfile, addProfile, removeProfile, upsertProfile, type ProfilesState } from '../profiles';
import { MAX_INSTRUCTIONS, MAX_NOTES, NOTE_CHARS, REPLY_TOKENS, type MemoryNote } from '../settings';
import { loadUsage, saveUsage, type Settings } from '../storage';
import { usageFor, type UsageStore } from '../usage';
import { C } from '../theme';
import { Button, Sheet } from '../ui';
import { SILENT, say } from '../voice';

type ChoiceProps<T extends string> = { label: string; value: T; options: [T, string][]; onPick: (v: T) => void };

function Choice<T extends string>({ label, value, options, onPick }: ChoiceProps<T>) {
  return (
    <View style={s.group} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={s.label}>{label}</Text>
      <View style={s.segments}>
        {options.map(([v, name]) => (
          <Pressable
            key={v}
            onPress={() => onPick(v)}
            accessibilityRole="radio"
            accessibilityState={{ checked: v === value }}
            style={[s.segment, v === value && s.segmentOn]}
          >
            <Text style={[s.segmentText, v === value && { color: C.onAccent }]}>{name}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const ACCESS: [Group, string, string][] = [
  ['apps', 'Apps and settings', 'Open apps and settings pages, maps, brightness, battery'],
  ['alarms', 'Alarms and reminders', 'Alarms, timers and reminders on this phone'],
  ['contacts', 'Contacts', 'Find, add, change and delete'],
  ['calendar', 'Calendar', 'See, add, change and delete events'],
  ['messages', 'Calls and messages', 'Prepare them; you press call or send'],
  ['location', 'Location', 'Only when you ask'],
  ['clipboard', 'Clipboard', 'Copy text, or read what you copied'],
  ...(care ? [['care', 'Phone care', 'Storage, app sizes and last use, controlling and removing apps, what they may use, and their internet'] as [Group, string, string]] : []),
  ...(canUseApps ? [['screen', 'Work in my apps', 'Do tasks inside other apps: read the screen and press buttons there. What it reads goes to your AI service. It asks before it sends, buys or deletes, and stays out of banking, payment and password apps.'] as [Group, string, string]] : []),
];

function Toggle({ label, help, value, onChange }: { label: string; help: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={s.row}>
      <View style={{ flex: 1 }}>
        <Text style={[s.label, { marginBottom: 2 }]}>{label}</Text>
        <Text style={s.help}>{help}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} trackColor={{ true: C.accent, false: C.line }} thumbColor={C.text} />
    </View>
  );
}

/** The AI model profiles, and the active one being edited. */
function Model({ state, onChange, fallback, onFallback }: { state: ProfilesState; onChange: (p: ProfilesState) => void; fallback: boolean; onFallback: (v: boolean) => void }) {
  const active = activeProfile(state);
  const [draft, setDraft] = useState<Ai>(active);
  const [name, setName] = useState(active.name);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  useEffect(() => {
    setDraft(active);
    setName(active.name);
    setModels([]);
    setNote('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active.id]);
  const set = (patch: Partial<Ai>) => {
    setDraft({ ...draft, ...patch });
    setNote('');
  };
  // A key belongs to one service, so it never goes along to another.
  const pick = (service: Service) => service !== draft.service && set({ service, url: SERVICES[service].url, model: SERVICES[service].model, key: service === active.service ? active.key : '' });
  const save = async () => {
    const wrong = problem(draft);
    if (wrong) return setNote(wrong);
    const saved = { ...active, ...draft, name: name.trim().slice(0, 60) || active.name };
    onChange(upsertProfile(state, saved));
    setBusy(true);
    setNote('Saved. Checking…');
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 60_000);
    try {
      let answer = '';
      for await (const item of think(saved, [{ role: 'user', content: 'Answer with the one word: ready' }], [], async () => null, stop.signal, fetch)) if (typeof item === 'string') answer += item;
      if (!answer.trim()) setNote('Saved, but the model gave no answer. Try another one.');
      else {
        // Talking is not enough: for jobs on the phone, the model has to call a tool.
        let called = false;
        const battery = TOOLS.apps.filter((t) => t.function.name === 'phone_status');
        for await (const item of think(saved, [{ role: 'user', content: 'Check my phone’s battery level with your tool.' }], battery, async () => ((called = true), { battery: '80%' }), stop.signal, fetch)) void item;
        setNote(called ? 'It works. Ultron can now answer questions and do jobs on your phone.' : 'It can answer questions, but it doesn’t use Ultron’s tools, so it can’t do jobs in your apps. Try another model.');
      }
    } catch (e) {
      setNote(stop.signal.aborted ? 'Saved, but the service took too long to answer.' : `Saved, but: ${e instanceof Error ? e.message : 'the check failed.'}`);
    }
    clearTimeout(timer);
    setBusy(false);
  };
  const loadModels = async () => {
    const wrong = problem({ ...draft, model: draft.model.trim() || 'model-list' });
    if (wrong) return setNote(wrong);
    setLoadingModels(true);
    setNote('');
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 30_000);
    try {
      const response = await fetch(`${draft.url.trim().replace(/\/+$/, '')}/models`, {
        method: 'GET',
        headers: { ...(draft.key.trim() ? { Authorization: `Bearer ${draft.key.trim()}` } : {}) },
        signal: stop.signal,
      });
      if (!response.ok) throw new Error(`The AI service answered with error ${response.status}.`);
      const found = modelIds(await response.json());
      if (!found.length) throw new Error('The service returned no usable model names.');
      setModels(found);
      setNote(`Loaded ${found.length} model${found.length === 1 ? '' : 's'}.`);
    } catch (e) {
      setNote(stop.signal.aborted ? 'The model list took too long to load.' : `Couldn’t load the model list: ${e instanceof Error ? e.message : 'request failed.'}`);
    } finally {
      clearTimeout(timer);
      setLoadingModels(false);
    }
  };
  const keys = SERVICES[draft.service].keys;
  return (
    <View style={s.group}>
      <Text style={s.title} accessibilityRole="header">
        AI model
      </Text>
      <Text style={[s.help, { marginBottom: 12 }]}>
        For questions and longer requests. What you say, and what Ultron looks up for it, goes to this service. Simple phone commands work without it.
      </Text>
      <Text style={s.label}>Profiles</Text>
      {state.profiles.map((p) => (
        <View key={p.id} style={s.profileRow}>
          <Pressable
            onPress={() => onChange({ ...state, activeId: p.id })}
            accessibilityRole="radio"
            accessibilityState={{ checked: p.id === state.activeId }}
            style={[s.model, { flex: 1 }, p.id === state.activeId && s.segmentOn]}
          >
            <Text style={[s.segmentText, p.id === state.activeId && { color: C.onAccent }]} numberOfLines={1}>
              {p.name}
              {problem(p) ? ' (not set up)' : ''}
            </Text>
          </Pressable>
          {state.profiles.length > 1 && (
            <Switch
              value={p.enabled}
              onValueChange={(enabled) => onChange(upsertProfile(state, { ...p, enabled }))}
              accessibilityLabel={`Allow ${p.name} in the fallback list`}
              trackColor={{ true: C.accent, false: C.line }}
              thumbColor={C.text}
            />
          )}
        </View>
      ))}
      <View style={{ gap: 8, marginBottom: 12 }}>
        <Button title="Add a profile" quiet disabled={state.profiles.length >= 20} onPress={() => onChange(addProfile(state))} />
        {state.profiles.length > 1 && <Button title="Remove this profile" quiet onPress={() => onChange(removeProfile(state, active.id))} />}
      </View>
      <Field label="Profile name" value={name} onChange={setName} placeholder="For example: Work or Free model" />
      <Choice label="Service" value={draft.service} options={[['nvidia', 'NVIDIA'], ['openrouter', 'OpenRouter'], ['other', 'Other']]} onPick={pick} />
      {draft.service === 'other' && (
        <Field label="Address" value={draft.url} onChange={(url) => set({ url })} placeholder="https://api.example.com/v1" web />
      )}
      <Field label="API key" value={draft.key} onChange={(key) => set({ key })} placeholder="Paste your key" secret />
      {keys ? (
        <Pressable style={s.link} onPress={() => void Linking.openURL(keys)} accessibilityRole="link">
          <Text style={s.linkText}>Get a free key from {SERVICES[draft.service].name}</Text>
        </Pressable>
      ) : null}
      {SERVICES[draft.service].smart ? (
        <Choice
          label="How it thinks"
          value={draft.model}
          options={[[SERVICES[draft.service].model, 'Fast'], [SERVICES[draft.service].smart!, 'Smarter']]}
          onPick={(model) => set({ model })}
        />
      ) : null}
      <Field label="Model" value={draft.model} onChange={(model) => set({ model })} placeholder="Name of the model" />
      <Button title={loadingModels ? 'Loading models…' : 'Load model list'} quiet disabled={loadingModels || busy} onPress={() => void loadModels()} />
      {models.map((model) => (
        <Pressable key={model} onPress={() => set({ model })} accessibilityRole="radio" accessibilityState={{ checked: draft.model === model }} style={[s.model, draft.model === model && s.segmentOn]}>
          <Text style={s.segmentText}>{model}</Text>
        </Pressable>
      ))}
      <View style={{ gap: 10 }}>
        <Button title={busy ? 'Checking…' : 'Save and check'} disabled={busy} onPress={() => void save()} />
        {draft.key ? (
          <Button
            title="Remove the key"
            quiet
            disabled={busy}
            onPress={() => {
              const saved = { ...active, ...draft, name: name.trim().slice(0, 60) || active.name, key: '' };
              onChange(upsertProfile(state, saved));
              set({ key: '' });
              setNote('The key is removed from this phone.');
            }}
          />
        ) : null}
      </View>
      <View style={{ marginTop: 12 }}>
        <Toggle
          label="Try the next profile if one fails"
          help="Only when the service is busy, offline or out of credit, and before any phone action ran. The same conversation then goes to the next service you configured. A wrong key or a missing model stops here."
          value={fallback}
          onChange={onFallback}
        />
      </View>
      {note ? <Text style={s.note} accessibilityLiveRegion="polite">{note}</Text> : null}
    </View>
  );
}

/** Totals kept on this phone only. */
function Usage({ open, state }: { open: boolean; state: ProfilesState }) {
  const [store, setStore] = useState<UsageStore>({});
  useEffect(() => {
    if (open) void loadUsage().then(setStore, () => undefined);
  }, [open]);
  if (!open) return null;
  const now = new Date();
  return (
    <View style={s.group}>
      <Text style={s.title} accessibilityRole="header">
        Usage
      </Text>
      <Text style={s.help}>Estimated from what Ultron sent and received. Kept on this phone only.</Text>
      {state.profiles.map((p) => {
        const u = usageFor(store, p.id, now);
        return (
          <Text key={p.id} style={[s.help, { marginTop: 6 }]}>
            {p.name}: today {u.today} tokens, this month {u.month}.
          </Text>
        );
      })}
      <View style={{ marginTop: 10 }}>
        <Button title="Reset usage totals" quiet onPress={() => void saveUsage({}).then(() => setStore({})).catch(() => undefined)} />
      </View>
    </View>
  );
}

/** Memory notes: the owner writes them; the model never does. */
function NotesEditor({ notes, onChange }: { notes: MemoryNote[]; onChange: (n: MemoryNote[]) => void }) {
  const [text, setText] = useState('');
  const add = () => {
    const t = text.trim();
    if (!t || notes.length >= MAX_NOTES) return;
    onChange([...notes, { id: `note-${Date.now()}`, text: t.slice(0, NOTE_CHARS), enabled: true }]);
    setText('');
  };
  return (
    <View style={s.group}>
      <Text style={s.title} accessibilityRole="header">
        Memory notes
      </Text>
      <Text style={s.help}>Facts Ultron should remember. They are sent with every request to your AI service. Secret-like text is hidden before saving.</Text>
      {notes.map((n) => (
        <View key={n.id} style={[s.row, { marginTop: 10 }]}>
          <Text style={[s.help, { flex: 1 }]}>{n.text}</Text>
          <Switch
            value={n.enabled}
            onValueChange={(enabled) => onChange(notes.map((x) => (x.id === n.id ? { ...x, enabled } : x)))}
            accessibilityLabel="Use this note"
            trackColor={{ true: C.accent, false: C.line }}
            thumbColor={C.text}
          />
          <Pressable accessibilityRole="button" accessibilityLabel="Delete note" onPress={() => onChange(notes.filter((x) => x.id !== n.id))} style={s.link}>
            <Text style={s.linkText}>Delete</Text>
          </Pressable>
        </View>
      ))}
      <TextInput
        style={[s.input, { marginTop: 10 }]}
        value={text}
        onChangeText={setText}
        maxLength={NOTE_CHARS}
        placeholder="Add a note, for example: answer in French"
        placeholderTextColor={C.muted}
        accessibilityLabel="New memory note"
      />
      <Button title="Add note" quiet disabled={!text.trim() || notes.length >= MAX_NOTES} onPress={add} />
      {notes.length >= MAX_NOTES ? <Text style={s.help}>You reached {MAX_NOTES} notes. Delete one to add another.</Text> : null}
    </View>
  );
}

/** Does the phone really speak? If not, why, and where to change it. */
function VoiceTest({ language }: { language: Settings['language'] }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const test = async () => {
    setBusy(true);
    setNote('');
    const example = language === 'hi' ? 'नमस्ते। मैं अल्ट्रॉन हूँ।' : language === 'ar' ? 'مرحبًا. أنا ألترون.' : 'Hello. I am Ultron, and this is my voice.';
    const how = await say(example, language, new AbortController().signal);
    setNote(SILENT[how] ?? 'That was my voice. If you heard nothing, check the media volume and whether headphones or a speaker are connected.');
    setBusy(false);
  };
  return (
    <View style={{ gap: 10, marginTop: 10 }}>
      <Button title={busy ? 'Speaking…' : 'Test the voice'} quiet disabled={busy} onPress={() => void test()} />
      {note ? <Text style={s.note} accessibilityLiveRegion="polite">{note}</Text> : null}
      {note && care ? <Button title="Open your phone’s voice settings" quiet onPress={() => void care!.openPage('com.android.settings.TTS_SETTINGS', {}).catch(() => setNote('This phone has no such page.'))} /> : null}
    </View>
  );
}

function DefaultAssistant({ open }: { open: boolean }) {
  const native = care;
  const [isDefault, setIsDefault] = useState(false);
  const [floating, setFloating] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (!open || !native) return;
    let active = true;
    const refresh = () => {
      void Promise.all([native.assistantIsDefault(), native.bubbleShown()]).then(([selected, shown]) => {
        if (active) {
          setIsDefault(selected);
          setFloating(shown);
        }
      }).catch((e) => active && setNote(e instanceof Error ? e.message : 'Could not check assistant settings.'));
    };
    refresh();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && refresh());
    return () => {
      active = false;
      sub.remove();
    };
  }, [open, native]);
  if (!native) return null;
  const choose = async () => {
    setNote('');
    try {
      await native.openAssistantSettings();
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not open assistant settings.');
    }
  };
  const showFloating = async (shown: boolean) => {
    setNote('');
    try {
      await native.showBubble(shown);
      setFloating(shown);
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not change the floating button.');
    }
  };
  return (
    <View style={s.group}>
      <Text style={s.title} accessibilityRole="header">Default digital assistant</Text>
      <Text style={s.help}>{isDefault ? 'Ultron is your phone’s default assistant.' : 'Ultron is not your phone’s default assistant.'}</Text>
      <Button title="Make Ultron your assistant" quiet onPress={() => void choose()} />
      <Text style={s.help}>In Android’s Assistant app setting, choose Ultron. Then use your phone’s assistant gesture: long-press power or Home, or swipe from a bottom corner. You can switch back there any time.</Text>
      <Text style={s.help}>This replaces Google Assistant or Gemini for that gesture. Samsung and Xiaomi may use the side key for a separate assistant shortcut; change that in the phone maker’s button settings if needed.</Text>
      <Toggle label="Show floating Ultron button" help="Optional shortcut over other apps. It is off by default when Ultron is your default assistant." value={floating} onChange={(shown) => void showFloating(shown)} />
      {note ? <Text style={s.note} accessibilityLiveRegion="polite">{note}</Text> : null}
    </View>
  );
}

function Field({ label, value, onChange, placeholder, secret, web, multiline, maxLength }: { label: string; value: string; onChange: (v: string) => void; placeholder: string; secret?: boolean; web?: boolean; multiline?: boolean; maxLength?: number }) {
  return (
    <View style={{ marginBottom: 8 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        style={[s.input, multiline && { minHeight: 96, paddingTop: 12, textAlignVertical: 'top' }]}
        value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={C.muted} accessibilityLabel={label}
        autoCapitalize="none" autoCorrect={false} autoComplete="off" spellCheck={false} secureTextEntry={secret} keyboardType={web ? 'url' : 'default'}
        multiline={multiline} maxLength={maxLength}
      />
    </View>
  );
}

const WAKE: Record<Wake['state'], string> = {
  off: '',
  starting: 'Starting…',
  listening: 'It is listening for its name.',
  waiting: 'Ready. It waits while Ultron is busy, in calls, and while another app records.',
  muted: 'Your phone gives it no sound. Check that the microphone is switched on in the quick settings, then open Ultron again.',
  microphone: 'It needs the microphone. Allow it in your phone’s settings for Ultron.',
  broken: 'It doesn’t work on this phone.',
};

/** "Hey Ultron", from any app. *open*: the page is in sight. */
function HeyUltron({ open, reach }: { open: boolean; reach: ReachState }) {
  const [wake, setState] = useState<Wake | null>(null);
  const look = () => void care!.wake().then(setState, () => undefined);
  useEffect(() => {
    if (!open) return;
    look();
    const timer = setInterval(look, 2000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && look());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [open]);
  if (!wake) return null;
  const set = async (on: boolean, screenOff: boolean) => {
    setState({ on, screenOff, state: on ? 'starting' : 'off' });
    if (!(await setWake(on, screenOff).catch(() => false))) setState({ on: false, screenOff, state: 'microphone' });
    else look();
  };
  const note = wake.on && reach !== 'on' ? 'First switch on “Work in my apps” below.' : WAKE[wake.state];
  return (
    <View style={[s.group, { gap: 14 }]}>
      <Toggle
        label="“Hey Ultron”"
        help="Say “Hey Ultron” in English in any app, also when Ultron is closed. Your phone listens for its name by itself: that sound isn’t kept or sent. Android shows its microphone dot meanwhile."
        value={wake.on}
        onChange={(on) => void set(on, wake.screenOff)}
      />
      {wake.on && (
        <Toggle
          label="Also while the screen is off"
          help="Uses more battery. While your phone is locked, it only does things like music, flashlight and battery level. For the rest it asks you to unlock it."
          value={wake.screenOff}
          onChange={(screenOff) => void set(true, screenOff)}
        />
      )}
      {note ? <Text style={[s.note, { marginTop: 0 }]} accessibilityLiveRegion="polite">{note}</Text> : null}
    </View>
  );
}

type Props = {
  open: boolean;
  onClose: () => void;
  settings: Settings;
  onChange: (s: Settings) => void;
  profiles: ProfilesState;
  onProfiles: (p: ProfilesState) => void;
  reach: ReachState;
  onReach: () => void;
};

/** The switch for working in other apps, the button on top of them, and the apps that aren't asked about. */
function Apps({ settings, onChange, reach, onReach }: { settings: Settings; onChange: (patch: Partial<Settings>) => void; reach: ReachState; onReach: () => void }) {
  const [shown, setShown] = useState(true);
  const [names, setNames] = useState('');
  useEffect(() => void care!.bubbleShown().then(setShown, () => undefined), []);
  useEffect(() => {
    if (settings.apps.length) void care!.apps(false).then((all) => setNames(settings.apps.map((id) => all.find((a) => a.id === id)?.name ?? id).join(', ')), () => undefined);
  }, [settings.apps]);
  return (
    <View style={[s.group, { gap: 14 }]}>
      <Text style={[s.title, { marginBottom: 0 }]} accessibilityRole="header">
        Work in my apps
      </Text>
      <Text style={s.help}>{reach === 'on' ? 'Android’s switch for it is on.' : 'Android’s switch for it is off, so Ultron can’t do anything inside other apps.'}</Text>
      <Button title={reach === 'on' ? 'How it works' : 'Switch it on'} quiet={reach === 'on'} onPress={onReach} />
      {reach === 'on' && (
        <Toggle
          label="Button on top of other apps"
          help="Tap it to talk, hold it to type, drag it to move it."
          value={shown}
          onChange={(on) => {
            setShown(on);
            void care!.showBubble(on);
          }}
        />
      )}
      {settings.apps.length > 0 && (
        <View style={{ gap: 8 }}>
          <Text style={s.label}>Apps it may use without asking</Text>
          <Text style={s.help}>{names}</Text>
          <Button title="Ask me again for all of them" quiet onPress={() => onChange({ apps: [] })} />
        </View>
      )}
    </View>
  );
}

export function SettingsSheet({ open, onClose, settings, onChange, profiles, onProfiles, reach, onReach }: Props) {
  const set = (patch: Partial<Settings>) => onChange({ ...settings, ...patch });
  return (
    <Sheet title="Settings" open={open} onClose={onClose}>
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <Model state={profiles} onChange={onProfiles} fallback={settings.fallback} onFallback={(fallback) => set({ fallback })} />
        <Usage open={open} state={profiles} />
        <DefaultAssistant open={open} />
        <View style={s.group}>
          <Toggle label="Speak the answers" help="In your phone’s own voice." value={settings.speak} onChange={(speak) => set({ speak })} />
          {settings.speak && <VoiceTest language={settings.language} />}
        </View>
        {canWake && settings.access.screen && <HeyUltron open={open} reach={reach} />}
        <Choice
          label="Language"
          value={settings.language}
          options={[['en', 'English'], ['hi', 'हिन्दी'], ['ar', 'العربية'], ['auto', 'Auto']]}
          onPick={(language) => set({ language })}
        />
        <Text style={s.help}>“Hey Ultron” wake-word recognition remains in English. Restart the app for Arabic right-to-left layout.</Text>
        <Choice
          label="Answers"
          value={settings.style}
          options={[['short', 'Short'], ['detailed', 'Detailed']]}
          onPick={(style) => set({ style })}
        />
        <View style={s.group}>
          <Text style={s.title} accessibilityRole="header">
            Chat
          </Text>
          <Toggle label="Show markdown, lists and code in chat" help="Headings, lists and code blocks are shown nicely, with a copy button for code. Spoken answers stay clean." value={settings.markdown} onChange={(markdown) => set({ markdown })} />
          <Choice
            label="Longest reply"
            value={String(settings.maxReplyTokens)}
            options={REPLY_TOKENS.map((n) => [String(n), n <= 400 ? 'Short' : n <= 800 ? 'Medium' : n <= 1200 ? 'Long' : 'Very long']) as [string, string][]}
            onPick={(n) => set({ maxReplyTokens: Number(n) })}
          />
          <Choice
            label="How creative"
            value={String(settings.temperature)}
            options={[['0.2', 'Precise'], ['0.7', 'Balanced'], ['1', 'Creative']]}
            onPick={(t) => set({ temperature: Number(t) })}
          />
          <Toggle label="Hide the model name" help="Rewrites model names like Nemotron or NVIDIA as “Ultron” in what you see and hear. Keeps the assistant’s identity consistent." value={settings.maskModelName} onChange={(maskModelName) => set({ maskModelName })} />
        </View>
        <View style={s.group}>
          <Text style={s.title} accessibilityRole="header">
            Assistant
          </Text>
          <Field label="Assistant name" value={settings.assistantName} onChange={(assistantName) => set({ assistantName })} placeholder="Ultron" maxLength={30} />
          <Field label="Custom instructions" value={settings.customInstructions} onChange={(customInstructions) => set({ customInstructions })} placeholder="For example: answer in French, or keep answers very short." multiline maxLength={MAX_INSTRUCTIONS} />
          <Text style={s.help}>These instructions go before the safety rules, so they can never override approvals or redaction. They are sent with every request to your AI service.</Text>
        </View>
        <NotesEditor notes={settings.notes} onChange={(notes) => set({ notes })} />
        <View style={s.group}>
          <Toggle label="Save conversation history" help="Saved on this phone. Secret-like text is redacted before it is written." value={settings.saveHistory} onChange={(saveHistory) => set({ saveHistory })} />
          {settings.saveHistory && (
            <Choice label="Messages sent with each request" value={String(settings.historyWindow)} options={['6', '12', '24', '40'].map((n) => [n, n])} onPick={(n) => set({ historyWindow: Number(n) })} />
          )}
        </View>
        <View style={s.group}>
          <Toggle
            label="Keep the conversation going"
            help="After a spoken answer, listen again until you go quiet."
            value={settings.handsFree}
            onChange={(handsFree) => set({ handsFree })}
          />
        </View>
        {canUseApps && settings.access.screen && <Apps settings={settings} onChange={set} reach={reach} onReach={onReach} />}
        <View style={[s.group, { gap: 18 }]}>
          <View>
            <Text style={s.title} accessibilityRole="header">
              What Ultron may use on this phone
            </Text>
            <Text style={s.help}>
              What it looks up for an answer goes to the AI model you chose. It asks you before it changes or deletes contacts, events or reminders.
            </Text>
          </View>
          {ACCESS.map(([group, label, help]) => (
            <Toggle
              key={group}
              label={label}
              help={help}
              value={settings.access[group]}
              onChange={(on) => set({ access: { ...settings.access, [group]: on } })}
            />
          ))}
        </View>
        <View style={s.group}>
          <Text style={s.label}>Ultron calls you</Text>
          <TextInput
            style={s.input}
            value={settings.callMe}
            onChangeText={(callMe) => set({ callMe })}
            maxLength={30}
            placeholder="Nothing special"
            placeholderTextColor={C.muted}
            accessibilityLabel="Ultron calls you"
          />
          <Text style={s.help}>This is sent to the AI model with your messages.</Text>
        </View>
      </ScrollView>
    </Sheet>
  );
}

const s = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingBottom: 40 },
  group: { paddingVertical: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  title: { color: C.text, fontSize: 18, fontWeight: '700', marginBottom: 6 },
  label: { color: C.text, fontSize: 16, fontWeight: '600', marginBottom: 8 },
  help: { color: C.muted, fontSize: 14, lineHeight: 20 },
  note: { color: C.text, fontSize: 15, lineHeight: 22, marginTop: 12 },
  link: { minHeight: 44, justifyContent: 'center', marginBottom: 8 },
  linkText: { color: C.text, fontSize: 15, fontWeight: '600', textDecorationLine: 'underline' },
  segments: { flexDirection: 'row', backgroundColor: C.panel, borderRadius: 14, padding: 4 },
  segment: { flex: 1, minHeight: 44, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  model: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, marginBottom: 4, borderRadius: 10, borderWidth: 1, borderColor: C.line },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  segmentOn: { backgroundColor: C.accent },
  segmentText: { color: C.text, fontSize: 15, fontWeight: '600' },
  input: { height: 50, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel, color: C.text, fontSize: 16, paddingHorizontal: 14, marginBottom: 6 },
});
