import '@fontsource/plus-jakarta-sans/300.css';
import '@fontsource/plus-jakarta-sans/400.css';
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
  setSoundProfile,
  setSoundVolume,
  stopAlarmAudio,
  unlockAudio,
} from './audio';
import { FluidOrbController } from './fluidOrb';
import {
  clearHistory,
  computeHistoryStats,
  flushPendingHistory,
  formatClockPair,
  formatDurationCompact,
  formatHistoryTimestamp,
  loadHistory,
  recordHistoryEntry,
  type HistoryEntry,
  type HistoryOutcome,
} from './history';
import {
  DURATION_LIMITS,
  PomodoroEngine,
  clampDuration,
  formatTime,
  loadSettings,
  saveSettings,
  type AodTimeoutSeconds,
  type PhaseType,
  type PomodoroSettings,
  type PomodoroSnapshot,
  type SoundProfileId,
} from './pomodoro';
import {
  buildDiagnosticReport,
  getLogFilename,
  initLogger,
  logError,
  logEvent,
} from './logger';
import {
  applyPhaseTheme,
  clearTimerNotification,
  ensureNotificationPermission,
  exportDiagnosticFile,
  getNativeDiagnosticReport,
  getPlatformName,
  hapticAlarmWaterDrops,
  hapticDropletPause,
  hapticDropletStart,
  hapticPhaseSwitch,
  hapticTap,
  initPlatform,
  isCapacitorNative,
  isElectron,
  isMobileTouchEnvironment,
  notifyPhaseComplete,
  playNativeAlarm,
  setNativeAlarmVolume,
  setNativeAodMode,
  stopNativeAlarm,
  subscribeNativeAodEvents,
  subscribeTimerRemoteActions,
  syncNativeAodConfig,
  syncTimerNotification,
  toggleAlwaysOnTop,
  type TimerNotificationPayload,
} from './platform';

const APP_VERSION = '3.2.0';
initLogger(APP_VERSION, getPlatformName());

function getEl<T extends HTMLElement | SVGElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Elemento requerido no encontrado: #${id}`);
  }
  return el as unknown as T;
}

const root = document.documentElement;
const phasePill = getEl<HTMLElement>('phase-pill');
const orbStage = getEl<HTMLElement>('orb-stage');
const orbCanvas = getEl<HTMLCanvasElement>('orb-canvas');
const timerDisplay = getEl<HTMLElement>('timer-display');
const alarmRippleWrap = getEl<HTMLElement>('alarm-ripple-wrap');
const btnStopAlarm = getEl<HTMLButtonElement>('btn-stop-alarm');

const btnReset = getEl<HTMLButtonElement>('btn-reset');
const btnDownload = getEl<HTMLButtonElement>('btn-download');
const btnSound = getEl<HTMLButtonElement>('btn-sound');
const btnHistory = getEl<HTMLButtonElement>('btn-history');
const historyRippleWrap = getEl<HTMLElement>('history-ripple-wrap');
const iconSoundOn = getEl<SVGElement>('icon-sound-on');
const iconSoundOff = getEl<SVGElement>('icon-sound-off');
const btnPin = getEl<HTMLButtonElement>('btn-pin');
const settingsRippleWrap = getEl<HTMLElement>('settings-ripple-wrap');
const btnSettings = getEl<HTMLButtonElement>('btn-settings');

const toggleRippleWrap = getEl<HTMLElement>('toggle-ripple-wrap');
const btnToggle = getEl<HTMLButtonElement>('btn-toggle');
const iconPlay = getEl<SVGElement>('icon-play');
const iconPause = getEl<SVGElement>('icon-pause');
const btnNext = getEl<HTMLButtonElement>('btn-next');

const segmentMarkersEl = getEl<HTMLElement>('segment-markers');
const btnResetCycle = getEl<HTMLButtonElement>('btn-reset-cycle');

const historyDialog = getEl<HTMLDialogElement>('history-dialog');
const btnCloseHistory = getEl<HTMLButtonElement>('btn-close-history');
const btnDoneHistory = getEl<HTMLButtonElement>('btn-done-history');
const btnClearHistory = getEl<HTMLButtonElement>('btn-clear-history');
const historyStageDot = getEl<HTMLElement>('history-stage-dot');
const historyStageLabel = getEl<HTMLElement>('history-stage-label');
const historyStageMeta = getEl<HTMLElement>('history-stage-meta');
const statFocusMinutes = getEl<HTMLElement>('stat-focus-minutes');
const statBreakMinutes = getEl<HTMLElement>('stat-break-minutes');
const statSkippedCount = getEl<HTMLElement>('stat-skipped-count');
const historyList = getEl<HTMLElement>('history-list');
const historyEmpty = getEl<HTMLElement>('history-empty');
const historyFilterButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>('.history-filter-pill'),
);

const downloadDialog = getEl<HTMLDialogElement>('download-dialog');
const btnCloseDownload = getEl<HTMLButtonElement>('btn-close-download');

const settingsDialog = getEl<HTMLDialogElement>('settings-dialog');
const settingsPanelsContainer = getEl<HTMLElement>('settings-panels');
const settingsTabButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>('.settings-tab'),
);
const settingsPanels = Array.from(
  document.querySelectorAll<HTMLElement>('.settings-panel'),
);
const btnCloseSettings = getEl<HTMLButtonElement>('btn-close-settings');
const btnDoneSettings = getEl<HTMLButtonElement>('btn-done-settings');
const presetButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>('.preset-pill'),
);
const inputFocus = getEl<HTMLInputElement>('input-focus');
const inputShort = getEl<HTMLInputElement>('input-short');
const inputLong = getEl<HTMLInputElement>('input-long');
const inputSessions = getEl<HTMLInputElement>('input-sessions');
const stepperButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>('.stepper-btn'),
);
const toggleAutoAdvance = getEl<HTMLButtonElement>('toggle-autoadvance');
const toggleSound = getEl<HTMLButtonElement>('toggle-sound');
const volumeRow = getEl<HTMLElement>('volume-row');
const inputVolume = getEl<HTMLInputElement>('input-volume');
const volumeValue = getEl<HTMLElement>('volume-value');
const soundProfileRow = getEl<HTMLElement>('sound-profile-row');
const soundProfileButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>('.sound-profile-pill'),
);
const repeatAlarmRow = getEl<HTMLElement>('repeat-alarm-row');
const toggleRepeatAlarm = getEl<HTMLButtonElement>('toggle-repeat-alarm');
const repeatAlarmHint = getEl<HTMLElement>('repeat-alarm-hint');
const repeatCountRow = getEl<HTMLElement>('repeat-count-row');
const inputAlarmRepeats = getEl<HTMLInputElement>('input-alarm-repeats');
const alarmRepeatStepButtons = stepperButtons.filter(
  (btn) => btn.dataset.stepTarget === 'input-alarm-repeats',
);
const toggleNotifications = getEl<HTMLButtonElement>('toggle-notifications');
const toggleHaptics = getEl<HTMLButtonElement>('toggle-haptics');
const toggleAlarmHaptics = getEl<HTMLButtonElement>('toggle-alarm-haptics');
const aodOverlay = getEl<HTMLElement>('aod-overlay');
const aodContent = getEl<HTMLElement>('aod-content');
const aodPhaseLabel = getEl<HTMLElement>('aod-phase-label');
const aodTimer = getEl<HTMLElement>('aod-timer');
const aodProgressFill = getEl<HTMLElement>('aod-progress-fill');
const aodStatusPill = getEl<HTMLElement>('aod-status-pill');
const aodHint = getEl<HTMLElement>('aod-hint');
const toggleGestureOnly = getEl<HTMLButtonElement>('toggle-gesture-only');
const toggleAod = getEl<HTMLButtonElement>('toggle-aod');
const aodLockRow = getEl<HTMLElement>('aod-lock-row');
const toggleAodLock = getEl<HTMLButtonElement>('toggle-aod-lock');
const aodTimeoutRow = getEl<HTMLElement>('aod-timeout-row');
const aodTimeoutButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>('.aod-timeout-pill'),
);
const btnPreviewAod = getEl<HTMLButtonElement>('btn-preview-aod');
const btnExportLogs = getEl<HTMLButtonElement>('btn-export-logs');
const btnCopyLogs = getEl<HTMLButtonElement>('btn-copy-logs');
const diagnosticsStatus = getEl<HTMLElement>('diagnostics-status');

const ambientTide = getEl<HTMLElement>('ambient-tide');
const tideWaveBack = getEl<HTMLCanvasElement>('tide-wave-back');
const tideWaveFront = getEl<HTMLCanvasElement>('tide-wave-front');
const tideWaveAlarmMid = getEl<HTMLCanvasElement>('tide-wave-alarm-mid');
const tideWaveAlarmFront = getEl<HTMLCanvasElement>('tide-wave-alarm-front');
const tideWaveBackCtx = tideWaveBack.getContext('2d');
const tideWaveFrontCtx = tideWaveFront.getContext('2d');
const tideWaveAlarmMidCtx = tideWaveAlarmMid.getContext('2d');
const tideWaveAlarmFrontCtx = tideWaveAlarmFront.getContext('2d');
const engine = new PomodoroEngine(loadSettings(isMobileTouchEnvironment()));
const fluidOrb = new FluidOrbController(orbStage, orbCanvas);

interface AlarmWavePalette {
  fill: [string, string, string];
  crest: string;
}

const TIDE_WAVE_PALETTES: Record<
  PhaseType,
  {
    back: [string, string, string];
    front: [string, string, string];
    alarmMid: AlarmWavePalette;
    alarmFront: AlarmWavePalette;
  }
> = {
  focus: {
    back: ['rgba(124, 232, 181, 0.39)', 'rgba(54, 178, 134, 0.26)', 'rgba(18, 92, 68, 0.66)'],
    front: ['rgba(124, 232, 181, 0.48)', 'rgba(54, 178, 134, 0.24)', 'rgba(18, 92, 68, 0.69)'],
    alarmMid: {
      fill: ['rgba(124, 232, 181, 0.42)', 'rgba(42, 152, 114, 0.34)', 'rgba(14, 74, 54, 0.72)'],
      crest: 'rgba(148, 245, 200, 0.44)',
    },
    alarmFront: {
      fill: ['rgba(124, 232, 181, 0.54)', 'rgba(54, 178, 134, 0.38)', 'rgba(12, 62, 46, 0.80)'],
      crest: 'rgba(182, 252, 218, 0.64)',
    },
  },
  shortBreak: {
    back: ['rgba(255, 136, 114, 0.36)', 'rgba(235, 96, 74, 0.24)', 'rgba(132, 42, 30, 0.64)'],
    front: ['rgba(255, 136, 114, 0.44)', 'rgba(235, 96, 74, 0.22)', 'rgba(132, 42, 30, 0.67)'],
    alarmMid: {
      fill: ['rgba(255, 136, 114, 0.40)', 'rgba(220, 84, 64, 0.32)', 'rgba(108, 32, 22, 0.72)'],
      crest: 'rgba(255, 168, 148, 0.42)',
    },
    alarmFront: {
      fill: ['rgba(255, 136, 114, 0.52)', 'rgba(235, 96, 74, 0.36)', 'rgba(92, 26, 18, 0.80)'],
      crest: 'rgba(255, 194, 178, 0.60)',
    },
  },
  longBreak: {
    back: ['rgba(200, 182, 255, 0.37)', 'rgba(154, 130, 238, 0.25)', 'rgba(78, 56, 152, 0.64)'],
    front: ['rgba(200, 182, 255, 0.46)', 'rgba(154, 130, 238, 0.23)', 'rgba(78, 56, 152, 0.67)'],
    alarmMid: {
      fill: ['rgba(200, 182, 255, 0.40)', 'rgba(142, 116, 226, 0.33)', 'rgba(64, 44, 132, 0.72)'],
      crest: 'rgba(220, 206, 255, 0.42)',
    },
    alarmFront: {
      fill: ['rgba(200, 182, 255, 0.52)', 'rgba(154, 130, 238, 0.37)', 'rgba(52, 36, 112, 0.80)'],
      crest: 'rgba(235, 226, 255, 0.62)',
    },
  },
};

const tideWaveCache: Partial<
  Record<
    PhaseType,
    {
      back: HTMLCanvasElement;
      front: HTMLCanvasElement;
      alarmMid: HTMLCanvasElement;
      alarmFront: HTMLCanvasElement;
    }
  >
> = {};

