import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { StatusBar, Style } from '@capacitor/status-bar';
import type { PhaseType, SoundProfileId } from './pomodoro';

export type TimerRemoteAction = 'toggle' | 'next' | 'reset' | 'stopAlarm';

export interface TimerNotificationPayload {
  phase: PhaseType;
  phaseLabel: string;
  formattedTime: string;
  remainingMs: number;
  totalMs: number;
  endTimestamp: number | null;
  isRunning: boolean;
  isAtStart: boolean;
  isAlarmRinging: boolean;
  progress: number;
  soundEnabled: boolean;
  soundProfile: SoundProfileId;
  repeatAlarm: boolean;
  alarmRepeatCount: number;
  soundVolume: number;
  notificationsEnabled: boolean;
  alarmHapticsEnabled: boolean;
  autoAdvance: boolean;
  nextPhase: PhaseType;
  nextLabel: string;
  nextFormattedTime: string;
  nextDurationMs: number;
}

export interface PhaseCompleteNotificationPayload {
  completedPhase: PhaseType;
  completedLabel: string;
  nextPhase: PhaseType;
  nextLabel: string;
  nextFormattedTime: string;
  autoAdvance: boolean;
  soundEnabled: boolean;
  notificationsEnabled: boolean;
  completionKey: string;
}

export interface PhaseThemeColors {
  backgroundColor: string;
  accentColor: string;
}

export const PHASE_THEMES: Record<PhaseType, PhaseThemeColors> = {
  focus: { backgroundColor: '#06140E', accentColor: '#7CE8B5' },
  shortBreak: { backgroundColor: '#1E0B08', accentColor: '#FF7058' },
  longBreak: { backgroundColor: '#100C1F', accentColor: '#C8B6FF' },
};

export interface ElectronAPI {
  isElectron: true;
  getAlwaysOnTop: () => Promise<boolean>;
  setAlwaysOnTop: (value: boolean) => Promise<boolean>;
  toggleAlwaysOnTop: () => Promise<boolean>;
  syncTimerState: (payload: TimerNotificationPayload) => void;
  notifyPhaseComplete: (payload: PhaseCompleteNotificationPayload) => void;
  clearTimerNotification: () => void;
  setPhaseTheme: (theme: PhaseThemeColors) => void;
  getMainLogs?: () => Promise<{ report: string }>;
  exportLogs?: (payload: { filename: string; content: string }) => Promise<{
    exported: boolean;
    canceled?: boolean;
    filePath?: string;
  }>;
  onTimerAction: (listener: (action: TimerRemoteAction) => void) => () => void;
}

interface NotificationPermissionStatus {
  notifications?: 'prompt' | 'prompt-with-rationale' | 'granted' | 'denied';
}

interface TimerNotificationCapacitorPlugin {
  checkPermissions: () => Promise<NotificationPermissionStatus>;
  requestPermissions: () => Promise<NotificationPermissionStatus>;
  updateTimer: (payload: TimerNotificationPayload) => Promise<void>;
  playAlarm: (options: {
    repeat: boolean;
    maxRepeats: number;
    volume: number;
    vibrate: boolean;
    soundProfile: SoundProfileId;
    completionKey: string;
  }) => Promise<void>;
  stopAlarm: () => Promise<void>;
  setAlarmVolume: (options: { volume: number }) => Promise<void>;
  showPhaseComplete: (payload: PhaseCompleteNotificationPayload) => Promise<void>;
  clearTimer: () => Promise<void>;
  addListener: (
    eventName: 'timerAction',
    listenerFunc: (event: { action?: string }) => void,
  ) => Promise<PluginListenerHandle>;
}

