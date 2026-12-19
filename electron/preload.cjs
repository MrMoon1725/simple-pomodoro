'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  getAlwaysOnTop: () => ipcRenderer.invoke('window:get-always-on-top'),
  setAlwaysOnTop: (value) => ipcRenderer.invoke('window:set-always-on-top', Boolean(value)),
  toggleAlwaysOnTop: () => ipcRenderer.invoke('window:toggle-always-on-top'),
  syncTimerState: (payload) => ipcRenderer.send('timer:sync', payload),
  notifyPhaseComplete: (payload) => ipcRenderer.send('timer:phase-complete', payload),
  clearTimerNotification: () => ipcRenderer.send('timer:clear'),
  setPhaseTheme: (theme) => ipcRenderer.send('window:set-phase-theme', theme),
  getMainLogs: () => ipcRenderer.invoke('logs:get-main'),
  exportLogs: (payload) => ipcRenderer.invoke('logs:export', payload),
  onTimerAction: (callback) => {
    const handler = (_event, action) => callback(action);
    ipcRenderer.on('timer:action', handler);
    return () => ipcRenderer.removeListener('timer:action', handler);
  },
});