function drawTideWaveLayer(
  canvas: HTMLCanvasElement,
  colors: [string, string, string],
  midStop: number,
  blurPx: number,
  isBack: boolean,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }
  ctx.save();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.translate(0, 20);
  ctx.scale(1 / 3, 1 / 3);
  ctx.filter = `blur(${blurPx}px)`;

  const grad = ctx.createLinearGradient(0, 0, 0, 420);
  grad.addColorStop(0, colors[0]);
  grad.addColorStop(midStop, colors[1]);
  grad.addColorStop(1, colors[2]);
  ctx.fillStyle = grad;

  ctx.beginPath();
  if (isBack) {
    ctx.moveTo(-80, 150);
    ctx.lineTo(0, 150);
    ctx.bezierCurveTo(180, 82, 360, 210, 540, 148);
    ctx.bezierCurveTo(720, 86, 900, 214, 1080, 148);
    ctx.bezierCurveTo(1260, 82, 1350, 180, 1440, 150);
    ctx.lineTo(1520, 150);
  } else {
    ctx.moveTo(-80, 185);
    ctx.lineTo(0, 185);
    ctx.bezierCurveTo(200, 248, 400, 118, 600, 182);
    ctx.bezierCurveTo(800, 246, 1000, 122, 1200, 184);
    ctx.bezierCurveTo(1320, 220, 1390, 170, 1440, 185);
    ctx.lineTo(1520, 185);
  }
  ctx.lineTo(1520, 480);
  ctx.lineTo(-80, 480);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawAlarmTideWaveLayer(
  canvas: HTMLCanvasElement,
  palette: AlarmWavePalette,
  midStop: number,
  blurPx: number,
  isMid: boolean,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }
  const traceCrest = (): void => {
    if (isMid) {
      ctx.moveTo(-90, 162);
      ctx.lineTo(0, 162);
      ctx.bezierCurveTo(190, 96, 370, 226, 560, 158);
      ctx.bezierCurveTo(760, 90, 960, 224, 1160, 156);
      ctx.bezierCurveTo(1310, 108, 1385, 198, 1440, 162);
      ctx.lineTo(1530, 162);
    } else {
      ctx.moveTo(-90, 248);
      ctx.lineTo(0, 248);
      ctx.bezierCurveTo(210, 312, 410, 182, 620, 246);
      ctx.bezierCurveTo(830, 310, 1040, 184, 1240, 248);
      ctx.bezierCurveTo(1340, 280, 1400, 228, 1440, 248);
      ctx.lineTo(1530, 248);
    }
  };

  ctx.save();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.scale(1 / 3, 1 / 3);
  ctx.filter = `blur(${blurPx}px)`;

  const grad = ctx.createLinearGradient(0, isMid ? 96 : 182, 0, 660);
  grad.addColorStop(0, palette.fill[0]);
  grad.addColorStop(midStop, palette.fill[1]);
  grad.addColorStop(1, palette.fill[2]);
  ctx.fillStyle = grad;

  ctx.beginPath();
  traceCrest();
  ctx.lineTo(1530, 660);
  ctx.lineTo(-90, 660);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  traceCrest();
  ctx.lineWidth = isMid ? 6 : 8;
  ctx.lineCap = 'round';
  ctx.strokeStyle = palette.crest;
  ctx.stroke();

  ctx.restore();
}

function getOrCreateTideWavePair(phase: PhaseType): {
  back: HTMLCanvasElement;
  front: HTMLCanvasElement;
  alarmMid: HTMLCanvasElement;
  alarmFront: HTMLCanvasElement;
} {
  const existing = tideWaveCache[phase];
  if (existing) {
    return existing;
  }
  const back = document.createElement('canvas');
  back.width = tideWaveBack.width;
  back.height = tideWaveBack.height;
  const front = document.createElement('canvas');
  front.width = tideWaveFront.width;
  front.height = tideWaveFront.height;
  const alarmMid = document.createElement('canvas');
  alarmMid.width = tideWaveAlarmMid.width;
  alarmMid.height = tideWaveAlarmMid.height;
  const alarmFront = document.createElement('canvas');
  alarmFront.width = tideWaveAlarmFront.width;
  alarmFront.height = tideWaveAlarmFront.height;
  const palette = TIDE_WAVE_PALETTES[phase];
  drawTideWaveLayer(back, palette.back, 0.38, 6, true);
  drawTideWaveLayer(front, palette.front, 0.44, 4, false);
  drawAlarmTideWaveLayer(alarmMid, palette.alarmMid, 0.42, 7, true);
  drawAlarmTideWaveLayer(alarmFront, palette.alarmFront, 0.46, 4.5, false);
  const pair = { back, front, alarmMid, alarmFront };
  tideWaveCache[phase] = pair;
  return pair;
}

function drawTideWaveCanvases(phase: PhaseType): void {
  const pair = getOrCreateTideWavePair(phase);
  if (tideWaveBackCtx) {
    tideWaveBackCtx.clearRect(0, 0, tideWaveBack.width, tideWaveBack.height);
    tideWaveBackCtx.drawImage(pair.back, 0, 0);
  }
  if (tideWaveFrontCtx) {
    tideWaveFrontCtx.clearRect(0, 0, tideWaveFront.width, tideWaveFront.height);
    tideWaveFrontCtx.drawImage(pair.front, 0, 0);
  }
  if (tideWaveAlarmMidCtx) {
    tideWaveAlarmMidCtx.clearRect(0, 0, tideWaveAlarmMid.width, tideWaveAlarmMid.height);
    tideWaveAlarmMidCtx.drawImage(pair.alarmMid, 0, 0);
  }
  if (tideWaveAlarmFrontCtx) {
    tideWaveAlarmFrontCtx.clearRect(0, 0, tideWaveAlarmFront.width, tideWaveAlarmFront.height);
    tideWaveAlarmFrontCtx.drawImage(pair.alarmFront, 0, 0);
  }
}

function prewarmTideWaveCache(): void {
  const phases: PhaseType[] = ['focus', 'shortBreak', 'longBreak'];
  const warm = () => {
    for (const phase of phases) {
      getOrCreateTideWavePair(phase);
    }
  };
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(warm, { timeout: 600 });
  } else {
    window.setTimeout(warm, 250);
  }
}

const ALARM_REPEAT_INTERVAL_MS = 4000;
const AOD_SHIFT_INTERVAL_MS = 45_000;
const AOD_HINT_HIDE_MS = 5_000;
const AOD_PAUSE_KEEP_ON_MS = 900_000; // 15 min safety auto-release while paused

let tideMotionTimer: number | null = null;
let tideMotionRafId: number | null = null;
let lastRenderedTideBucket = -1;

function updateTideProgress(progress: number, force = false): void {
  const bucket = Math.round(Math.max(0, Math.min(1, progress)) * 200);
  if (force || bucket !== lastRenderedTideBucket) {
    lastRenderedTideBucket = bucket;
    ambientTide.style.setProperty('--tide-progress', (bucket / 200).toFixed(3));
  }
}

function triggerTideMotion(kind: 'is-tide-surge' | 'is-tide-recede'): void {
  if (tideMotionTimer !== null) {
    window.clearTimeout(tideMotionTimer);
    tideMotionTimer = null;
  }
  if (tideMotionRafId !== null) {
    window.cancelAnimationFrame(tideMotionRafId);
    tideMotionRafId = null;
  }
  ambientTide.classList.remove('is-tide-surge', 'is-tide-recede');
  tideMotionRafId = window.requestAnimationFrame(() => {
    tideMotionRafId = null;
    ambientTide.classList.add(kind);
    tideMotionTimer = window.setTimeout(() => {
      ambientTide.classList.remove('is-tide-surge', 'is-tide-recede');
      tideMotionTimer = null;
    }, 660);
  });
}

let isAlarmRinging = false;
let alarmRepeatCount = 0;
let alarmRepeatTimer: number | null = null;
let alarmEnterTimer: number | null = null;
let alarmDismissTimer: number | null = null;
let alarmRevealTimer: number | null = null;
let alarmVisualPulseTimer: number | null = null;
let alarmPulseClearTimer: number | null = null;
let alarmPulseRafId: number | null = null;
let alarmRecedeTimer: number | null = null;
let alarmBurstTimer: number | null = null;
let isAodActive = false;
let aodIdleTimer: number | null = null;
let aodShiftTimer: number | null = null;
let aodTickTimer: number | null = null;
let aodHintTimer: number | null = null;
let aodEnterAnimTimer: number | null = null;
let aodPauseReleaseTimer: number | null = null;
let aodPausedKeepScreenOn = true;
let aodNextShiftDueMs = 0;
let aodLockTransitionUntil = 0;
let aodWakeGuardUntil = 0;
let aodPreviewTimer: number | null = null;
let aodShiftStep = 0;
let lastAodRenderedKey = '';
let lastNativeAodStateKey = '';
let renderedSessionCount = 0;
let historyRippleTimer: number | null = null;
let historyOpenTimer: number | null = null;
let historyCloseTimer: number | null = null;
let settingsRippleTimer: number | null = null;
let settingsOpenTimer: number | null = null;
let settingsCloseTimer: number | null = null;
let cycleSpinTimer: number | null = null;
let diagnosticsStatusTimer: number | null = null;
let historyEntries: HistoryEntry[] = loadHistory();
let historyFilter: 'all' | 'focus' | 'breaks' = 'all';
let clearConfirmTimer: number | null = null;
let backgroundInterval: number | null = null;
let lastRenderedTitle = '';
let lastAppliedPhase: PhaseType | null = null;
let lastElectronSyncKey = '';
let lastNativeSyncKey = '';
let hasRequestedNotificationPermission = false;

function clearAodIdleTimer(): void {
  if (aodIdleTimer !== null) {
    window.clearTimeout(aodIdleTimer);
    aodIdleTimer = null;
  }
}

function clearAodShiftTimer(): void {
  if (aodShiftTimer !== null) {
    window.clearInterval(aodShiftTimer);
    aodShiftTimer = null;
  }
}

function clearAodTickTimer(): void {
  if (aodTickTimer !== null) {
    window.clearTimeout(aodTickTimer);
    aodTickTimer = null;
  }
}

function clearAodHintTimer(): void {
  if (aodHintTimer !== null) {
    window.clearTimeout(aodHintTimer);
    aodHintTimer = null;
  }
}

function clearAodEnterAnimTimer(): void {
  if (aodEnterAnimTimer !== null) {
    window.clearTimeout(aodEnterAnimTimer);
    aodEnterAnimTimer = null;
  }
}

function clearAodPauseReleaseTimer(): void {
  if (aodPauseReleaseTimer !== null) {
    window.clearTimeout(aodPauseReleaseTimer);
    aodPauseReleaseTimer = null;
  }
}

function clearAodPreviewTimer(): void {
  if (aodPreviewTimer !== null) {
    window.clearTimeout(aodPreviewTimer);
    aodPreviewTimer = null;
  }
}

// Micro-deriva continua tipo Lissajous: 1-2 px por paso (imperceptible), barrido total 56×144 px
function applyAodShiftOffset(step: number): void {
  const dx = step === 0 ? 0 : Math.round(Math.sin(step * 0.065) * 28);
  const dy = step === 0 ? 0 : Math.round(Math.sin(step * 0.0273) * 72);
  aodContent.style.setProperty('--aod-shift-x', `${dx}px`);
  aodContent.style.setProperty('--aod-shift-y', `${dy}px`);
}

function advanceAodShiftIfDue(nowMs = Date.now()): void {
  if (!isAodActive || nowMs < aodNextShiftDueMs) {
    return;
  }
  aodShiftStep += 1;
  applyAodShiftOffset(aodShiftStep);
  aodNextShiftDueMs = nowMs + AOD_SHIFT_INTERVAL_MS;
}

function updateAodPausedKeepOnTimer(isRunning: boolean): void {
  if (!isAodActive || isRunning) {
    clearAodPauseReleaseTimer();
    aodPausedKeepScreenOn = true;
    return;
  }
  if (aodPauseReleaseTimer === null && aodPausedKeepScreenOn) {
    aodPauseReleaseTimer = window.setTimeout(() => {
      aodPauseReleaseTimer = null;
      aodPausedKeepScreenOn = false;
      if (isAodActive) {
        syncNativeAodState(engine.getSnapshot());
      }
    }, AOD_PAUSE_KEEP_ON_MS);
  }
}