interface WaterHapticsCapacitorPlugin {
  dropletStart: () => Promise<void>;
  dropletPause: () => Promise<void>;
  tap: () => Promise<void>;
  phaseSwitch: () => Promise<void>;
  phaseComplete: () => Promise<void>;
  alarmWaterDrops: (options: { completionKey: string }) => Promise<void>;
  setSystemPhaseColors: (colors: PhaseThemeColors) => Promise<void>;
  setAodMode: (options: {
    active: boolean;
    keepScreenOn: boolean;
    backgroundColor: string;
  }) => Promise<void>;
  setAodConfig: (options: {
    enabled: boolean;
    lockScreenAod: boolean;
  }) => Promise<void>;
  addListener: (
    eventName: 'aodEvent',
    listenerFunc: (event: {
      type?: string;
      opacity?: number;
      lux?: number;
      brightness?: number;
    }) => void,
  ) => Promise<PluginListenerHandle>;
}

interface DiagnosticsCapacitorPlugin {
  getNativeLogs: () => Promise<{ report: string }>;
  exportLogs: (payload: { filename: string; content: string }) => Promise<{
    exported: boolean;
    filename?: string;
  }>;
}

const TimerNotification = registerPlugin<TimerNotificationCapacitorPlugin>('TimerNotification');
const WaterHaptics = registerPlugin<WaterHapticsCapacitorPlugin>('WaterHaptics');
const Diagnostics = registerPlugin<DiagnosticsCapacitorPlugin>('Diagnostics');

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export function isElectron(): boolean {
  return Boolean(window.electronAPI?.isElectron);
}

export function isCapacitorNative(): boolean {
  return Capacitor.isNativePlatform();
}

export function isMobileTouchEnvironment(): boolean {
  if (isCapacitorNative()) {
    return true;
  }
  if (isElectron()) {
    return false;
  }
  const ua = globalThis.navigator?.userAgent ?? '';
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) {
    return true;
  }
  try {
    return Boolean(
      window.matchMedia?.('(pointer: coarse)').matches && window.innerWidth <= 900,
    );
  } catch {
    return false;
  }
}

export async function initPlatform(): Promise<{ alwaysOnTop: boolean }> {
  let alwaysOnTop = false;

  if (isElectron() && window.electronAPI) {
    document.documentElement.classList.add('is-electron');
    try {
      alwaysOnTop = await window.electronAPI.getAlwaysOnTop();
    } catch {
      alwaysOnTop = false;
    }
  }

  if (isCapacitorNative()) {
    document.documentElement.classList.add('is-native');
    try {
      await StatusBar.setOverlaysWebView({ overlay: true });
      await StatusBar.setStyle({ style: Style.Dark });
      await WaterHaptics.setSystemPhaseColors(PHASE_THEMES.focus);
    } catch {
      // Ignorar si el plugin no está disponible en este entorno
    }
  }

  return { alwaysOnTop };
}

export function applyPhaseTheme(phase: PhaseType): void {
  const theme = PHASE_THEMES[phase];
  const meta = document.getElementById('theme-color-meta');
  if (meta) {
    meta.setAttribute('content', theme.backgroundColor);
  }

  if (isElectron() && window.electronAPI) {
    window.electronAPI.setPhaseTheme(theme);
    return;
  }

  if (isCapacitorNative()) {
    void WaterHaptics.setSystemPhaseColors(theme).catch(() => undefined);
    void StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
  }
}

export function hapticDropletStart(enabled = true): void {
  if (!enabled || !isCapacitorNative()) return;
  void WaterHaptics.dropletStart().catch(() => {
    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
  });
}

export function hapticDropletPause(enabled = true): void {
  if (!enabled || !isCapacitorNative()) return;
  void WaterHaptics.dropletPause().catch(() => {
    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
  });
}

export function hapticTap(enabled = true): void {
  if (!enabled || !isCapacitorNative()) return;
  void WaterHaptics.tap().catch(() => {
    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
  });
}

export function hapticPhaseSwitch(enabled = true): void {
  if (!enabled || !isCapacitorNative()) return;
  void WaterHaptics.phaseSwitch().catch(() => {
    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
  });
}

export function hapticPhaseComplete(enabled = true): void {
  if (!enabled || !isCapacitorNative()) return;
  void WaterHaptics.phaseComplete().catch(() => {
    void Haptics.notification({ type: NotificationType.Success }).catch(() => undefined);
  });
}

