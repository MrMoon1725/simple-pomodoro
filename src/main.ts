import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import './styles.css';

import {
  playPauseSound,
  playPhaseComplete,
  playPhaseTransitionSound,
  playResetSound,
  playStartSound,
  setSoundVolume,
  unlockAudio,
} from './audio';
import { FluidOrbController } from './fluidOrb';
import {
  DURATION_LIMITS,
  PomodoroEngine,
  clampDuration,
  formatTime,
  loadSettings,
  saveSettings,
  type PhaseType,
  type PomodoroSettings,
  type PomodoroSnapshot,
} from './pomodoro';
import {
  applyPhaseTheme,
  clearTimerNotification,
  ensureNotificationPermission,
  hapticDropletPause,
  hapticDropletStart,
  hapticPhaseComplete,
  hapticPhaseSwitch,
  hapticTap,
  initPlatform,
  isCapacitorNative,
  isElectron,
  notifyPhaseComplete,
  subscribeTimerRemoteActions,
  syncTimerNotification,
  toggleAlwaysOnTop,
  type TimerNotificationPayload,
} from './platform';

function getEl<T extends HTMLElement | SVGElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Elemento requerido no encontrado: #${id}`);
  }
  return el as unknown as T;
}

const PHASE_CAPTIONS: Record<PhaseType, string> = {
  focus: 'Sesión de enfoque',
  shortBreak: 'Pausa breve',
  longBreak: 'Tiempo para desconectar',
};

const root = document.documentElement;
const phasePill = getEl<HTMLElement>('phase-pill');
const phaseCaption = getEl<HTMLElement>('phase-caption');
const orbStage = getEl<HTMLElement>('orb-stage');
const orbTrack = getEl<SVGPathElement>('orb-track');
const orbActive = getEl<SVGPathElement>('orb-active');
const timerDisplay = getEl<HTMLElement>('timer-display');

const btnReset = getEl<HTMLButtonElement>('btn-reset');
const btnDownload = getEl<HTMLButtonElement>('btn-download');
const btnSound = getEl<HTMLButtonElement>('btn-sound');
const iconSoundOn = getEl<SVGElement>('icon-sound-on');
const iconSoundOff = getEl<SVGElement>('icon-sound-off');
const btnPin = getEl<HTMLButtonElement>('btn-pin');
const btnSettings = getEl<HTMLButtonElement>('btn-settings');

const toggleRippleWrap = getEl<HTMLElement>('toggle-ripple-wrap');
const btnToggle = getEl<HTMLButtonElement>('btn-toggle');
const btnToggleLabel = getEl<HTMLElement>('btn-toggle-label');
const iconPlay = getEl<SVGElement>('icon-play');
const iconPause = getEl<SVGElement>('icon-pause');
const btnNext = getEl<HTMLButtonElement>('btn-next');

const segmentButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>('#segment-markers .segment-btn'),
);

const downloadDialog = getEl<HTMLDialogElement>('download-dialog');
const btnCloseDownload = getEl<HTMLButtonElement>('btn-close-download');

const settingsDialog = getEl<HTMLDialogElement>('settings-dialog');
const btnCloseSettings = getEl<HTMLButtonElement>('btn-close-settings');
const btnDoneSettings = getEl<HTMLButtonElement>('btn-done-settings');
const presetButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>('.preset-pill'),
);
const inputFocus = getEl<HTMLInputElement>('input-focus');
const inputShort = getEl<HTMLInputElement>('input-short');
const inputLong = getEl<HTMLInputElement>('input-long');
const stepperButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>('.stepper-btn'),
);
const toggleAutoAdvance = getEl<HTMLButtonElement>('toggle-autoadvance');
const toggleSound = getEl<HTMLButtonElement>('toggle-sound');
const volumeRow = getEl<HTMLElement>('volume-row');
const inputVolume = getEl<HTMLInputElement>('input-volume');
const volumeValue = getEl<HTMLElement>('volume-value');
const toggleNotifications = getEl<HTMLButtonElement>('toggle-notifications');
const toggleHaptics = getEl<HTMLButtonElement>('toggle-haptics');

const engine = new PomodoroEngine(loadSettings());
const fluidOrb = new FluidOrbController(orbStage, orbTrack, orbActive);

