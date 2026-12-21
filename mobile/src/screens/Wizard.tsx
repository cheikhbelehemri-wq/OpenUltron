import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SERVICES, problem, type Ai, type Service } from '../brain';
import { activeProfile, upsertProfile, type ProfilesState } from '../profiles';
import type { Settings } from '../storage';
import { C } from '../theme';
import { Button } from '../ui';

type Step = 'welcome' | 'language' | 'model' | 'done';
const ORDER: Step[] = ['welcome', 'language', 'model', 'done'];

const LANGS: [Settings['language'], string][] = [['en', 'English'], ['hi', 'हिन्दी'], ['ar', 'العربية'], ['auto', 'Auto']];
const SERVICES_PICK: [Service, string][] = [['nvidia', 'NVIDIA'], ['openrouter', 'OpenRouter'], ['other', 'Other']];

type Props = {
  settings: Settings;
  profiles: ProfilesState;
  onChange: (s: Settings) => void;
  onProfiles: (p: ProfilesState) => void;
};

/** First run: four short pages. Shown once; Settings can open it again. */
export function Wizard({ settings, profiles, onChange, onProfiles }: Props) {
  const [step, setStep] = useState<Step>('welcome');
  const active = activeProfile(profiles);
  const [service, setService] = useState<Service>(active.service);
  const [url, setUrl] = useState(active.url);
  const [model, setModel] = useState(active.model);
  const [key, setKey] = useState(active.key);
  const [note, setNote] = useState('');
  const index = ORDER.indexOf(step);
  const next = () => setStep(ORDER[Math.min(ORDER.length - 1, index + 1)]);
  const finish = () => onChange({ ...settings, onboarded: true });
  const pickService = (s: Service) => {
    setService(s);
    setUrl(SERVICES[s].url);
    setModel(SERVICES[s].model);
    setKey(s === active.service ? active.key : '');
    setNote('');
  };
  const saveModel = () => {
    if (!key.trim() && service !== 'other') {
      setNote('No key yet, so we skip this. You can add one later in Settings, AI model.');
      next();
      return;
    }
    const draft: Ai = { ...active, service, url: url.trim(), model: model.trim(), key: key.trim() };
    const wrong = problem(draft);
    if (wrong) {
      setNote(wrong);
      return;
    }
    onProfiles(upsertProfile(profiles, { ...active, ...draft }));
    setNote('');
    next();
  };

  return (
    <SafeAreaView style={s.page}>
      <View style={s.head}>
        <Text style={s.step} accessibilityLiveRegion="polite">
          Step {index + 1} of {ORDER.length}
        </Text>
        {step !== 'done' ? <Button title="Skip setup" quiet onPress={finish} /> : null}
      </View>
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        {step === 'welcome' && (
          <View style={s.block}>
            <Text style={s.brand}>ULTRON</Text>
            <Text style={s.title} accessibilityRole="header">Welcome</Text>
            <Text style={s.text}>
              I am your assistant on this phone. Tap the orb and talk, or type. Simple phone commands work at once. For questions and longer jobs, you add a free AI key.
            </Text>
            <Text style={s.text}>
              Next: choose the reply language, then add your AI key (or skip it). You can change all of this later in Settings.
            </Text>
            <Button title="Get started" onPress={next} />
          </View>
        )}

        {step === 'language' && (
          <View style={s.block}>
            <Text style={s.title} accessibilityRole="header">Reply language</Text>
            <Text style={s.text}>Arabic uses a right-to-left layout after you restart the app. “Hey Ultron” stays English.</Text>
            <View accessibilityRole="radiogroup" accessibilityLabel="Reply language" style={s.list}>
              {LANGS.map(([value, label]) => (
                <Button
                  key={value}
                  title={label}
                  quiet={settings.language !== value}
                  onPress={() => onChange({ ...settings, language: value })}
                />
              ))}
            </View>
            <Button title="Next: AI model" onPress={next} />
          </View>
        )}

        {step === 'model' && (
          <View style={s.block}>
            <Text style={s.title} accessibilityRole="header">AI model (optional)</Text>
            <Text style={s.text}>
              Make a free key at build.nvidia.com or openrouter.ai/keys, then paste it here. The key stays on this phone. Without a key, simple phone commands still work.
            </Text>
            <Text style={s.label}>Service</Text>
            <View accessibilityRole="radiogroup" accessibilityLabel="AI service" style={s.row}>
              {SERVICES_PICK.map(([value, label]) => (
                <View key={value} style={s.flex}>
                  <Button title={label} quiet={service !== value} onPress={() => pickService(value)} />
                </View>
              ))}
            </View>
            {service === 'other' && (
              <>
                <Text style={s.label}>Address</Text>
                <TextInput
                  style={s.input}
                  value={url}
                  onChangeText={setUrl}
                  placeholder="https://api.example.com/v1"
                  placeholderTextColor={C.muted}
                  accessibilityLabel="AI service address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </>
            )}
            <Text style={s.label}>API key</Text>
            <TextInput
              style={s.input}
              value={key}
              onChangeText={(v) => {
                setKey(v);
                setNote('');
              }}
              placeholder="Paste your key"
              placeholderTextColor={C.muted}
              accessibilityLabel="API key"
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
            />
            <Text style={s.label}>Model</Text>
            <TextInput
              style={s.input}
              value={model}
              onChangeText={setModel}
              placeholder="Name of the model"
              placeholderTextColor={C.muted}
              accessibilityLabel="Model"
              autoCapitalize="none"
              autoCorrect={false}
            />
            {note ? <Text style={s.note} accessibilityLiveRegion="polite">{note}</Text> : null}
            <Button title="Save and continue" onPress={saveModel} />
            <Button
              title="Skip for now"
              quiet
              onPress={() => {
                setNote('');
                next();
              }}
            />
          </View>
        )}

        {step === 'done' && (
          <View style={s.block}>
            <Text style={s.title} accessibilityRole="header">You are ready</Text>
            <Text style={s.text}>
              Tap the orb to talk, or type below. Settings has attachments, voice, custom skills, scheduled tasks and translation. Phone care, “Hey Ultron” and Work in my apps each have their own switch there.
            </Text>
            <Text style={s.text}>If you added a new AI model or changed the language, try it first in Settings, AI model, Save and check.</Text>
            <Button title="Start using Ultron" onPress={finish} />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.bg },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 8 },
  step: { color: C.muted, fontSize: 14, fontWeight: '600' },
  body: { paddingHorizontal: 22, paddingBottom: 40, gap: 16 },
  block: { gap: 14, paddingTop: 12 },
  brand: { color: C.text, fontSize: 18, fontWeight: '800', letterSpacing: 5 },
  title: { color: C.text, fontSize: 24, fontWeight: '700' },
  text: { color: C.muted, fontSize: 16, lineHeight: 23 },
  label: { color: C.text, fontSize: 15, fontWeight: '600', marginBottom: -6 },
  list: { gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1 },
  input: { height: 50, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel, color: C.text, fontSize: 16, paddingHorizontal: 14 },
  note: { color: C.text, fontSize: 14, lineHeight: 20 },
});