function syncPausedShiftInterval(isRunning: boolean): void {
  if (!isAodActive || isRunning) {
    clearAodShiftTimer();
    return;
  }
  if (aodShiftTimer === null) {
    aodShiftTimer = window.setInterval(() => {
      advanceAodShiftIfDue(Date.now());
    }, AOD_SHIFT_INTERVAL_MS);
  }
}

function updateAodView(snap: PomodoroSnapshot, formatted: string): void {
  const key = `${snap.step.label}|${formatted}|${snap.isRunning}`;
  if (key === lastAodRenderedKey) {
    return;
  }
  lastAodRenderedKey = key;
  aodPhaseLabel.textContent = snap.step.label;
  aodTimer.textContent = formatted;
  const pct = Math.max(0, Math.min(100, Math.round(snap.progress * 1000) / 10));
  aodProgressFill.style.width = `${pct}%`;
  setHidden(aodStatusPill, snap.isRunning);
}

function syncNativeAodState(snap: PomodoroSnapshot): void {
  const keepScreenOn = isAodActive && (snap.isRunning || aodPausedKeepScreenOn);
  const key = `${isAodActive}|${keepScreenOn}|${snap.step.type}`;
  if (key === lastNativeAodStateKey) {
    return;
  }
  lastNativeAodStateKey = key;
  setNativeAodMode({
    active: isAodActive,
    keepScreenOn,
    phase: snap.step.type,
  });
}

function scheduleAodNextTick(): void {
  clearAodTickTimer();
  if (!isAodActive) {
    return;
  }
  const snap = engine.getSnapshot();
  if (!snap.isRunning) {
    return;
  }
  const remainder = Math.ceil(snap.remainingMs) % 1000;
  const delay = (remainder > 0 ? remainder : 1000) + 20;
  aodTickTimer = window.setTimeout(() => {
    aodTickTimer = null;
    if (!isAodActive) {
      return;
    }
    syncFrame();
    advanceAodShiftIfDue(Date.now());
    scheduleAodNextTick();
  }, delay);
}

function scheduleAodIdleCheck(): void {
  clearAodIdleTimer();
  if (isAodActive) {
    return;
  }
  const settings = engine.getSettings();
  if (
    !settings.aodEnabled ||
    isAlarmRinging ||
    document.visibilityState !== 'visible' ||
    settingsDialog.open ||
    historyDialog.open ||
    downloadDialog.open
  ) {
    return;
  }
  aodIdleTimer = window.setTimeout(() => {
    aodIdleTimer = null;
    enterAodMode(false);
  }, settings.aodTimeoutSeconds * 1000);
}

function enterAodMode(manual = false): void {
  if (isAodActive) {
    return;
  }
  const settings = engine.getSettings();
  if (!settings.aodEnabled) {
    return;
  }
  const isLockTransition = Date.now() <= aodLockTransitionUntil;
  if (isAlarmRinging || (!isLockTransition && document.visibilityState !== 'visible')) {
    return;
  }
  if (!manual) {
    if (
      !settings.aodEnabled ||
      settingsDialog.open ||
      historyDialog.open ||
      downloadDialog.open
    ) {
      return;
    }
  } else {
    if (settingsDialog.open) {
      settingsDialog.close();
    }
    if (historyDialog.open) {
      historyDialog.close();
    }
    if (downloadDialog.open) {
      downloadDialog.close();
    }
  }

  clearAodIdleTimer();
  clearAodPreviewTimer();
  clearAodHintTimer();
  clearAodEnterAnimTimer();
  cancelAlarmPleamarBurst();
  clearAlarmRecedeTimer();
  isAodActive = true;
  lastAodRenderedKey = '';
  aodShiftStep = 0;
  aodPausedKeepScreenOn = true;
  aodNextShiftDueMs = Date.now() + AOD_SHIFT_INTERVAL_MS;
  applyAodShiftOffset(0);

  aodOverlay.style.removeProperty('--aod-opacity');
  setHidden(aodHint, false);
  root.classList.add('is-aod-active');
  aodOverlay.setAttribute('aria-hidden', 'false');
  aodOverlay.classList.remove('is-entering');
  setHidden(aodOverlay, false);
  void aodOverlay.getBoundingClientRect();
  aodOverlay.classList.add('is-entering');
  fluidOrb.setSuspended(true);

  aodEnterAnimTimer = window.setTimeout(() => {
    aodEnterAnimTimer = null;
    aodOverlay.classList.remove('is-entering');
  }, 350);

  aodHintTimer = window.setTimeout(() => {
    aodHintTimer = null;
    if (isAodActive) {
      setHidden(aodHint, true);
    }
  }, AOD_HINT_HIDE_MS);

  const snap = engine.getSnapshot();
  const formatted = formatTime(snap.remainingMs);
  updateAodView(snap, formatted);
  updateBackgroundInterval(snap.isRunning);
  updateAodPausedKeepOnTimer(snap.isRunning);
  syncPausedShiftInterval(snap.isRunning);
  scheduleAodNextTick();
  syncNativeAodState(snap);

  logEvent('aod', manual ? 'Always-On activado manualmente' : 'Always-On activado por inactividad');
}

function exitAodMode(fromNative = false): void {
  if (!isAodActive) {
    return;
  }
  aodWakeGuardUntil = Date.now() + 450;
  isAodActive = false;
  aodLockTransitionUntil = 0;
  clearAodShiftTimer();
  clearAodTickTimer();
  clearAodHintTimer();
  clearAodEnterAnimTimer();
  clearAodPauseReleaseTimer();
  aodPausedKeepScreenOn = true;
  lastAodRenderedKey = '';

  root.classList.remove('is-aod-active');
  aodOverlay.classList.remove('is-entering');
  aodOverlay.setAttribute('aria-hidden', 'true');
  setHidden(aodOverlay, true);
  setHidden(aodHint, false);
  aodOverlay.style.removeProperty('--aod-opacity');
  applyAodShiftOffset(0);

  const snap = engine.getSnapshot();
  lastAppliedPhase = snap.step.type;
  if (fromNative) {
    lastNativeAodStateKey = `false|false|${snap.step.type}`;
    const meta = document.getElementById('theme-color-meta');
    if (meta) {
      meta.setAttribute(
        'content',
        snap.step.type === 'focus'
          ? '#06140E'
          : snap.step.type === 'shortBreak'
            ? '#1E0B08'
            : '#100C1F',
      );
    }
  } else {
    applyPhaseTheme(snap.step.type);
    syncNativeAodState(snap);
  }

  fluidOrb.setSuspended(false);
  updateBackgroundInterval(snap.isRunning);
  render();
  scheduleAodIdleCheck();
  logEvent('aod', fromNative ? 'Always-On desactivado (nativo)' : 'Always-On desactivado');
}

(window as unknown as { __spExitAod?: () => void }).__spExitAod = () => {
  exitAodMode(true);
};

let buttonWaveRafId: number | null = null;

function restartButtonWave(mode: 'pulse-start' | 'pulse-pause'): void {
  if (engine.getSettings().gestureOnlyMode) {
    return;
  }
  if (buttonWaveRafId !== null) {
    window.cancelAnimationFrame(buttonWaveRafId);
    buttonWaveRafId = null;
  }
  toggleRippleWrap.classList.remove('pulse-start', 'pulse-pause');
  buttonWaveRafId = window.requestAnimationFrame(() => {
    buttonWaveRafId = null;
    toggleRippleWrap.classList.add(mode);
  });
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
    isAlarmRinging,
    progress: snap.progress,
    soundEnabled: settings.soundEnabled,
    soundProfile: settings.soundProfile,
    repeatAlarm: settings.repeatAlarm,
    alarmRepeatCount: settings.alarmRepeatCount,
    soundVolume: settings.soundVolume,
    notificationsEnabled: settings.notificationsEnabled,
    alarmHapticsEnabled: settings.alarmHapticsEnabled,
    autoAdvance: settings.autoAdvance,
    nextPhase: next.step.type,
    nextLabel: next.step.label,
    nextFormattedTime: formatTime(next.durationMs),
    nextDurationMs: next.durationMs,
  };
}

let nativeNotifSyncTimer: number | null = null;
let pendingNativeNotifPayload: TimerNotificationPayload | null = null;

function flushNativeNotificationSync(): void {
  if (nativeNotifSyncTimer !== null) {
    window.clearTimeout(nativeNotifSyncTimer);
    nativeNotifSyncTimer = null;
  }
  if (pendingNativeNotifPayload) {
    const payload = pendingNativeNotifPayload;
    pendingNativeNotifPayload = null;
    syncTimerNotification(payload);
  }
}

function syncNotification(
  snap: PomodoroSnapshot,
  formatted: string,
  force = false,
  defer = false,
): void {
  const settings = engine.getSettings();
  const isAtStart = !snap.isRunning && snap.remainingMs >= snap.totalMs - 250;

  if (isElectron()) {
    const key = `${snap.stepIndex}|${formatted}|${snap.isRunning}|${isAtStart}|${isAlarmRinging}|${settings.notificationsEnabled}|${settings.soundEnabled}|${settings.soundProfile}|${settings.autoAdvance}`;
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
    const key = `${snap.stepIndex}|${snap.isRunning}|${isAtStart}|${isAlarmRinging}|${timeToken}|${settings.notificationsEnabled}|${settings.soundEnabled}|${settings.soundProfile}|${settings.repeatAlarm}|${settings.alarmRepeatCount}|${settings.soundVolume}|${settings.alarmHapticsEnabled}|${settings.autoAdvance}`;
    if (force || key !== lastNativeSyncKey) {
      lastNativeSyncKey = key;
      const payload = buildTimerNotificationPayload(snap, formatted);
      if (defer && !force && !isAlarmRinging && snap.isRunning) {
        pendingNativeNotifPayload = payload;
        if (nativeNotifSyncTimer !== null) {
          window.clearTimeout(nativeNotifSyncTimer);
        }
        nativeNotifSyncTimer = window.setTimeout(() => {
          flushNativeNotificationSync();
        }, 120);
      } else {
        if (nativeNotifSyncTimer !== null) {
          window.clearTimeout(nativeNotifSyncTimer);
          nativeNotifSyncTimer = null;
        }
        pendingNativeNotifPayload = null;
        syncTimerNotification(payload);
      }
    }
  }
}

function updateBackgroundInterval(isRunning: boolean): void {
  if (isAodActive) {
    if (backgroundInterval !== null) {
      window.clearInterval(backgroundInterval);
      backgroundInterval = null;
    }
    if (isRunning && aodTickTimer === null) {
      scheduleAodNextTick();
    } else if (!isRunning) {
      clearAodTickTimer();
    }
    return;
  }

  clearAodTickTimer();
  const shouldPollInBg = isRunning && document.hidden;
  if (shouldPollInBg && backgroundInterval === null) {
    backgroundInterval = window.setInterval(() => {
      syncFrame();
    }, 1000);
  } else if (!shouldPollInBg && backgroundInterval !== null) {
    window.clearInterval(backgroundInterval);
    backgroundInterval = null;
  }
}

function setHidden(el: Element, isHidden: boolean): void {
  el.toggleAttribute('hidden', isHidden);
}

let cachedSegmentButtons: HTMLButtonElement[] = [];
let lastRenderedDataPhase: PhaseType | null = null;
let lastRenderedRunning: boolean | null = null;
let lastRenderedFormatted = '';
let lastRenderedStepIndex = -1;
let lastRenderedPhaseLabel = '';
let lastRenderedSegmentKey = '';
let lastRenderedCycleAtStart: boolean | null = null;

function renderSegmentMarkers(count: number): HTMLButtonElement[] {
  if (renderedSessionCount !== count) {
    segmentMarkersEl.textContent = '';
    cachedSegmentButtons = [];
    for (let block = 1; block <= count; block += 1) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'segment-btn';
      btn.dataset.block = String(block);
      btn.dataset.state = 'pending';
      btn.setAttribute('aria-label', `Ir al bloque de enfoque ${block}`);

      const dot = document.createElement('span');
      dot.className = 'segment-dot';
      dot.setAttribute('aria-hidden', 'true');
      btn.appendChild(dot);

      btn.addEventListener('click', () => {
        stopRepeatingAlarm();
        unlockAudio();
        const settings = engine.getSettings();
        hapticPhaseSwitch(settings.hapticsEnabled);
        engine.jumpToFocusBlock(block);
        if (settings.soundEnabled) {
          playPhaseTransitionSound(engine.getSnapshot().step.type);
        }
        render();
      });

      segmentMarkersEl.appendChild(btn);
      cachedSegmentButtons.push(btn);
    }
    renderedSessionCount = count;
    lastRenderedSegmentKey = '';
  }
  return cachedSegmentButtons;
}

