import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { I18nManager, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NO_AI } from './src/brain';
import { activeProfile, type ProfilesState } from './src/profiles';
import { Talk } from './src/screens/Talk';
import { Wizard } from './src/screens/Wizard';
import { DEFAULTS, loadAi, loadSettings, saveAi, saveSettings, type Settings } from './src/storage';
import { C } from './src/theme';

export default function App() {
  const [loaded, setLoaded] = useState(false);
  const [profiles, setProfiles] = useState<ProfilesState>({ activeId: 'default', profiles: [{ ...NO_AI, id: 'default', name: 'My model', enabled: true }] });
  const [settings, setSettings] = useState<Settings>(DEFAULTS);

  useEffect(() => {
    void Promise.all([loadAi(), loadSettings()]).then(([p, s]) => {
      setProfiles(p);
      setSettings(s);
      I18nManager.allowRTL(true);
      I18nManager.forceRTL(s.language === 'ar');
      setLoaded(true);
    });
  }, []);

  const changeProfiles = useCallback((p: ProfilesState) => {
    setProfiles(p);
    void saveAi(p);
  }, []);

  const change = useCallback((s: Settings) => {
    setSettings(s);
    I18nManager.allowRTL(true);
    I18nManager.forceRTL(s.language === 'ar');
    void saveSettings(s);
  }, []);

  const ai = activeProfile(profiles) ?? NO_AI;
  return (
    <SafeAreaProvider style={{ backgroundColor: C.bg }}>
      <StatusBar style="light" />
      {loaded ? (settings.onboarded ? <Talk ai={ai} profiles={profiles} onProfiles={changeProfiles} settings={settings} onSettings={change} /> : <Wizard settings={settings} profiles={profiles} onChange={change} onProfiles={changeProfiles} />) : <View style={{ flex: 1, backgroundColor: C.bg }} />}
    </SafeAreaProvider>
  );
}
