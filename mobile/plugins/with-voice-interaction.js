const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');

function findMainActivity(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      const found = findMainActivity(target);
      if (found) return found;
    } else if (entry.name === 'MainActivity.kt') {
      return target;
    }
  }
  return null;
}

module.exports = function withVoiceInteraction(config) {
  config = withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application[0];
    app.activity ??= [];
    if (!app.activity.some((activity) => activity.$['android:name'] === '.AssistantActivity')) {
      app.activity.push({
        $: {
          'android:name': '.AssistantActivity',
          'android:exported': 'true',
          'android:excludeFromRecents': 'true',
          'android:launchMode': 'singleTop',
          'android:finishOnTaskLaunch': 'true',
          'android:showWhenLocked': 'true',
          'android:configChanges': app.activity.find((activity) => activity.$['android:name'] === '.MainActivity')?.$['android:configChanges'] ?? 'keyboard|keyboardHidden|orientation|screenSize|screenLayout|uiMode',
          'android:windowSoftInputMode': 'adjustResize',
          'android:theme': '@style/UltronAssistant',
        },
        'intent-filter': [
          { action: [{ $: { 'android:name': 'android.intent.action.ASSIST' } }], category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }] },
          { action: [{ $: { 'android:name': 'android.intent.action.VOICE_COMMAND' } }], category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }] },
        ],
      });
    }
    return mod;
  });

  config = withDangerousMod(config, ['android', async (mod) => {
    const javaRoot = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/java');
    const mainActivity = findMainActivity(javaRoot);
    if (!mainActivity) throw new Error('Could not find generated MainActivity.kt for the assistant activity.');
    let source = fs.readFileSync(mainActivity, 'utf8');
    source = source.replace(/\bclass MainActivity\s*:/, 'open class MainActivity :');
    source = source.replace(
      /setTheme\(R\.style\.AppTheme\);?/,
      'setTheme(if (javaClass.simpleName == "AssistantActivity") R.style.UltronAssistant else R.style.AppTheme)',
    );
    fs.writeFileSync(mainActivity, source);

    const packageName = source.match(/^package\s+([A-Za-z0-9_.]+)/m)?.[1];
    if (!packageName) throw new Error('Could not read the generated MainActivity package name.');
    const assistantActivity = path.join(path.dirname(mainActivity), 'AssistantActivity.kt');
    fs.writeFileSync(assistantActivity, `package ${packageName}

import android.os.Bundle
import expo.modules.phonecare.AssistantSessionState

class AssistantActivity : MainActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    window.setDimAmount(0.42f)
    window.setFinishOnTouchOutside(true)
    AssistantSessionState.activityStarted(this)
  }

  override fun invokeDefaultOnBackPressed() {
    finish()
  }

  override fun onDestroy() {
    AssistantSessionState.activityStopped(this)
    super.onDestroy()
  }
}
`);

    const values = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/values');
    fs.mkdirSync(values, { recursive: true });
    fs.writeFileSync(path.join(values, 'ultron_assistant.xml'), `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <style name="UltronAssistant" parent="@android:style/Theme.Translucent.NoTitleBar">
    <item name="android:windowIsTranslucent">true</item>
    <item name="android:windowIsFloating">true</item>
    <item name="android:windowCloseOnTouchOutside">true</item>
    <item name="android:windowBackground">@android:color/transparent</item>
    <item name="android:backgroundDimEnabled">true</item>
    <item name="android:backgroundDimAmount">0.42</item>
    <item name="android:windowActionModeOverlay">true</item>
    <item name="android:colorAccent">#ff2a1f</item>
  </style>
</resources>
`);
    return mod;
  }]);

  return config;
};