function render(deferNotification = false): void {
  const snap = engine.getSnapshot();
  const formatted = formatTime(snap.remainingMs);

  const phaseChanged = snap.step.type !== lastRenderedDataPhase;
  if (phaseChanged) {
    lastRenderedDataPhase = snap.step.type;
    root.setAttribute('data-phase', snap.step.type);
    drawTideWaveCanvases(snap.step.type);
    fluidOrb.setPhase(snap.step.type);
  }
  if (snap.isRunning !== lastRenderedRunning) {
    lastRenderedRunning = snap.isRunning;
    root.classList.toggle('is-timer-running', snap.isRunning);
  }
  lastRenderedStepIndex = snap.stepIndex;

  if (isAodActive) {
    fluidOrb.setState(snap.progress, snap.isRunning);
    updateBackgroundInterval(snap.isRunning);
    updateAodPausedKeepOnTimer(snap.isRunning);
    syncPausedShiftInterval(snap.isRunning);
    updateAodView(snap, formatted);
    syncNativeAodState(snap);

    const aodTitle = `${formatted} · ${snap.step.label} — Simple Pomodoro`;
    if (aodTitle !== lastRenderedTitle) {
      document.title = aodTitle;
      lastRenderedTitle = aodTitle;
    }

    syncNotification(snap, formatted);
    return;
  }

  updateTideProgress(snap.progress, phaseChanged);

  if (snap.step.label !== lastRenderedPhaseLabel) {
    lastRenderedPhaseLabel = snap.step.label;
    phasePill.textContent = snap.step.label;
  }
  if (formatted !== lastRenderedFormatted) {
    lastRenderedFormatted = formatted;
    timerDisplay.textContent = formatted;
  }

  if (snap.step.type !== lastAppliedPhase) {
    lastAppliedPhase = snap.step.type;
    applyPhaseTheme(snap.step.type);
  }

  if (btnToggle.getAttribute('aria-pressed') !== String(snap.isRunning)) {
    const toggleText = snap.isRunning ? 'Pausar (Espacio)' : 'Iniciar (Espacio)';
    btnToggle.setAttribute('aria-label', toggleText);
    btnToggle.title = toggleText;
    setHidden(iconPlay, snap.isRunning);
    setHidden(iconPause, !snap.isRunning);
    btnToggle.setAttribute('aria-pressed', String(snap.isRunning));
    toggleRippleWrap.classList.toggle('is-running', snap.isRunning);
  }

  const segmentButtons = renderSegmentMarkers(snap.segmentStates.length);
  const segmentKey = snap.segmentStates.join(',');
  if (segmentKey !== lastRenderedSegmentKey) {
    lastRenderedSegmentKey = segmentKey;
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
  }

  const isCycleAtStart =
    snap.stepIndex === 0 && !snap.isRunning && snap.remainingMs >= snap.totalMs - 250;
  if (isCycleAtStart !== lastRenderedCycleAtStart) {
    lastRenderedCycleAtStart = isCycleAtStart;
    btnResetCycle.classList.toggle('is-idle', isCycleAtStart);
  }

  fluidOrb.setState(snap.progress, snap.isRunning);
  updateBackgroundInterval(snap.isRunning);

  const nextTitle = `${formatted} · ${snap.step.label} — Simple Pomodoro`;
  if (nextTitle !== lastRenderedTitle) {
    document.title = nextTitle;
    lastRenderedTitle = nextTitle;
  }

  if (historyDialog.open) {
    renderHistoryStage(snap, formatted);
  }

  syncNotification(snap, formatted, false, deferNotification);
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
  inputSessions.value = String(settings.sessionsBeforeLongBreak);
  toggleAutoAdvance.setAttribute('aria-checked', String(settings.autoAdvance));
  toggleNotifications.setAttribute('aria-checked', String(settings.notificationsEnabled));
  toggleHaptics.setAttribute('aria-checked', String(settings.hapticsEnabled));
  toggleAlarmHaptics.setAttribute('aria-checked', String(settings.alarmHapticsEnabled));
  toggleGestureOnly.setAttribute('aria-checked', String(settings.gestureOnlyMode));
  root.classList.toggle('is-gesture-only', settings.gestureOnlyMode);
  toggleAod.setAttribute('aria-checked', String(settings.aodEnabled));
  toggleAodLock.setAttribute('aria-checked', String(settings.aodOnLockEnabled));
  toggleAodLock.disabled = !settings.aodEnabled;
  toggleAodLock.setAttribute('aria-disabled', String(!settings.aodEnabled));
  aodLockRow.classList.toggle('is-muted', !settings.aodEnabled);
  aodTimeoutRow.classList.toggle('is-muted', !settings.aodEnabled);
  for (const btn of aodTimeoutButtons) {
    const val = Number(btn.dataset.aodTimeout);
    const active = val === settings.aodTimeoutSeconds;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
    btn.disabled = !settings.aodEnabled;
  }
  btnPreviewAod.disabled = !settings.aodEnabled;
  renderSoundState(settings.soundEnabled);
  const repeatBlocked = settings.autoAdvance;
  const repeatActive = !repeatBlocked && settings.repeatAlarm;
  toggleRepeatAlarm.setAttribute('aria-checked', String(repeatActive));
  toggleRepeatAlarm.disabled = repeatBlocked;
  toggleRepeatAlarm.setAttribute('aria-disabled', String(repeatBlocked));
  repeatAlarmRow.classList.toggle('is-muted', repeatBlocked);
  repeatAlarmHint.textContent = repeatBlocked
    ? 'Desactiva auto-avanzar fases para activarla'
    : `Hasta ${settings.alarmRepeatCount} veces o hasta detenerla`;
  inputAlarmRepeats.value = String(settings.alarmRepeatCount);
  inputAlarmRepeats.disabled = repeatBlocked;
  repeatCountRow.classList.toggle('is-muted', repeatBlocked || !repeatActive);
  for (const btn of alarmRepeatStepButtons) {
    btn.disabled = repeatBlocked;
  }
  inputVolume.value = String(settings.soundVolume);
  volumeValue.textContent = `${settings.soundVolume}%`;
  inputVolume.style.setProperty('--volume-pct', `${settings.soundVolume}%`);
  volumeRow.classList.toggle('is-muted', !settings.soundEnabled || settings.soundVolume === 0);
  soundProfileRow.classList.toggle('is-muted', !settings.soundEnabled || settings.soundVolume === 0);
  for (const btn of soundProfileButtons) {
    const active = btn.dataset.soundProfile === settings.soundProfile;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  }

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
  setSoundProfile(updated.soundProfile);
  setNativeAlarmVolume(updated.soundVolume);
  syncNativeAodConfig({
    enabled: updated.aodEnabled,
    lockScreenAod: updated.aodEnabled && updated.aodOnLockEnabled,
  });
  renderSettingsControls(updated);
  render();
}

const OUTCOME_LABELS: Record<HistoryOutcome, string> = {
  completed: 'Completada',
  skipped: 'Saltada',
  reset: 'Reiniciada',
};

function renderHistoryStage(snap: PomodoroSnapshot, formatted: string): void {
  historyStageDot.className = 'phase-dot';
  if (snap.step.type === 'focus') {
    historyStageDot.classList.add('dot-focus');
  } else if (snap.step.type === 'shortBreak') {
    historyStageDot.classList.add('dot-short');
  } else {
    historyStageDot.classList.add('dot-long');
  }
  historyStageLabel.textContent = snap.step.label;
  historyStageMeta.textContent = `${formatted} · ${snap.isRunning ? 'En curso' : 'Pausado'}`;
}

