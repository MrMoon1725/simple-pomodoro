import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.simplepomodoro.app',
  appName: 'Simple Pomodoro',
  webDir: 'dist',
  backgroundColor: '#06140E',
  android: {
    backgroundColor: '#06140E',
  },
  plugins: {
    StatusBar: {
      overlaysWebView: true,
      style: 'DARK',
    },
  },
};

export default config;
