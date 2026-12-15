import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.apkatournament.app',
  appName: 'Apka Tournament',
  webDir: 'dist',
  bundledWebRuntime: false,
  android: {
    allowMixedContent: false,
    backgroundColor: '#06080f',
  },
  server: {
    // Live URL = small UI/content updates without new APK.
    // Remove this line only if you want fully bundled offline app.
    url: 'https://apka-tournament.pages.dev',
    cleartext: false,
    androidScheme: 'https',
  },
}

export default config