function renderHistoryDialog(): void {
  const snap = engine.getSnapshot();
  renderHistoryStage(snap, formatTime(snap.remainingMs));

  const stats = computeHistoryStats(historyEntries);
  statFocusMinutes.textContent = formatDurationCompact(stats.totalFocusSeconds);
  statBreakMinutes.textContent = formatDurationCompact(stats.totalBreakSeconds);
  statSkippedCount.textContent = String(stats.totalSkipped);

  for (const btn of historyFilterButtons) {
    const active = btn.dataset.filter === historyFilter;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  const filtered = historyEntries.filter((entry) => {
    if (historyFilter === 'focus') {
      return entry.phase === 'focus';
    }
    if (historyFilter === 'breaks') {
      return entry.phase === 'shortBreak' || entry.phase === 'longBreak';
    }
    return true;
  });

  historyList.textContent = '';
  const isEmpty = filtered.length === 0;
  setHidden(historyEmpty, !isEmpty);
  setHidden(historyList, isEmpty);
  btnClearHistory.disabled = historyEntries.length === 0;

  for (const entry of filtered) {
    const item = document.createElement('div');
    item.className = 'history-item';

    const main = document.createElement('div');
    main.className = 'history-item-main';

    const dot = document.createElement('span');
    dot.className =
      entry.phase === 'focus'
        ? 'phase-dot dot-focus'
        : entry.phase === 'shortBreak'
          ? 'phase-dot dot-short'
          : 'phase-dot dot-long';
    dot.setAttribute('aria-hidden', 'true');

    const textWrap = document.createElement('div');
    textWrap.className = 'history-item-text';

    const title = document.createElement('p');
    title.className = 'history-item-title';
    title.textContent = entry.phaseLabel;

    const sub = document.createElement('p');
    sub.className = 'history-item-sub';
    sub.textContent = formatHistoryTimestamp(entry.timestamp);

    textWrap.appendChild(title);
    textWrap.appendChild(sub);
    main.appendChild(dot);
    main.appendChild(textWrap);

    const right = document.createElement('div');
    right.className = 'history-item-right';

    const timeEl = document.createElement('span');
    timeEl.className = 'history-time';
    timeEl.textContent = `${formatClockPair(entry.elapsedSeconds)} / ${formatClockPair(entry.plannedSeconds)}`;

    const badge = document.createElement('span');
    badge.className = `history-outcome is-${entry.outcome}`;
    badge.textContent = OUTCOME_LABELS[entry.outcome];

    right.appendChild(timeEl);
    right.appendChild(badge);

    item.appendChild(main);
    item.appendChild(right);
    historyList.appendChild(item);
  }
}

function resetClearHistoryConfirm(): void {
  if (clearConfirmTimer !== null) {
    window.clearTimeout(clearConfirmTimer);
    clearConfirmTimer = null;
  }
  btnClearHistory.classList.remove('is-confirming');
  btnClearHistory.textContent = 'Limpiar';
}

function triggerHistoryRipple(mode: 'is-rippling' | 'is-returning'): void {
  if (historyRippleTimer !== null) {
    window.clearTimeout(historyRippleTimer);
    historyRippleTimer = null;
  }
  historyRippleWrap.classList.remove('is-rippling', 'is-returning');
  void historyRippleWrap.getBoundingClientRect();
  historyRippleWrap.classList.add(mode);
  historyRippleTimer = window.setTimeout(
    () => {
      historyRippleWrap.classList.remove('is-rippling', 'is-returning');
      historyRippleTimer = null;
    },
    mode === 'is-rippling' ? 760 : 340,
  );
}

function openHistory(): void {
  clearAodIdleTimer();
  if (historyCloseTimer !== null) {
    window.clearTimeout(historyCloseTimer);
    historyCloseTimer = null;
  }
  if (historyOpenTimer !== null) {
    window.clearTimeout(historyOpenTimer);
    historyOpenTimer = null;
  }
  resetClearHistoryConfirm();
  renderHistoryDialog();
  triggerHistoryRipple('is-rippling');
  historyDialog.classList.remove('is-closing', 'is-opening');
  if (!historyDialog.open) {
    historyDialog.showModal();
  }
  void historyDialog.getBoundingClientRect();
  historyDialog.classList.add('is-opening');
  historyOpenTimer = window.setTimeout(() => {
    historyDialog.classList.remove('is-opening');
    historyOpenTimer = null;
  }, 360);
}

function closeHistory(): void {
  if (!historyDialog.open || historyCloseTimer !== null) {
    return;
  }
  if (historyOpenTimer !== null) {
    window.clearTimeout(historyOpenTimer);
    historyOpenTimer = null;
  }
  resetClearHistoryConfirm();
  triggerHistoryRipple('is-returning');
  historyDialog.classList.remove('is-opening');
  void historyDialog.getBoundingClientRect();
  historyDialog.classList.add('is-closing');
  historyCloseTimer = window.setTimeout(() => {
    historyCloseTimer = null;
    historyDialog.classList.remove('is-closing');
    if (historyDialog.open) {
      historyDialog.close();
    }
    scheduleAodIdleCheck();
  }, 190);
}

function clearAlarmAnimTimers(): void {
  if (alarmEnterTimer !== null) {
    window.clearTimeout(alarmEnterTimer);
    alarmEnterTimer = null;
  }
  if (alarmDismissTimer !== null) {
    window.clearTimeout(alarmDismissTimer);
    alarmDismissTimer = null;
  }
  if (alarmRevealTimer !== null) {
    window.clearTimeout(alarmRevealTimer);
    alarmRevealTimer = null;
  }
}

function clearAlarmVisualPulseTimer(): void {
  if (alarmVisualPulseTimer !== null) {
    window.clearInterval(alarmVisualPulseTimer);
    alarmVisualPulseTimer = null;
  }
}

function clearAlarmPleamarPulse(): void {
  if (alarmPulseRafId !== null) {
    window.cancelAnimationFrame(alarmPulseRafId);
    alarmPulseRafId = null;
  }
  if (alarmPulseClearTimer !== null) {
    window.clearTimeout(alarmPulseClearTimer);
    alarmPulseClearTimer = null;
  }
  ambientTide.classList.remove('is-alarm-pulse');
  alarmRippleWrap.classList.remove('is-alarm-pulse');
}

function clearAlarmRecedeTimer(): void {
  if (alarmRecedeTimer !== null) {
    window.clearTimeout(alarmRecedeTimer);
    alarmRecedeTimer = null;
  }
  root.classList.remove('is-alarm-receding');
}

function cancelAlarmPleamarBurst(): void {
  if (alarmBurstTimer !== null) {
    window.clearTimeout(alarmBurstTimer);
    alarmBurstTimer = null;
  }
  root.classList.remove('is-alarm-burst');
  if (!isAlarmRinging) {
    fluidOrb.setAlarmActive(false);
  }
}

function triggerAlarmPleamarPulse(): void {
  clearAlarmPleamarPulse();
  alarmPulseRafId = window.requestAnimationFrame(() => {
    alarmPulseRafId = null;
    if (!isAlarmRinging && !root.classList.contains('is-alarm-burst')) {
      return;
    }
    ambientTide.classList.add('is-alarm-pulse');
    alarmRippleWrap.classList.add('is-alarm-pulse');
    fluidOrb.triggerAlarmPulse();
    alarmPulseClearTimer = window.setTimeout(() => {
      alarmPulseClearTimer = null;
      ambientTide.classList.remove('is-alarm-pulse');
      alarmRippleWrap.classList.remove('is-alarm-pulse');
    }, 1450);
  });
}

function triggerAlarmPleamarBurst(): void {
  cancelAlarmPleamarBurst();
  clearAlarmRecedeTimer();
  root.classList.add('is-alarm-burst');
  fluidOrb.setAlarmActive(true);
  triggerAlarmPleamarPulse();
  alarmBurstTimer = window.setTimeout(() => {
    alarmBurstTimer = null;
    root.classList.remove('is-alarm-burst');
    if (isAlarmRinging) {
      return;
    }
    clearAlarmPleamarPulse();
    clearAlarmRecedeTimer();
    root.classList.add('is-alarm-receding');
    fluidOrb.setAlarmActive(false);
    alarmRecedeTimer = window.setTimeout(() => {
      alarmRecedeTimer = null;
      root.classList.remove('is-alarm-receding');
    }, 720);
  }, 2800);
}

function stopRepeatingAlarm(animate = true): void {
  if (alarmRepeatTimer !== null) {
    window.clearTimeout(alarmRepeatTimer);
    alarmRepeatTimer = null;
  }
  clearAlarmVisualPulseTimer();
  clearAlarmPleamarPulse();
  cancelAlarmPleamarBurst();

  const wasRinging = isAlarmRinging;
  isAlarmRinging = false;
  alarmRepeatCount = 0;

  if (!wasRinging) {
    return;
  }

  stopAlarmAudio();
  stopNativeAlarm();
  clearAlarmAnimTimers();
  logEvent('alarm', 'Alarma detenida');

  const snap = engine.getSnapshot();
  syncNotification(snap, formatTime(snap.remainingMs), true);
  root.classList.remove('is-alarm-ringing');
  fluidOrb.setAlarmActive(false);
  fluidOrb.triggerPausePulse();

  if (animate) {
    clearAlarmRecedeTimer();
    root.classList.add('is-alarm-receding');
    alarmRecedeTimer = window.setTimeout(() => {
      alarmRecedeTimer = null;
      root.classList.remove('is-alarm-receding');
    }, 720);

    alarmRippleWrap.classList.remove('is-entering', 'is-active');
    void alarmRippleWrap.getBoundingClientRect();
    alarmRippleWrap.classList.add('is-dismissing');
    orbStage.classList.remove('is-alarm-ringing');

    alarmDismissTimer = window.setTimeout(() => {
      alarmDismissTimer = null;
      alarmRippleWrap.classList.remove('is-dismissing');
      setHidden(alarmRippleWrap, true);
      setHidden(timerDisplay, false);
      timerDisplay.classList.remove('is-revealing');
      void timerDisplay.getBoundingClientRect();
      timerDisplay.classList.add('is-revealing');

      alarmRevealTimer = window.setTimeout(() => {
        alarmRevealTimer = null;
        timerDisplay.classList.remove('is-revealing');
      }, 340);
    }, 320);
  } else {
    clearAlarmRecedeTimer();
    alarmRippleWrap.classList.remove('is-entering', 'is-active', 'is-dismissing');
    setHidden(alarmRippleWrap, true);
    setHidden(timerDisplay, false);
    timerDisplay.classList.remove('is-revealing');
    orbStage.classList.remove('is-alarm-ringing');
  }
}

function startRepeatingAlarm(
  completedPhase: PhaseType,
  nextPhase: PhaseType,
  nativeAudio = false,
): void {
  if (alarmRepeatTimer !== null) {
    window.clearTimeout(alarmRepeatTimer);
    alarmRepeatTimer = null;
  }
  clearAlarmVisualPulseTimer();
  clearAlarmAnimTimers();
  cancelAlarmPleamarBurst();
  clearAlarmRecedeTimer();

  isAlarmRinging = true;
  alarmRepeatCount = 1;
  logEvent('alarm', `Alarma iniciada (${completedPhase} → ${nextPhase})`, { nativeAudio });

  timerDisplay.classList.remove('is-revealing');
  setHidden(timerDisplay, true);
  setHidden(alarmRippleWrap, false);
  alarmRippleWrap.classList.remove('is-entering', 'is-active', 'is-dismissing', 'is-alarm-pulse');
  void alarmRippleWrap.getBoundingClientRect();
  alarmRippleWrap.classList.add('is-entering');
  orbStage.classList.add('is-alarm-ringing');
  root.classList.add('is-alarm-ringing');

  alarmEnterTimer = window.setTimeout(() => {
    alarmEnterTimer = null;
    if (isAlarmRinging) {
      alarmRippleWrap.classList.remove('is-entering');
      alarmRippleWrap.classList.add('is-active');
    }
  }, 520);

  fluidOrb.setAlarmActive(true);
  triggerAlarmPleamarPulse();
  if (!nativeAudio) {
    playPhaseComplete(completedPhase, nextPhase);
  }

  const snap = engine.getSnapshot();
  syncNotification(snap, formatTime(snap.remainingMs), true);

  if (nativeAudio) {
    alarmVisualPulseTimer = window.setInterval(() => {
      if (isAlarmRinging) {
        triggerAlarmPleamarPulse();
      }
    }, ALARM_REPEAT_INTERVAL_MS);
    return;
  }

  const scheduleNext = (): void => {
    alarmRepeatTimer = window.setTimeout(() => {
      if (!isAlarmRinging || !engine.getSettings().soundEnabled) {
        stopRepeatingAlarm(true);
        return;
      }
      if (alarmRepeatCount >= engine.getSettings().alarmRepeatCount) {
        stopRepeatingAlarm(true);
        return;
      }
      alarmRepeatCount += 1;
      playPhaseComplete(completedPhase, nextPhase);
      triggerAlarmPleamarPulse();
      scheduleNext();
    }, ALARM_REPEAT_INTERVAL_MS);
  };

  scheduleNext();
}

function syncFrame(): void {
  const beforeSnap = engine.getSnapshot();
  const result = engine.tick(Date.now());
  if (result.completed && result.completedPhase) {
    const settings = engine.getSettings();
    if (isAodActive && (settings.repeatAlarm || !settings.autoAdvance)) {
      exitAodMode();
    }
    const completionKey = String(result.completedEndTimestamp ?? Date.now());
    const plannedSec = Math.round(engine.getDurationMs(result.completedPhase) / 1000);
    logEvent('timer', `Fase completada: ${result.completedLabel ?? result.completedPhase} → ${result.newStep.label}`);
    historyEntries = recordHistoryEntry({
      timestamp: Date.now(),
      phase: result.completedPhase,
      phaseLabel: result.completedLabel ?? result.completedPhase,
      focusBlock: beforeSnap.step.focusBlock,
      plannedSeconds: plannedSec,
      elapsedSeconds: plannedSec,
      outcome: 'completed',
    });
    if (historyDialog.open) {
      renderHistoryDialog();
    }
    let startedRepeating = false;
    if (isCapacitorNative()) {
      const shouldSound = settings.soundEnabled && settings.soundVolume > 0;
      const shouldVibrate = settings.alarmHapticsEnabled;
      if (shouldSound || shouldVibrate) {
        playNativeAlarm({
          repeat: settings.repeatAlarm,
          maxRepeats: settings.alarmRepeatCount,
          volume: shouldSound ? settings.soundVolume : 0,
          vibrate: shouldVibrate,
          soundProfile: settings.soundProfile,
          completionKey,
        });
        if (settings.repeatAlarm) {
          startRepeatingAlarm(result.completedPhase, result.newStep.type, true);
          startedRepeating = true;
        }
      }
    } else if (settings.soundEnabled) {
      if (settings.repeatAlarm) {
        startRepeatingAlarm(result.completedPhase, result.newStep.type, false);
        startedRepeating = true;
      } else {
        playPhaseComplete(result.completedPhase, result.newStep.type);
      }
    }
    if (!startedRepeating && !isAodActive) {
      triggerAlarmPleamarBurst();
    }
    notifyPhaseComplete({
      completedPhase: result.completedPhase,
      completedLabel: result.completedLabel ?? result.completedPhase,
      nextPhase: result.newStep.type,
      nextLabel: result.newStep.label,
      nextFormattedTime: formatTime(engine.getDurationMs(result.newStep.type)),
      autoAdvance: settings.autoAdvance,
      soundEnabled: settings.soundEnabled,
      notificationsEnabled: settings.notificationsEnabled,
      completionKey,
    });
    render();
    return;
  }

  const snap = engine.getSnapshot();
  const formatted = formatTime(snap.remainingMs);
  if (
    !isAodActive &&
    !historyDialog.open &&
    formatted === lastRenderedFormatted &&
    snap.stepIndex === lastRenderedStepIndex &&
    snap.isRunning === lastRenderedRunning
  ) {
    fluidOrb.setState(snap.progress, snap.isRunning);
    updateTideProgress(snap.progress);
    return;
  }
  render();
}

fluidOrb.setFrameCallback(() => {
  syncFrame();
});

function handleToggle(): void {
  stopRepeatingAlarm();
  unlockAudio();
  const settings = engine.getSettings();
  const wasRunning = engine.getSnapshot().isRunning;
  engine.toggle(Date.now());
  const nextSnap = engine.getSnapshot();
  logEvent('timer', wasRunning ? `Pausado (${nextSnap.step.label})` : `Iniciado (${nextSnap.step.label})`);

  if (!wasRunning) {
    if (settings.soundEnabled) {
      playStartSound();
    }
    hapticDropletStart(settings.hapticsEnabled);
    fluidOrb.triggerStartPulse();
    restartButtonWave('pulse-start');
    triggerTideMotion('is-tide-surge');
  } else {
    if (settings.soundEnabled) {
      playPauseSound();
    }
    hapticDropletPause(settings.hapticsEnabled);
    fluidOrb.triggerPausePulse();
    restartButtonWave('pulse-pause');
    triggerTideMotion('is-tide-recede');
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
  stopRepeatingAlarm();
  unlockAudio();
  const settings = engine.getSettings();
  const beforeSnap = engine.getSnapshot();
  const elapsedSec = Math.max(0, Math.round((beforeSnap.totalMs - beforeSnap.remainingMs) / 1000));
  historyEntries = recordHistoryEntry({
    timestamp: Date.now(),
    phase: beforeSnap.step.type,
    phaseLabel: beforeSnap.step.label,
    focusBlock: beforeSnap.step.focusBlock,
    plannedSeconds: Math.round(beforeSnap.totalMs / 1000),
    elapsedSeconds: elapsedSec,
    outcome: 'skipped',
  });

  hapticPhaseSwitch(settings.hapticsEnabled);
  engine.nextPhase(Date.now(), true);
  logEvent('timer', `Siguiente fase: ${beforeSnap.step.label} → ${engine.getSnapshot().step.label}`);
  if (settings.soundEnabled) {
    playPhaseTransitionSound(engine.getSnapshot().step.type);
  }
  fluidOrb.triggerStartPulse();
  restartButtonWave('pulse-start');
  triggerTideMotion('is-tide-surge');
  render(true);

  if (historyDialog.open) {
    renderHistoryDialog();
  }

  if (settings.notificationsEnabled && !hasRequestedNotificationPermission) {
    hasRequestedNotificationPermission = true;
    void ensureNotificationPermission().then((granted) => {
      if (granted) {
        const snap = engine.getSnapshot();
        syncNotification(snap, formatTime(snap.remainingMs), true);
      }
    });
  }
}

function handlePreviousPhase(): boolean {
  const beforeSnap = engine.getSnapshot();
  if (beforeSnap.stepIndex <= 0) {
    return false;
  }
  stopRepeatingAlarm();
  unlockAudio();
  const settings = engine.getSettings();

  hapticPhaseSwitch(settings.hapticsEnabled);
  engine.previousPhase(Date.now(), beforeSnap.isRunning);
  const nextSnap = engine.getSnapshot();
  logEvent('timer', `Fase anterior: ${beforeSnap.step.label} → ${nextSnap.step.label}`);
  if (settings.soundEnabled) {
    playPhaseTransitionSound(nextSnap.step.type);
  }
  if (nextSnap.isRunning) {
    fluidOrb.triggerStartPulse();
    restartButtonWave('pulse-start');
    triggerTideMotion('is-tide-surge');
  } else {
    fluidOrb.triggerPausePulse();
  }
  render(true);

  if (historyDialog.open) {
    renderHistoryDialog();
  }
  return true;
}

function isPhaseAtFull(snap = engine.getSnapshot()): boolean {
  return !snap.isRunning && snap.remainingMs >= snap.totalMs - 250;
}

function handleReset(): void {
  const beforeSnap = engine.getSnapshot();
  if (!isAlarmRinging && isPhaseAtFull(beforeSnap)) {
    triggerTimerResetSink();
    return;
  }
  stopRepeatingAlarm();
  unlockAudio();
  const settings = engine.getSettings();
  const elapsedSec = Math.round((beforeSnap.totalMs - beforeSnap.remainingMs) / 1000);
  if (elapsedSec >= 1) {
    historyEntries = recordHistoryEntry({
      timestamp: Date.now(),
      phase: beforeSnap.step.type,
      phaseLabel: beforeSnap.step.label,
      focusBlock: beforeSnap.step.focusBlock,
      plannedSeconds: Math.round(beforeSnap.totalMs / 1000),
      elapsedSeconds: elapsedSec,
      outcome: 'reset',
    });
  }

  if (settings.soundEnabled) {
    playResetSound();
  }
  hapticDropletPause(settings.hapticsEnabled);
  engine.resetPhase();
  logEvent('timer', `Fase reiniciada (${beforeSnap.step.label})`);
  fluidOrb.triggerPausePulse();
  triggerTideMotion('is-tide-recede');
  render();

  if (historyDialog.open) {
    renderHistoryDialog();
  }
}

function handleResetCycle(): void {
  stopRepeatingAlarm();
  unlockAudio();
  const settings = engine.getSettings();
  const beforeSnap = engine.getSnapshot();
  const elapsedSec = Math.round((beforeSnap.totalMs - beforeSnap.remainingMs) / 1000);
  if (elapsedSec >= 1) {
    historyEntries = recordHistoryEntry({
      timestamp: Date.now(),
      phase: beforeSnap.step.type,
      phaseLabel: beforeSnap.step.label,
      focusBlock: beforeSnap.step.focusBlock,
      plannedSeconds: Math.round(beforeSnap.totalMs / 1000),
      elapsedSeconds: elapsedSec,
      outcome: 'reset',
    });
  }

  if (settings.soundEnabled) {
    playResetSound();
  }
  hapticDropletPause(settings.hapticsEnabled);
  engine.resetCycle();
  logEvent('timer', `Ciclo reiniciado desde ${beforeSnap.step.label}`);
  fluidOrb.triggerPausePulse();
  triggerTideMotion('is-tide-recede');

  if (cycleSpinTimer !== null) {
    window.clearTimeout(cycleSpinTimer);
    cycleSpinTimer = null;
  }
  btnResetCycle.classList.remove('is-rewinding');
  void btnResetCycle.getBoundingClientRect();
  btnResetCycle.classList.add('is-rewinding');
  cycleSpinTimer = window.setTimeout(() => {
    btnResetCycle.classList.remove('is-rewinding');
    cycleSpinTimer = null;
  }, 400);

  render();

  if (historyDialog.open) {
    renderHistoryDialog();
  }
}

function handleToggleSound(): void {
  unlockAudio();
  hapticTap(engine.getSettings().hapticsEnabled);
  const current = engine.getSettings();
  const nextEnabled = !current.soundEnabled;
  if (!nextEnabled) {
    stopRepeatingAlarm();
  }
  applySettings({ soundEnabled: nextEnabled });
}

function triggerSettingsRipple(mode: 'is-rippling' | 'is-returning'): void {
  if (settingsRippleTimer !== null) {
    window.clearTimeout(settingsRippleTimer);
    settingsRippleTimer = null;
  }
  settingsRippleWrap.classList.remove('is-rippling', 'is-returning');
  void settingsRippleWrap.getBoundingClientRect();
  settingsRippleWrap.classList.add(mode);
  settingsRippleTimer = window.setTimeout(
    () => {
      settingsRippleWrap.classList.remove('is-rippling', 'is-returning');
      settingsRippleTimer = null;
    },
    mode === 'is-rippling' ? 760 : 340,
  );
}

type SettingsTabId = 'time' | 'alerts' | 'system';

function setActiveSettingsTab(tabId: SettingsTabId): void {
  for (const btn of settingsTabButtons) {
    const isMatch = btn.dataset.settingsTab === tabId;
    btn.classList.toggle('is-active', isMatch);
    btn.setAttribute('aria-selected', String(isMatch));
  }
  for (const panel of settingsPanels) {
    const isMatch = panel.dataset.settingsPanel === tabId;
    setHidden(panel, !isMatch);
  }
  settingsPanelsContainer.scrollTop = 0;
}

for (const btn of settingsTabButtons) {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.settingsTab;
    if (tab !== 'time' && tab !== 'alerts' && tab !== 'system') {
      return;
    }
    hapticTap(engine.getSettings().hapticsEnabled);
    setActiveSettingsTab(tab);
  });
}

