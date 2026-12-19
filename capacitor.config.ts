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
      overlaysWebView: false,
      style: 'DARK',
      backgroundColor: '#06140E',
    },
  },
};

export default config;
