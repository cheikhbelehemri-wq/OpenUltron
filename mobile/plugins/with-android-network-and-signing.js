const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest, withAppBuildGradle, withDangerousMod } = require('@expo/config-plugins');

module.exports = function withAndroidNetworkAndSigning(config) {
  config = withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application[0];
    app.$['android:networkSecurityConfig'] = '@xml/network_security_config';
    app.$['android:usesCleartextTraffic'] = 'false';
    return mod;
  });

  config = withDangerousMod(config, ['android', async (mod) => {
    const directory = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml');
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, 'network_security_config.xml'), `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <domain-config cleartextTrafficPermitted="true">
      <domain includeSubdomains="false">localhost</domain>
      <domain includeSubdomains="false">127.0.0.1</domain>
    </domain-config>
  </base-config>
</network-security-config>
`);
    return mod;
  }]);

  config = withAppBuildGradle(config, (mod) => {
    mod.modResults.contents += `

android {
  signingConfigs {
    release {
      def ultronStoreFile = System.getenv('ULTRON_RELEASE_STORE_FILE')
      if (ultronStoreFile) {
        storeFile file(ultronStoreFile)
        storePassword System.getenv('ULTRON_RELEASE_STORE_PASSWORD')
        keyAlias System.getenv('ULTRON_RELEASE_KEY_ALIAS')
        keyPassword System.getenv('ULTRON_RELEASE_KEY_PASSWORD')
      } else {
        initWith signingConfigs.debug
      }
    }
  }
  buildTypes {
    release {
      signingConfig signingConfigs.release
    }
  }
}
`;
    return mod;
  });
  return config;
};