function openSettings(): void {
  clearAodIdleTimer();
  if (settingsCloseTimer !== null) {
    window.clearTimeout(settingsCloseTimer);
    settingsCloseTimer = null;
  }
  if (settingsOpenTimer !== null) {
    window.clearTimeout(settingsOpenTimer);
    settingsOpenTimer = null;
  }
  setActiveSettingsTab('time');
  renderSettingsControls(engine.getSettings());
  triggerSettingsRipple('is-rippling');
  settingsDialog.classList.remove('is-closing', 'is-opening');
  if (!settingsDialog.open) {
    settingsDialog.showModal();
  }
  void settingsDialog.getBoundingClientRect();
  settingsDialog.classList.add('is-opening');
  settingsOpenTimer = window.setTimeout(() => {
    settingsDialog.classList.remove('is-opening');
    settingsOpenTimer = null;
  }, 360);
}

function closeSettings(): void {
  if (!settingsDialog.open || settingsCloseTimer !== null) {
    return;
  }
  if (settingsOpenTimer !== null) {
    window.clearTimeout(settingsOpenTimer);
    settingsOpenTimer = null;
  }
  triggerSettingsRipple('is-returning');
  settingsDialog.classList.remove('is-opening');
  void settingsDialog.getBoundingClientRect();
  settingsDialog.classList.add('is-closing');
  settingsCloseTimer = window.setTimeout(() => {
    settingsCloseTimer = null;
    settingsDialog.classList.remove('is-closing');
    if (settingsDialog.open) {
      settingsDialog.close();
    }
    scheduleAodIdleCheck();
  }, 190);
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
btnStopAlarm.addEventListener('click', () => {
  hapticDropletPause(engine.getSettings().hapticsEnabled);
  stopRepeatingAlarm(true);
});
btnNext.addEventListener('click', handleNextPhase);
btnReset.addEventListener('click', handleReset);
btnResetCycle.addEventListener('click', handleResetCycle);
btnSound.addEventListener('click', handleToggleSound);
btnSettings.addEventListener('click', () => {
  hapticDropletStart(engine.getSettings().hapticsEnabled);
  openSettings();
});

btnHistory.addEventListener('click', () => {
  hapticDropletStart(engine.getSettings().hapticsEnabled);
  openHistory();
});

btnCloseHistory.addEventListener('click', closeHistory);
btnDoneHistory.addEventListener('click', closeHistory);

historyDialog.addEventListener('click', (event) => {
  if (event.target === historyDialog) {
    closeHistory();
  }
});

for (const btn of historyFilterButtons) {
  btn.addEventListener('click', () => {
    const nextFilter = btn.dataset.filter;
    if (nextFilter !== 'all' && nextFilter !== 'focus' && nextFilter !== 'breaks') {
      return;
    }
    hapticTap(engine.getSettings().hapticsEnabled);
    historyFilter = nextFilter;
    renderHistoryDialog();
  });
}

btnClearHistory.addEventListener('click', () => {
  if (historyEntries.length === 0) {
    return;
  }
  hapticTap(engine.getSettings().hapticsEnabled);
  if (clearConfirmTimer === null) {
    btnClearHistory.classList.add('is-confirming');
    btnClearHistory.textContent = '¿Seguro? Tocar otra vez';
    clearConfirmTimer = window.setTimeout(() => {
      resetClearHistoryConfirm();
    }, 3000);
    return;
  }
  historyEntries = clearHistory();
  resetClearHistoryConfirm();
  renderHistoryDialog();
});

btnPin.addEventListener('click', async () => {
  hapticTap(engine.getSettings().hapticsEnabled);
  const pinned = await toggleAlwaysOnTop();
  btnPin.setAttribute('aria-pressed', String(pinned));
  btnPin.title = pinned ? 'Quitar siempre visible' : 'Siempre visible';
});

btnDownload.addEventListener('click', () => {
  clearAodIdleTimer();
  hapticTap(engine.getSettings().hapticsEnabled);
  if (!downloadDialog.open) {
    downloadDialog.showModal();
  }
});

btnCloseDownload.addEventListener('click', () => {
  if (downloadDialog.open) {
    downloadDialog.close();
  }
  scheduleAodIdleCheck();
});

downloadDialog.addEventListener('click', (event) => {
  if (event.target === downloadDialog) {
    downloadDialog.close();
    scheduleAodIdleCheck();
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
inputSessions.addEventListener('change', () =>
  readDurationInput(inputSessions, 'sessionsBeforeLongBreak'),
);
inputAlarmRepeats.addEventListener('change', () => {
  if (engine.getSettings().autoAdvance) {
    inputAlarmRepeats.value = String(engine.getSettings().alarmRepeatCount);
    return;
  }
  const limits = DURATION_LIMITS.alarmRepeatCount;
  const fallback = engine.getSettings().alarmRepeatCount;
  const clamped = clampDuration(inputAlarmRepeats.value, limits.min, limits.max, fallback);
  inputAlarmRepeats.value = String(clamped);
  applySettings({ alarmRepeatCount: clamped, repeatAlarm: true });
});

for (const btn of stepperButtons) {
  btn.addEventListener('click', () => {
    if (btn.disabled) return;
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
    } else if (targetId === 'input-sessions') {
      const next = clampDuration(
        engine.getSettings().sessionsBeforeLongBreak + delta,
        DURATION_LIMITS.sessionsBeforeLongBreak.min,
        DURATION_LIMITS.sessionsBeforeLongBreak.max,
        4,
      );
      applySettings({ sessionsBeforeLongBreak: next });
    } else if (targetId === 'input-alarm-repeats') {
      if (engine.getSettings().autoAdvance) return;
      const next = clampDuration(
        engine.getSettings().alarmRepeatCount + delta,
        DURATION_LIMITS.alarmRepeatCount.min,
        DURATION_LIMITS.alarmRepeatCount.max,
        15,
      );
      applySettings({ alarmRepeatCount: next, repeatAlarm: true });
    }
  });
}

toggleAutoAdvance.addEventListener('click', () => {
  hapticTap(engine.getSettings().hapticsEnabled);
  const nextAuto = !engine.getSettings().autoAdvance;
  if (nextAuto) {
    applySettings({ autoAdvance: true, repeatAlarm: false });
    if (isAlarmRinging) {
      stopRepeatingAlarm();
    }
  } else {
    applySettings({ autoAdvance: false });
  }
});

toggleSound.addEventListener('click', () => {
  unlockAudio();
  hapticTap(engine.getSettings().hapticsEnabled);
  const nextEnabled = !engine.getSettings().soundEnabled;
  if (!nextEnabled) {
    stopRepeatingAlarm();
  }
  applySettings({ soundEnabled: nextEnabled });
});

inputVolume.addEventListener('input', () => {
  const val = clampDuration(inputVolume.value, 0, 100, 85);
  setSoundVolume(val);
  setNativeAlarmVolume(val);
  if (val === 0) {
    stopRepeatingAlarm();
  }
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

for (const btn of soundProfileButtons) {
  btn.addEventListener('click', () => {
    const raw = btn.dataset.soundProfile;
    if (
      raw !== 'rhodes' &&
      raw !== 'bowl' &&
      raw !== 'marimba' &&
      raw !== 'minimal' &&
      raw !== 'stone'
    ) {
      return;
    }
    const id = raw as SoundProfileId;
    unlockAudio();
    hapticTap(engine.getSettings().hapticsEnabled);
    const current = engine.getSettings();
    applySettings({
      soundProfile: id,
      ...(!current.soundEnabled ? { soundEnabled: true } : {}),
    });
    if (engine.getSettings().soundVolume > 0) {
      playStartSound();
    }
  });
}

toggleRepeatAlarm.addEventListener('click', () => {
  if (engine.getSettings().autoAdvance) {
    return;
  }
  hapticTap(engine.getSettings().hapticsEnabled);
  const nextVal = !engine.getSettings().repeatAlarm;
  applySettings({ repeatAlarm: nextVal });
  if (!nextVal && isAlarmRinging) {
    stopRepeatingAlarm();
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

toggleAlarmHaptics.addEventListener('click', () => {
  const nextEnabled = !engine.getSettings().alarmHapticsEnabled;
  applySettings({ alarmHapticsEnabled: nextEnabled });
  if (nextEnabled) {
    hapticAlarmWaterDrops(true, '');
  }
});

toggleGestureOnly.addEventListener('click', () => {
  hapticTap(engine.getSettings().hapticsEnabled);
  applySettings({ gestureOnlyMode: !engine.getSettings().gestureOnlyMode });
});

toggleAod.addEventListener('click', () => {
  hapticTap(engine.getSettings().hapticsEnabled);
  const nextEnabled = !engine.getSettings().aodEnabled;
  applySettings({ aodEnabled: nextEnabled });
  if (!nextEnabled) {
    clearAodIdleTimer();
    clearAodPreviewTimer();
    if (isAodActive) {
      exitAodMode();
    }
  } else {
    scheduleAodIdleCheck();
  }
});

toggleAodLock.addEventListener('click', () => {
  if (!engine.getSettings().aodEnabled) {
    return;
  }
  hapticTap(engine.getSettings().hapticsEnabled);
  applySettings({ aodOnLockEnabled: !engine.getSettings().aodOnLockEnabled });
});

for (const btn of aodTimeoutButtons) {
  btn.addEventListener('click', () => {
    if (!engine.getSettings().aodEnabled) {
      return;
    }
    const raw = Number(btn.dataset.aodTimeout);
    if (raw !== 15 && raw !== 30 && raw !== 60) {
      return;
    }
    hapticTap(engine.getSettings().hapticsEnabled);
    applySettings({ aodTimeoutSeconds: raw as AodTimeoutSeconds });
    scheduleAodIdleCheck();
  });
}

btnPreviewAod.addEventListener('click', () => {
  if (!engine.getSettings().aodEnabled) {
    return;
  }
  hapticTap(engine.getSettings().hapticsEnabled);
  closeSettings();
  clearAodPreviewTimer();
  aodPreviewTimer = window.setTimeout(() => {
    aodPreviewTimer = null;
    enterAodMode(true);
  }, 220);
});

const ORB_SWIPE_ACTIVATE_PX = 12;
const ORB_SWIPE_COMMIT_PX = 56;
const ORB_SWIPE_MAX_DRAG_PX = 68;
const ORB_SWIPE_FLICK_MIN_PX = 34;
const ORB_SWIPE_FLICK_VELOCITY = 0.45;
const ORB_TAP_MAX_DURATION_MS = 450;
const ORB_TAP_MAX_MOVE_PX = 12;
const ORB_HOLD_VISUAL_DELAY_MS = 180;
const ORB_HOLD_MID_HAPTIC_MS = 590;
const ORB_HOLD_RESET_MS = 1000;

let orbSwipePointerId: number | null = null;
let orbSwipeStartX = 0;
let orbSwipeStartY = 0;
let orbSwipeStartTime = 0;
let orbSwipeActive = false;
let orbSwipeCanceled = false;
let orbSwipeReadyHapticFired = false;
let orbHoldVisualTimer: number | null = null;
let orbHoldMidHapticTimer: number | null = null;
let orbHoldResetTimer: number | null = null;
let orbHoldRafId: number | null = null;
let orbLongPressTriggered = false;
let timerSwipeAnimTimer: number | null = null;

function clearOrbHoldTimers(): void {
  if (orbHoldVisualTimer !== null) {
    window.clearTimeout(orbHoldVisualTimer);
    orbHoldVisualTimer = null;
  }
  if (orbHoldMidHapticTimer !== null) {
    window.clearTimeout(orbHoldMidHapticTimer);
    orbHoldMidHapticTimer = null;
  }
  if (orbHoldResetTimer !== null) {
    window.clearTimeout(orbHoldResetTimer);
    orbHoldResetTimer = null;
  }
  if (orbHoldRafId !== null) {
    window.cancelAnimationFrame(orbHoldRafId);
    orbHoldRafId = null;
  }
  fluidOrb.setHoldProgress(null);
  orbStage.classList.remove('is-holding', 'is-sink-noop');
}

let orbSwipeMoveRafId: number | null = null;
let pendingSwipeX = 0;
let pendingSwipeProgress = 0;
let timerAnimRafId: number | null = null;

function resetOrbSwipeVisual(): void {
  clearOrbHoldTimers();
  if (orbSwipeMoveRafId !== null) {
    window.cancelAnimationFrame(orbSwipeMoveRafId);
    orbSwipeMoveRafId = null;
  }
  orbStage.classList.remove(
    'is-pressing',
    'is-sink-noop',
    'is-swiping',
  );
  timerDisplay.style.transform = '';
  timerDisplay.style.opacity = '';
  orbSwipePointerId = null;
  orbSwipeActive = false;
  orbSwipeCanceled = false;
  orbSwipeReadyHapticFired = false;
}

function restartTimerDisplayAnim(
  className: 'is-swipe-in-left' | 'is-swipe-in-right' | 'is-reset-pop' | 'is-reset-sink',
  durationMs: number,
): void {
  if (timerSwipeAnimTimer !== null) {
    window.clearTimeout(timerSwipeAnimTimer);
    timerSwipeAnimTimer = null;
  }
  if (timerAnimRafId !== null) {
    window.cancelAnimationFrame(timerAnimRafId);
    timerAnimRafId = null;
  }
  timerDisplay.classList.remove('is-swipe-in-left', 'is-swipe-in-right', 'is-reset-pop', 'is-reset-sink');
  timerAnimRafId = window.requestAnimationFrame(() => {
    timerAnimRafId = null;
    timerDisplay.classList.add(className);
    timerSwipeAnimTimer = window.setTimeout(() => {
      timerDisplay.classList.remove(className);
      timerSwipeAnimTimer = null;
    }, durationMs);
  });
}

function triggerTimerSwipeIn(direction: 'left' | 'right'): void {
  restartTimerDisplayAnim(direction === 'left' ? 'is-swipe-in-left' : 'is-swipe-in-right', 320);
}

function triggerTimerResetPop(): void {
  restartTimerDisplayAnim('is-reset-pop', 320);
}

function triggerTimerResetSink(): void {
  restartTimerDisplayAnim('is-reset-sink', 300);
}

function finishOrbSwipe(event: PointerEvent, canceled: boolean): void {
  if (orbLongPressTriggered) {
    orbLongPressTriggered = false;
    resetOrbSwipeVisual();
    return;
  }
  if (event.pointerId !== orbSwipePointerId) {
    return;
  }
  if (orbStage.hasPointerCapture(event.pointerId)) {
    try {
      orbStage.releasePointerCapture(event.pointerId);
    } catch {
      // Ignorar si la captura ya se liberó
    }
  }
  const wasActive = orbSwipeActive;
  const wasCanceled = orbSwipeCanceled;
  const dx = event.clientX - orbSwipeStartX;
  const dy = event.clientY - orbSwipeStartY;
  const elapsed = Math.max(1, performance.now() - orbSwipeStartTime);
  resetOrbSwipeVisual();
  if (canceled || isAlarmRinging || isAodActive) {
    return;
  }
  if (!wasActive) {
    if (
      !wasCanceled &&
      Math.abs(dx) < ORB_TAP_MAX_MOVE_PX &&
      Math.abs(dy) < ORB_TAP_MAX_MOVE_PX &&
      elapsed < ORB_TAP_MAX_DURATION_MS &&
      Date.now() >= aodWakeGuardUntil
    ) {
      handleToggle();
    }
    return;
  }
  const absDx = Math.abs(dx);
  const velocity = absDx / elapsed;
  if (
    absDx >= ORB_SWIPE_COMMIT_PX ||
    (absDx >= ORB_SWIPE_FLICK_MIN_PX && velocity >= ORB_SWIPE_FLICK_VELOCITY)
  ) {
    if (dx < 0) {
      handleNextPhase();
      triggerTimerSwipeIn('left');
    } else if (handlePreviousPhase()) {
      triggerTimerSwipeIn('right');
    }
  }
}

orbStage.addEventListener('pointerdown', (event: PointerEvent) => {
  if (
    isAodActive ||
    Date.now() < aodWakeGuardUntil ||
    isAlarmRinging ||
    settingsDialog.open ||
    historyDialog.open ||
    downloadDialog.open ||
    orbSwipePointerId !== null
  ) {
    return;
  }
  if (event.pointerType === 'mouse' && event.button !== 0) {
    return;
  }
  if (event.target instanceof Element && event.target.closest('#alarm-ripple-wrap')) {
    return;
  }
  clearOrbHoldTimers();
  orbLongPressTriggered = false;
  orbSwipePointerId = event.pointerId;
  orbSwipeStartX = event.clientX;
  orbSwipeStartY = event.clientY;
  orbSwipeStartTime = performance.now();
  orbSwipeActive = false;
  orbSwipeCanceled = false;
  orbSwipeReadyHapticFired = false;
  orbStage.classList.add('is-pressing');

  const phaseIsFull = isPhaseAtFull();
  if (phaseIsFull) {
    orbHoldVisualTimer = window.setTimeout(() => {
      orbHoldVisualTimer = null;
      if (orbSwipePointerId === null || orbSwipeActive || orbSwipeCanceled) {
        return;
      }
      orbStage.classList.add('is-sink-noop');
    }, ORB_HOLD_VISUAL_DELAY_MS);
    return;
  }

  orbHoldVisualTimer = window.setTimeout(() => {
    orbHoldVisualTimer = null;
    if (orbSwipePointerId === null || orbSwipeActive || orbSwipeCanceled) {
      return;
    }
    orbStage.classList.add('is-holding');
    hapticTap(engine.getSettings().hapticsEnabled);
    const holdStart = performance.now();
    const fillDuration = ORB_HOLD_RESET_MS - ORB_HOLD_VISUAL_DELAY_MS;
    const animateHoldRing = (now: number) => {
      if (orbSwipePointerId === null || orbSwipeActive || orbSwipeCanceled) {
        orbHoldRafId = null;
        fluidOrb.setHoldProgress(null);
        return;
      }
      const ratio = Math.min(1, Math.max(0, (now - holdStart) / fillDuration));
      fluidOrb.setHoldProgress(ratio);
      if (ratio < 1) {
        orbHoldRafId = window.requestAnimationFrame(animateHoldRing);
      } else {
        orbHoldRafId = null;
      }
    };
    fluidOrb.setHoldProgress(0.01);
    orbHoldRafId = window.requestAnimationFrame(animateHoldRing);
  }, ORB_HOLD_VISUAL_DELAY_MS);

  orbHoldMidHapticTimer = window.setTimeout(() => {
    orbHoldMidHapticTimer = null;
    if (orbSwipePointerId === null || orbSwipeActive || orbSwipeCanceled) {
      return;
    }
    hapticTap(engine.getSettings().hapticsEnabled);
  }, ORB_HOLD_MID_HAPTIC_MS);

  orbHoldResetTimer = window.setTimeout(() => {
    orbHoldResetTimer = null;
    if (orbSwipePointerId === null || orbSwipeActive || orbSwipeCanceled) {
      return;
    }
    orbLongPressTriggered = true;
    resetOrbSwipeVisual();
    handleReset();
    triggerTimerResetPop();
  }, ORB_HOLD_RESET_MS);
});

orbStage.addEventListener('pointermove', (event: PointerEvent) => {
  if (event.pointerId !== orbSwipePointerId || orbSwipeCanceled) {
    return;
  }
  const dx = event.clientX - orbSwipeStartX;
  const dy = event.clientY - orbSwipeStartY;
  if (Math.abs(dx) >= ORB_TAP_MAX_MOVE_PX || Math.abs(dy) >= ORB_TAP_MAX_MOVE_PX) {
    clearOrbHoldTimers();
  }
  if (!orbSwipeActive) {
    if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) {
      orbSwipeCanceled = true;
      orbStage.classList.remove('is-pressing');
      return;
    }
    if (Math.abs(dx) < ORB_SWIPE_ACTIVATE_PX || Math.abs(dx) <= Math.abs(dy) * 1.15) {
      return;
    }
    orbSwipeActive = true;
    orbStage.classList.remove('is-pressing');
    orbStage.classList.add('is-swiping');
    try {
      orbStage.setPointerCapture(event.pointerId);
    } catch {
      // Ignorar si el puntero no admite captura
    }
  }
  const isPrev = dx > 0;
  const absDx = Math.abs(dx);
  if (isPrev && engine.getSnapshot().stepIndex <= 0) {
    pendingSwipeX = Math.min(20, absDx * 0.22);
    pendingSwipeProgress = 0;
    if (orbSwipeMoveRafId === null) {
      orbSwipeMoveRafId = window.requestAnimationFrame(() => {
        orbSwipeMoveRafId = null;
        timerDisplay.style.transform = `translate3d(${pendingSwipeX.toFixed(1)}px, 0, 0)`;
        timerDisplay.style.opacity = (1 - pendingSwipeProgress * 0.38).toFixed(3);
      });
    }
    orbSwipeReadyHapticFired = false;
    return;
  }
  const sign = isPrev ? 1 : -1;
  pendingSwipeX = sign * Math.min(ORB_SWIPE_MAX_DRAG_PX, absDx * 0.65);
  pendingSwipeProgress = Math.min(1, absDx / ORB_SWIPE_COMMIT_PX);
  if (orbSwipeMoveRafId === null) {
    orbSwipeMoveRafId = window.requestAnimationFrame(() => {
      orbSwipeMoveRafId = null;
      timerDisplay.style.transform = `translate3d(${pendingSwipeX.toFixed(1)}px, 0, 0)`;
      timerDisplay.style.opacity = (1 - pendingSwipeProgress * 0.38).toFixed(3);
    });
  }
  const ready = absDx >= ORB_SWIPE_COMMIT_PX;
  if (ready && !orbSwipeReadyHapticFired) {
    orbSwipeReadyHapticFired = true;
    hapticTap(engine.getSettings().hapticsEnabled);
  } else if (!ready) {
    orbSwipeReadyHapticFired = false;
  }
});

orbStage.addEventListener('pointerup', (event: PointerEvent) => finishOrbSwipe(event, false));
orbStage.addEventListener('pointercancel', (event: PointerEvent) => finishOrbSwipe(event, true));
orbStage.addEventListener('contextmenu', (event: Event) => {
  event.preventDefault();
});

function handleAodTapExit(event: Event): void {
  if (!isAodActive) {
    return;
  }
  aodWakeGuardUntil = Date.now() + 450;
  event.stopPropagation();
  if (event.cancelable) {
    event.preventDefault();
  }
  exitAodMode();
}

aodOverlay.addEventListener('pointerdown', handleAodTapExit);
aodOverlay.addEventListener('touchstart', handleAodTapExit, { passive: false });
aodOverlay.addEventListener('click', handleAodTapExit);

function showDiagnosticsStatus(message: string): void {
  if (diagnosticsStatusTimer !== null) {
    window.clearTimeout(diagnosticsStatusTimer);
    diagnosticsStatusTimer = null;
  }
  diagnosticsStatus.textContent = message;
  diagnosticsStatus.hidden = false;
  diagnosticsStatusTimer = window.setTimeout(() => {
    diagnosticsStatus.hidden = true;
    diagnosticsStatusTimer = null;
  }, 4500);
}

async function buildCurrentDiagnosticReport(): Promise<string> {
  const snap = engine.getSnapshot();
  const settings = engine.getSettings();
  const nativeReport = await getNativeDiagnosticReport();
  return buildDiagnosticReport({
    appVersion: APP_VERSION,
    platform: getPlatformName(),
    nativeReport,
    stateSummary: {
      phase: snap.step.type,
      phaseLabel: snap.step.label,
      isRunning: snap.isRunning,
      isAlarmRinging,
      isAodActive,
      remainingMs: Math.round(snap.remainingMs),
      totalMs: Math.round(snap.totalMs),
      focusMinutes: settings.focusMinutes,
      shortBreakMinutes: settings.shortBreakMinutes,
      longBreakMinutes: settings.longBreakMinutes,
      sessionsBeforeLongBreak: settings.sessionsBeforeLongBreak,
      autoAdvance: settings.autoAdvance,
      soundEnabled: settings.soundEnabled,
      soundVolume: settings.soundVolume,
      soundProfile: settings.soundProfile,
      repeatAlarm: settings.repeatAlarm,
      alarmRepeatCount: settings.alarmRepeatCount,
      notificationsEnabled: settings.notificationsEnabled,
      hapticsEnabled: settings.hapticsEnabled,
      alarmHapticsEnabled: settings.alarmHapticsEnabled,
      aodEnabled: settings.aodEnabled,
      aodTimeoutSeconds: settings.aodTimeoutSeconds,
      aodOnLockEnabled: settings.aodOnLockEnabled,
      gestureOnlyMode: settings.gestureOnlyMode,
    },
  });
}

async function copyTextToClipboard(text: string): Promise<void> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  document.body.removeChild(textarea);
  if (!copied) {
    throw new Error('Portapapeles no disponible');
  }
}

btnExportLogs.addEventListener('click', async () => {
  hapticTap(engine.getSettings().hapticsEnabled);
  btnExportLogs.disabled = true;
  try {
    const filename = getLogFilename();
    const report = await buildCurrentDiagnosticReport();
    const result = await exportDiagnosticFile(filename, report);
    if (result.canceled) {
      showDiagnosticsStatus('Exportación cancelada');
    } else if (result.method === 'android-share') {
      showDiagnosticsStatus('Logs listos para compartir');
    } else if (result.method === 'electron-save') {
      showDiagnosticsStatus('Logs guardados');
    } else {
      showDiagnosticsStatus('Archivo de logs descargado');
    }
  } catch (err) {
    logError('diagnostics', 'Error al exportar logs', err);
    showDiagnosticsStatus('No se pudieron exportar los logs');
  } finally {
    btnExportLogs.disabled = false;
  }
});

btnCopyLogs.addEventListener('click', async () => {
  hapticTap(engine.getSettings().hapticsEnabled);
  btnCopyLogs.disabled = true;
  try {
    const report = await buildCurrentDiagnosticReport();
    await copyTextToClipboard(report);
    showDiagnosticsStatus('Logs copiados al portapapeles');
  } catch (err) {
    logError('diagnostics', 'Error al copiar logs', err);
    showDiagnosticsStatus('No se pudieron copiar los logs');
  } finally {
    btnCopyLogs.disabled = false;
  }
});

// Captura global para salir de AOD al tocar cualquier píxel y bloquear clics fantasma debajo
document.addEventListener(
  'pointerdown',
  (event) => {
    if (isAodActive) {
      handleAodTapExit(event);
      return;
    }
    scheduleAodIdleCheck();
  },
  { capture: true },
);

for (const guardEvent of ['click', 'pointerup', 'touchend'] as const) {
  document.addEventListener(
    guardEvent,
    (event) => {
      if (Date.now() < aodWakeGuardUntil) {
        event.stopPropagation();
        if (event.cancelable) {
          event.preventDefault();
        }
      }
    },
    { capture: true, passive: false },
  );
}

document.addEventListener(
  'wheel',
  () => {
    if (!isAodActive) {
      scheduleAodIdleCheck();
    }
  },
  { passive: true },
);

// Re-sincronizar inmediatamente al regresar desde segundo plano
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    updateBackgroundInterval(engine.getSnapshot().isRunning);
    syncFrame();
    scheduleAodIdleCheck();
  } else {
    flushPendingHistory();
    flushNativeNotificationSync();
    updateBackgroundInterval(engine.getSnapshot().isRunning);
    clearAodIdleTimer();
    if (isAodActive && !isCapacitorNative() && Date.now() > aodLockTransitionUntil) {
      exitAodMode();
    }
  }
});

window.addEventListener('pagehide', () => {
  flushPendingHistory();
});

// Atajos de teclado (Espacio, N, R, ,, H)
document.addEventListener('keydown', (event) => {
  if (isAodActive) {
    event.preventDefault();
    event.stopPropagation();
    exitAodMode();
    return;
  }

  scheduleAodIdleCheck();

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

  if (isAlarmRinging && (event.code === 'Escape' || event.code === 'Space')) {
    event.preventDefault();
    stopRepeatingAlarm();
    return;
  }

  if (settingsDialog.open || downloadDialog.open || historyDialog.open) {
    if (settingsDialog.open && event.key === ',') {
      event.preventDefault();
      closeSettings();
    } else if (historyDialog.open && event.key.toLowerCase() === 'h') {
      event.preventDefault();
      closeHistory();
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
  } else if (lower === 'h') {
    event.preventDefault();
    openHistory();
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
    } else if (action === 'stopAlarm') {
      stopNativeAlarm();
      stopRepeatingAlarm(true);
    }
  });

  subscribeNativeAodEvents((event) => {
    if (event.type === 'lockEnter') {
      aodLockTransitionUntil = Date.now() + 2600;
      if (!isAodActive) {
        enterAodMode(true);
      } else {
        lastNativeAodStateKey = '';
        syncNativeAodState(engine.getSnapshot());
      }
      return;
    }
    if (event.type === 'lockExit') {
      aodLockTransitionUntil = 0;
      exitAodMode(true);
      return;
    }
    if (event.type === 'light' && isAodActive && typeof event.opacity === 'number') {
      aodOverlay.style.setProperty('--aod-opacity', event.opacity.toFixed(2));
    }
  });

  const initialSettings = engine.getSettings();
  setSoundVolume(initialSettings.soundVolume);
  setSoundProfile(initialSettings.soundProfile);
  syncNativeAodConfig({
    enabled: initialSettings.aodEnabled,
    lockScreenAod: initialSettings.aodEnabled && initialSettings.aodOnLockEnabled,
  });
  renderSettingsControls(initialSettings);
  render();
  prewarmTideWaveCache();
  scheduleAodIdleCheck();
}

void bootstrap();