let backgroundInterval: number | null = null;
let lastRenderedTitle = '';
let lastAppliedPhase: PhaseType | null = null;
let lastElectronSyncKey = '';
let lastNativeSyncKey = '';
let hasRequestedNotificationPermission = false;

function restartButtonWave(mode: 'pulse-start' | 'pulse-pause'): void {
  toggleRippleWrap.classList.remove('pulse-start', 'pulse-pause');
  void toggleRippleWrap.getBoundingClientRect();
  toggleRippleWrap.classList.add(mode);
}

function buildTimerNotificationPayload(
  snap: PomodoroSnapshot,
  formatted: string,
): TimerNotificationPayload {
  const settings = engine.getSettings();
  const next = engine.getNextStep();
  const isAtStart = !snap.isRunning && snap.remainingMs >= snap.totalMs - 250;

  return {
    phase: snap.step.type,
    phaseLabel: snap.step.label,
    formattedTime: formatted,
    remainingMs: snap.remainingMs,
    totalMs: snap.totalMs,
    endTimestamp: snap.endTimestamp,
    isRunning: snap.isRunning,
    isAtStart,
    progress: snap.progress,
    soundEnabled: settings.soundEnabled,
    notificationsEnabled: settings.notificationsEnabled,
    autoAdvance: settings.autoAdvance,
    nextLabel: next.step.label,
    nextFormattedTime: formatTime(next.durationMs),
  };
}

function syncNotification(snap: PomodoroSnapshot, formatted: string, force = false): void {
  const settings = engine.getSettings();
  const isAtStart = !snap.isRunning && snap.remainingMs >= snap.totalMs - 250;

  if (isElectron()) {
    const key = `${snap.stepIndex}|${formatted}|${snap.isRunning}|${isAtStart}|${settings.notificationsEnabled}|${settings.soundEnabled}|${settings.autoAdvance}`;
    if (force || key !== lastElectronSyncKey) {
      lastElectronSyncKey = key;
      syncTimerNotification(buildTimerNotificationPayload(snap, formatted));
    }
    return;
  }

  if (isCapacitorNative()) {
    const timeToken = snap.isRunning
      ? String(snap.endTimestamp ?? '')
      : String(Math.ceil(snap.remainingMs / 1000));
    const key = `${snap.stepIndex}|${snap.isRunning}|${isAtStart}|${timeToken}|${settings.notificationsEnabled}|${settings.soundEnabled}|${settings.autoAdvance}`;
    if (force || key !== lastNativeSyncKey) {
      lastNativeSyncKey = key;
      syncTimerNotification(buildTimerNotificationPayload(snap, formatted));
    }
  }
}

function updateBackgroundInterval(isRunning: boolean): void {
  if (isRunning && backgroundInterval === null) {
    backgroundInterval = window.setInterval(() => {
      syncFrame();
    }, 250);
  } else if (!isRunning && backgroundInterval !== null) {
    window.clearInterval(backgroundInterval);
    backgroundInterval = null;
  }
}

function setHidden(el: Element, isHidden: boolean): void {
  el.toggleAttribute('hidden', isHidden);
}

function render(): void {
  const snap = engine.getSnapshot();
  const formatted = formatTime(snap.remainingMs);

  root.setAttribute('data-phase', snap.step.type);
  phasePill.textContent = snap.step.label;
  phaseCaption.textContent = PHASE_CAPTIONS[snap.step.type];
  timerDisplay.textContent = formatted;

  if (snap.step.type !== lastAppliedPhase) {
    lastAppliedPhase = snap.step.type;
    applyPhaseTheme(snap.step.type);
  }

  btnToggleLabel.textContent = snap.isRunning ? 'Pausar' : 'Iniciar';
  setHidden(iconPlay, snap.isRunning);
  setHidden(iconPause, !snap.isRunning);
  btnToggle.setAttribute('aria-pressed', String(snap.isRunning));
  toggleRippleWrap.classList.toggle('is-running', snap.isRunning);

  for (const btn of segmentButtons) {
    const blockNum = Number(btn.dataset.block);
    const state = snap.segmentStates[blockNum - 1] ?? 'pending';
    btn.dataset.state = state;
    if (state === 'active') {
      btn.setAttribute('aria-current', 'step');
    } else {
      btn.removeAttribute('aria-current');
    }
  }

  fluidOrb.setState(snap.progress, snap.isRunning);
  updateBackgroundInterval(snap.isRunning);

  const nextTitle = `${formatted} · ${snap.step.label} — Simple Pomodoro`;
  if (nextTitle !== lastRenderedTitle) {
    document.title = nextTitle;
    lastRenderedTitle = nextTitle;
  }

  syncNotification(snap, formatted);
}

