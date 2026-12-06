import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.qigai.folio',
  appName: 'Folio',
  webDir: 'dist',
  android: { allowMixedContent: true },
  plugins: { StatusBar: { overlaysWebView: false, style: 'LIGHT', backgroundColor: '#FFFFFF' } },
}
export default config