export function hapticAlarmWaterDrops(enabled = true, completionKey = ''): void {
  if (!enabled || !isCapacitorNative()) return;
  void WaterHaptics.alarmWaterDrops({ completionKey }).catch(() => {
    void Haptics.notification({ type: NotificationType.Success }).catch(() => undefined);
  });
}

export function hapticPhaseChange(enabled = true): void {
  hapticPhaseSwitch(enabled);
}

export async function toggleAlwaysOnTop(): Promise<boolean> {
  if (!isElectron() || !window.electronAPI) {
    return false;
  }
  return window.electronAPI.toggleAlwaysOnTop();
}

export async function ensureNotificationPermission(): Promise<boolean> {
  if (isElectron()) {
    return true;
  }

  if (isCapacitorNative()) {
    try {
      const current = await TimerNotification.checkPermissions();
      if (current.notifications === 'granted') {
        return true;
      }
      const requested = await TimerNotification.requestPermissions();
      return requested.notifications === 'granted';
    } catch {
      return false;
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    if (Notification.permission === 'granted') {
      return true;
    }
    if (Notification.permission === 'default') {
      try {
        const result = await Notification.requestPermission();
        return result === 'granted';
      } catch {
        return false;
      }
    }
  }

  return false;
}

export function syncTimerNotification(payload: TimerNotificationPayload): void {
  if (isElectron() && window.electronAPI) {
    window.electronAPI.syncTimerState(payload);
    return;
  }

  if (isCapacitorNative()) {
    void TimerNotification.updateTimer(payload).catch(() => undefined);
  }
}

export function notifyPhaseComplete(payload: PhaseCompleteNotificationPayload): void {
  if (isElectron() && window.electronAPI) {
    window.electronAPI.notifyPhaseComplete(payload);
    return;
  }

  if (isCapacitorNative()) {
    void TimerNotification.showPhaseComplete(payload).catch(() => undefined);
    return;
  }

  if (
    payload.notificationsEnabled &&
    typeof window !== 'undefined' &&
    'Notification' in window &&
    Notification.permission === 'granted'
  ) {
    const title =
      payload.completedPhase === 'focus'
        ? `¡${payload.completedLabel} completado!`
        : payload.completedPhase === 'shortBreak'
          ? '¡Descanso corto terminado!'
          : '¡Descanso largo terminado!';
    const body = `Siguiente: ${payload.nextLabel} (${payload.nextFormattedTime})${payload.autoAdvance ? ' · En curso' : ''}`;
    try {
      new Notification(title, {
        body,
        silent: !payload.soundEnabled,
      });
    } catch {
      // Ignorar si el navegador restringe notificaciones
    }
  }
}

export function clearTimerNotification(): void {
  if (isElectron() && window.electronAPI) {
    window.electronAPI.clearTimerNotification();
    return;
  }

  if (isCapacitorNative()) {
    void TimerNotification.clearTimer().catch(() => undefined);
  }
}

export function playNativeAlarm(options: {
  repeat: boolean;
  maxRepeats: number;
  volume: number;
  vibrate: boolean;
  soundProfile: SoundProfileId;
  completionKey: string;
}): void {
  if (!isCapacitorNative()) {
    return;
  }
  void TimerNotification.playAlarm(options).catch(() => undefined);
}

export function stopNativeAlarm(): void {
  if (!isCapacitorNative()) {
    return;
  }
  void TimerNotification.stopAlarm().catch(() => undefined);
}

export function setNativeAlarmVolume(volume: number): void {
  if (!isCapacitorNative()) {
    return;
  }
  void TimerNotification.setAlarmVolume({ volume }).catch(() => undefined);
}

export function subscribeTimerRemoteActions(
  handler: (action: TimerRemoteAction) => void,
): void {
  if (isElectron() && window.electronAPI) {
    window.electronAPI.onTimerAction(handler);
    return;
  }

  if (isCapacitorNative()) {
    void TimerNotification.addListener('timerAction', (ev) => {
      if (
        ev?.action === 'toggle' ||
        ev?.action === 'next' ||
        ev?.action === 'reset' ||
        ev?.action === 'stopAlarm'
      ) {
        handler(ev.action);
      }
    }).catch(() => undefined);
  }
}

export function getPlatformName(): 'android' | 'electron' | 'web' {
  if (isCapacitorNative()) return 'android';
  if (isElectron()) return 'electron';
  return 'web';
}

export async function getNativeDiagnosticReport(): Promise<string> {
  if (isCapacitorNative()) {
    try {
      const res = await Diagnostics.getNativeLogs();
      return res?.report ?? '';
    } catch (err) {
      return `(error leyendo logs nativos Android: ${err instanceof Error ? err.message : String(err)})`;
    }
  }

  if (isElectron() && window.electronAPI?.getMainLogs) {
    try {
      const res = await window.electronAPI.getMainLogs();
      return res?.report ?? '';
    } catch (err) {
      return `(error leyendo logs de Electron: ${err instanceof Error ? err.message : String(err)})`;
    }
  }

  return '';
}

export async function exportDiagnosticFile(
  filename: string,
  content: string,
): Promise<{
  exported: boolean;
  canceled?: boolean;
  method: 'android-share' | 'electron-save' | 'web-download';
}> {
  if (isCapacitorNative()) {
    const res = await Diagnostics.exportLogs({ filename, content });
    return { exported: Boolean(res?.exported), method: 'android-share' };
  }

  if (isElectron() && window.electronAPI?.exportLogs) {
    const res = await window.electronAPI.exportLogs({ filename, content });
    return {
      exported: Boolean(res?.exported),
      canceled: Boolean(res?.canceled),
      method: 'electron-save',
    };
  }

  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { exported: true, method: 'web-download' };
}

let webWakeLockSentinel: WakeLockSentinel | null = null;

export function setNativeAodMode(options: {
  active: boolean;
  keepScreenOn: boolean;
  phase: PhaseType;
}): void {
  const theme = PHASE_THEMES[options.phase];
  const meta = document.getElementById('theme-color-meta');
  if (meta) {
    meta.setAttribute('content', options.active ? '#000000' : theme.backgroundColor);
  }

  if (isCapacitorNative()) {
    void WaterHaptics.setAodMode({
      active: options.active,
      keepScreenOn: options.keepScreenOn,
      backgroundColor: theme.backgroundColor,
    }).catch(() => undefined);
    return;
  }

  if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
    if (options.active && options.keepScreenOn) {
      if (!webWakeLockSentinel || webWakeLockSentinel.released) {
        void navigator.wakeLock
          .request('screen')
          .then((sentinel) => {
            webWakeLockSentinel = sentinel;
            sentinel.addEventListener('release', () => {
              if (webWakeLockSentinel === sentinel) {
                webWakeLockSentinel = null;
              }
            });
          })
          .catch(() => undefined);
      }
    } else if (webWakeLockSentinel) {
      const current = webWakeLockSentinel;
      webWakeLockSentinel = null;
      void current.release().catch(() => undefined);
    }
  }
}

export interface NativeAodEvent {
  type: 'lockEnter' | 'lockExit' | 'light';
  opacity?: number;
  lux?: number;
  brightness?: number;
}

export function syncNativeAodConfig(options: {
  enabled: boolean;
  lockScreenAod: boolean;
}): void {
  if (!isCapacitorNative()) {
    return;
  }
  void WaterHaptics.setAodConfig(options).catch(() => undefined);
}

export function subscribeNativeAodEvents(
  handler: (event: NativeAodEvent) => void,
): void {
  if (!isCapacitorNative()) {
    return;
  }
  void WaterHaptics.addListener('aodEvent', (ev) => {
    if (ev?.type === 'lockEnter' || ev?.type === 'lockExit') {
      handler({ type: ev.type });
      return;
    }
    if (ev?.type === 'light') {
      handler({
        type: 'light',
        opacity: typeof ev.opacity === 'number' ? ev.opacity : undefined,
        lux: typeof ev.lux === 'number' ? ev.lux : undefined,
        brightness: typeof ev.brightness === 'number' ? ev.brightness : undefined,
      });
    }
  }).catch(() => undefined);
}