function renderSoundState(enabled: boolean): void {
  btnSound.setAttribute('aria-pressed', String(enabled));
  btnSound.setAttribute('aria-label', enabled ? 'Desactivar sonido' : 'Activar sonido');
  btnSound.title = enabled ? 'Sonido activado' : 'Sonido desactivado';
  setHidden(iconSoundOn, !enabled);
  setHidden(iconSoundOff, enabled);
  toggleSound.setAttribute('aria-checked', String(enabled));
}

function renderSettingsControls(settings: PomodoroSettings): void {
  inputFocus.value = String(settings.focusMinutes);
  inputShort.value = String(settings.shortBreakMinutes);
  inputLong.value = String(settings.longBreakMinutes);
  toggleAutoAdvance.setAttribute('aria-checked', String(settings.autoAdvance));
  toggleNotifications.setAttribute('aria-checked', String(settings.notificationsEnabled));
  toggleHaptics.setAttribute('aria-checked', String(settings.hapticsEnabled));
  renderSoundState(settings.soundEnabled);
  inputVolume.value = String(settings.soundVolume);
  volumeValue.textContent = `${settings.soundVolume}%`;
  inputVolume.style.setProperty('--volume-pct', `${settings.soundVolume}%`);
  volumeRow.classList.toggle('is-muted', !settings.soundEnabled || settings.soundVolume === 0);

  for (const btn of presetButtons) {
    const f = Number(btn.dataset.focus);
    const s = Number(btn.dataset.short);
    const l = Number(btn.dataset.long);
    const matches =
      f === settings.focusMinutes &&
      s === settings.shortBreakMinutes &&
      l === settings.longBreakMinutes;
    btn.classList.toggle('is-active', matches);
    btn.setAttribute('aria-pressed', String(matches));
  }
}

function applySettings(partial: Partial<PomodoroSettings>): void {
  const updated = engine.updateSettings(partial);
  saveSettings(updated);
  setSoundVolume(updated.soundVolume);
  renderSettingsControls(updated);
  render();
}

function syncFrame(): void {
  const result = engine.tick(Date.now());
  if (result.completed && result.completedPhase) {
    const settings = engine.getSettings();
    if (settings.soundEnabled) {
      playPhaseComplete(result.completedPhase, result.newStep.type);
    }
    hapticPhaseComplete(settings.hapticsEnabled);
    notifyPhaseComplete({
      completedPhase: result.completedPhase,
      completedLabel: result.completedLabel ?? result.completedPhase,
      nextPhase: result.newStep.type,
      nextLabel: result.newStep.label,
      nextFormattedTime: formatTime(engine.getDurationMs(result.newStep.type)),
      autoAdvance: settings.autoAdvance,
      soundEnabled: settings.soundEnabled,
      notificationsEnabled: settings.notificationsEnabled,
      completionKey: String(result.completedEndTimestamp ?? Date.now()),
    });
  }
  render();
}

fluidOrb.setFrameCallback(() => {
  syncFrame();
});

function handleToggle(): void {
  unlockAudio();
  const settings = engine.getSettings();
  const wasRunning = engine.getSnapshot().isRunning;
  engine.toggle(Date.now());

  if (!wasRunning) {
    if (settings.soundEnabled) {
      playStartSound();
    }
    hapticDropletStart(settings.hapticsEnabled);
    fluidOrb.triggerStartPulse();
    restartButtonWave('pulse-start');
  } else {
    if (settings.soundEnabled) {
      playPauseSound();
    }
    hapticDropletPause(settings.hapticsEnabled);
    fluidOrb.triggerPausePulse();
    restartButtonWave('pulse-pause');
  }

  render();

  if (!wasRunning && settings.notificationsEnabled && !hasRequestedNotificationPermission) {
    hasRequestedNotificationPermission = true;
    void ensureNotificationPermission().then((granted) => {
      if (granted) {
        const snap = engine.getSnapshot();
        syncNotification(snap, formatTime(snap.remainingMs), true);
      }
    });
  }
}

