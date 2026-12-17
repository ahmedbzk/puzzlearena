import type { CapacitorConfig } from '@capacitor/cli';

// The Android app opens the live game server, so a server update reaches the app with no new APK.
// The server is plain http on its IP for now: cleartext must stay allowed until it gets a domain + HTTPS.
const config: CapacitorConfig = {
  appId: 'com.puzzlearena.app',
  appName: 'PuzzleArena',
  webDir: 'dist/puzzlearena/browser',
  server: {
    url: 'http://13.50.248.217',
    cleartext: true,
  },
  android: {
    backgroundColor: '#23186a',
  },
};

export default config;
