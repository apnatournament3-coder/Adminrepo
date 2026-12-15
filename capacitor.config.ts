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
    androidScheme: 'https',
  },
}

export default config