function handleNextPhase(): void {
  unlockAudio();
  const settings = engine.getSettings();
  hapticPhaseSwitch(settings.hapticsEnabled);
  engine.nextPhase(Date.now(), false);
  if (settings.soundEnabled) {
    playPhaseTransitionSound(engine.getSnapshot().step.type);
  }
  fluidOrb.triggerStartPulse();
  render();
}

function handleReset(): void {
  unlockAudio();
  const settings = engine.getSettings();
  if (settings.soundEnabled) {
    playResetSound();
  }
  hapticDropletPause(settings.hapticsEnabled);
  engine.resetPhase();
  fluidOrb.triggerPausePulse();
  render();
}

function handleToggleSound(): void {
  unlockAudio();
  hapticTap(engine.getSettings().hapticsEnabled);
  const current = engine.getSettings();
  applySettings({ soundEnabled: !current.soundEnabled });
}

function openSettings(): void {
  renderSettingsControls(engine.getSettings());
  if (!settingsDialog.open) {
    settingsDialog.showModal();
  }
}

function closeSettings(): void {
  if (settingsDialog.open) {
    settingsDialog.close();
  }
}

function readDurationInput(
  input: HTMLInputElement,
  key: keyof typeof DURATION_LIMITS,
): void {
  const limits = DURATION_LIMITS[key];
  const fallback = engine.getSettings()[key];
  const clamped = clampDuration(input.value, limits.min, limits.max, fallback);
  input.value = String(clamped);
  applySettings({ [key]: clamped });
}

btnToggle.addEventListener('click', handleToggle);
btnNext.addEventListener('click', handleNextPhase);
btnReset.addEventListener('click', handleReset);
btnSound.addEventListener('click', handleToggleSound);
btnSettings.addEventListener('click', () => {
  hapticTap(engine.getSettings().hapticsEnabled);
  openSettings();
});

btnPin.addEventListener('click', async () => {
  hapticTap(engine.getSettings().hapticsEnabled);
  const pinned = await toggleAlwaysOnTop();
  btnPin.setAttribute('aria-pressed', String(pinned));
  btnPin.title = pinned ? 'Quitar siempre visible' : 'Siempre visible';
});

for (const btn of segmentButtons) {
  btn.addEventListener('click', () => {
    const block = Number(btn.dataset.block) as 1 | 2 | 3 | 4;
    if (block < 1 || block > 4) return;
    unlockAudio();
    const settings = engine.getSettings();
    hapticPhaseSwitch(settings.hapticsEnabled);
    engine.jumpToFocusBlock(block);
    if (settings.soundEnabled) {
      playPhaseTransitionSound(engine.getSnapshot().step.type);
    }
    render();
  });
}

btnDownload.addEventListener('click', () => {
  hapticTap(engine.getSettings().hapticsEnabled);
  if (!downloadDialog.open) {
    downloadDialog.showModal();
  }
});

btnCloseDownload.addEventListener('click', () => {
  if (downloadDialog.open) {
    downloadDialog.close();
  }
});

downloadDialog.addEventListener('click', (event) => {
  if (event.target === downloadDialog) {
    downloadDialog.close();
  }
});

btnCloseSettings.addEventListener('click', closeSettings);
btnDoneSettings.addEventListener('click', closeSettings);

settingsDialog.addEventListener('click', (event) => {
  if (event.target === settingsDialog) {
    closeSettings();
  }
});

for (const btn of presetButtons) {
  btn.addEventListener('click', () => {
    hapticTap(engine.getSettings().hapticsEnabled);
    applySettings({
      focusMinutes: Number(btn.dataset.focus),
      shortBreakMinutes: Number(btn.dataset.short),
      longBreakMinutes: Number(btn.dataset.long),
    });
  });
}

inputFocus.addEventListener('change', () => readDurationInput(inputFocus, 'focusMinutes'));
inputShort.addEventListener('change', () => readDurationInput(inputShort, 'shortBreakMinutes'));
inputLong.addEventListener('change', () => readDurationInput(inputLong, 'longBreakMinutes'));

for (const btn of stepperButtons) {
  btn.addEventListener('click', () => {
    const targetId = btn.dataset.stepTarget;
    const delta = Number(btn.dataset.stepDelta || 0);
    if (!targetId || !delta) return;
    hapticTap(engine.getSettings().hapticsEnabled);

    if (targetId === 'input-focus') {
      const next = clampDuration(
        engine.getSettings().focusMinutes + delta,
        DURATION_LIMITS.focusMinutes.min,
        DURATION_LIMITS.focusMinutes.max,
        25,
      );
      applySettings({ focusMinutes: next });
    } else if (targetId === 'input-short') {
      const next = clampDuration(
        engine.getSettings().shortBreakMinutes + delta,
        DURATION_LIMITS.shortBreakMinutes.min,
        DURATION_LIMITS.shortBreakMinutes.max,
        5,
      );
      applySettings({ shortBreakMinutes: next });
    } else if (targetId === 'input-long') {
      const next = clampDuration(
        engine.getSettings().longBreakMinutes + delta,
        DURATION_LIMITS.longBreakMinutes.min,
        DURATION_LIMITS.longBreakMinutes.max,
        15,
      );
      applySettings({ longBreakMinutes: next });
    }
  });
}

toggleAutoAdvance.addEventListener('click', () => {
  hapticTap(engine.getSettings().hapticsEnabled);
  applySettings({ autoAdvance: !engine.getSettings().autoAdvance });
});

toggleSound.addEventListener('click', () => {
  unlockAudio();
  hapticTap(engine.getSettings().hapticsEnabled);
  applySettings({ soundEnabled: !engine.getSettings().soundEnabled });
});

inputVolume.addEventListener('input', () => {
  const val = clampDuration(inputVolume.value, 0, 100, 85);
  setSoundVolume(val);
  applySettings({
    soundVolume: val,
    ...(val > 0 && !engine.getSettings().soundEnabled ? { soundEnabled: true } : {}),
  });
});

inputVolume.addEventListener('change', () => {
  const val = Number(inputVolume.value);
  if (val > 0 && engine.getSettings().soundEnabled) {
    unlockAudio();
    playStartSound();
  }
});

toggleNotifications.addEventListener('click', () => {
  hapticTap(engine.getSettings().hapticsEnabled);
  const nextEnabled = !engine.getSettings().notificationsEnabled;
  applySettings({ notificationsEnabled: nextEnabled });
  if (nextEnabled) {
    hasRequestedNotificationPermission = true;
    void ensureNotificationPermission().then((granted) => {
      if (granted) {
        const snap = engine.getSnapshot();
        syncNotification(snap, formatTime(snap.remainingMs), true);
      }
    });
  } else {
    clearTimerNotification();
  }
});

toggleHaptics.addEventListener('click', () => {
  const nextEnabled = !engine.getSettings().hapticsEnabled;
  applySettings({ hapticsEnabled: nextEnabled });
  if (nextEnabled) {
    hapticDropletStart(true);
  }
});

// Re-sincronizar inmediatamente al regresar desde segundo plano
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    syncFrame();
  }
});

// Atajos de teclado (Espacio, N, R, ,)
document.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return;
  }

  const target = event.target as HTMLElement | null;
  const isTypingField =
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target?.isContentEditable === true;

  if (isTypingField) {
    return;
  }

  if (settingsDialog.open || downloadDialog.open) {
    if (settingsDialog.open && event.key === ',') {
      event.preventDefault();
      closeSettings();
    }
    return;
  }

  if (event.code === 'Space') {
    if (target instanceof HTMLButtonElement) {
      return;
    }
    event.preventDefault();
    handleToggle();
    return;
  }

  const lower = event.key.toLowerCase();
  if (lower === 'n') {
    event.preventDefault();
    handleNextPhase();
  } else if (lower === 'r') {
    event.preventDefault();
    handleReset();
  } else if (event.key === ',') {
    event.preventDefault();
    openSettings();
  }
});

async function bootstrap(): Promise<void> {
  const { alwaysOnTop } = await initPlatform();

  btnDownload.hidden = isElectron() || isCapacitorNative();

  if (isElectron()) {
    btnPin.hidden = false;
    btnPin.setAttribute('aria-pressed', String(alwaysOnTop));
    btnPin.title = alwaysOnTop ? 'Quitar siempre visible' : 'Siempre visible';
  } else {
    btnPin.hidden = true;
  }

  subscribeTimerRemoteActions((action) => {
    if (action === 'toggle') {
      handleToggle();
    } else if (action === 'next') {
      handleNextPhase();
    } else if (action === 'reset') {
      handleReset();
    }
  });

  setSoundVolume(engine.getSettings().soundVolume);
  renderSettingsControls(engine.getSettings());
  render();
}

void bootstrap();
