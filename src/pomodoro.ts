export type PhaseType = 'focus' | 'shortBreak' | 'longBreak';
export type SegmentState = 'completed' | 'active' | 'pending';
export type AodTimeoutSeconds = 15 | 30 | 60;
export type SoundProfileId = 'rhodes' | 'bowl' | 'marimba' | 'minimal' | 'stone';

export interface CycleStep {
  readonly index: number;
  readonly type: PhaseType;
  readonly label: string;
  readonly focusBlock: number;
}

export interface PomodoroSettings {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  sessionsBeforeLongBreak: number;
  autoAdvance: boolean;
  soundEnabled: boolean;
  soundVolume: number;
  soundProfile: SoundProfileId;
  repeatAlarm: boolean;
  alarmRepeatCount: number;
  notificationsEnabled: boolean;
  hapticsEnabled: boolean;
  alarmHapticsEnabled: boolean;
  aodEnabled: boolean;
  aodTimeoutSeconds: AodTimeoutSeconds;
  aodOnLockEnabled: boolean;
  gestureOnlyMode: boolean;
}

export interface PresetConfig {
  readonly id: 'classic' | 'deep' | 'sprint';
  readonly label: string;
  readonly focusMinutes: number;
  readonly shortBreakMinutes: number;
  readonly longBreakMinutes: number;
}

export interface PomodoroSnapshot {
  step: CycleStep;
  stepIndex: number;
  totalMs: number;
  remainingMs: number;
  endTimestamp: number | null;
  progress: number;
  isRunning: boolean;
  segmentStates: SegmentState[];
}

export interface TickResult {
  completed: boolean;
  completedPhase?: PhaseType;
  completedLabel?: string;
  completedEndTimestamp?: number | null;
  newStep: CycleStep;
}

export const STORAGE_KEY = 'simple_pomodoro_settings_v1';
const LEGACY_STORAGE_KEY = 'horizonte_minimal_settings_v1';

export const DURATION_LIMITS = {
  focusMinutes: { min: 1, max: 180 },
  shortBreakMinutes: { min: 1, max: 60 },
  longBreakMinutes: { min: 1, max: 90 },
  sessionsBeforeLongBreak: { min: 2, max: 8 },
  alarmRepeatCount: { min: 2, max: 60 },
} as const;

export const DEFAULT_SETTINGS: Readonly<PomodoroSettings> = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  sessionsBeforeLongBreak: 4,
  autoAdvance: false,
  soundEnabled: true,
  soundVolume: 85,
  soundProfile: 'rhodes',
  repeatAlarm: false,
  alarmRepeatCount: 15,
  notificationsEnabled: true,
  hapticsEnabled: true,
  alarmHapticsEnabled: true,
  aodEnabled: true,
  aodTimeoutSeconds: 15,
  aodOnLockEnabled: true,
  gestureOnlyMode: false,
};

export const PRESETS: readonly PresetConfig[] = [
  {
    id: 'classic',
    label: 'Clásico',
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
  },
  {
    id: 'deep',
    label: 'Profundo',
    focusMinutes: 50,
    shortBreakMinutes: 10,
    longBreakMinutes: 20,
  },
  {
    id: 'sprint',
    label: 'Rápido',
    focusMinutes: 15,
    shortBreakMinutes: 3,
    longBreakMinutes: 10,
  },
];

export function buildCycleSteps(sessionCount: number): CycleStep[] {
  const safeCount = clampDuration(
    sessionCount,
    DURATION_LIMITS.sessionsBeforeLongBreak.min,
    DURATION_LIMITS.sessionsBeforeLongBreak.max,
    DEFAULT_SETTINGS.sessionsBeforeLongBreak,
  );
  const steps: CycleStep[] = [];
  for (let block = 1; block <= safeCount; block += 1) {
    steps.push({
      index: (block - 1) * 2,
      type: 'focus',
      label: `ENFOQUE ${block}/${safeCount}`,
      focusBlock: block,
    });
    const isLast = block === safeCount;
    steps.push({
      index: (block - 1) * 2 + 1,
      type: isLast ? 'longBreak' : 'shortBreak',
      label: isLast ? 'DESCANSO LARGO' : 'DESCANSO CORTO',
      focusBlock: block,
    });
  }
  return steps;
}

export const CYCLE_STEPS: readonly CycleStep[] = buildCycleSteps(
  DEFAULT_SETTINGS.sessionsBeforeLongBreak,
);

export function clampDuration(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  const rounded = Math.round(num);
  return Math.max(min, Math.min(max, rounded));
}

export function sanitizeSettings(raw: Partial<PomodoroSettings> | null | undefined): PomodoroSettings {
  const autoAdvance =
    typeof raw?.autoAdvance === 'boolean' ? raw.autoAdvance : DEFAULT_SETTINGS.autoAdvance;
  const repeatAlarm = autoAdvance
    ? false
    : typeof raw?.repeatAlarm === 'boolean'
      ? raw.repeatAlarm
      : DEFAULT_SETTINGS.repeatAlarm;

  return {
    focusMinutes: clampDuration(
      raw?.focusMinutes,
      DURATION_LIMITS.focusMinutes.min,
      DURATION_LIMITS.focusMinutes.max,
      DEFAULT_SETTINGS.focusMinutes,
    ),
    shortBreakMinutes: clampDuration(
      raw?.shortBreakMinutes,
      DURATION_LIMITS.shortBreakMinutes.min,
      DURATION_LIMITS.shortBreakMinutes.max,
      DEFAULT_SETTINGS.shortBreakMinutes,
    ),
    longBreakMinutes: clampDuration(
      raw?.longBreakMinutes,
      DURATION_LIMITS.longBreakMinutes.min,
      DURATION_LIMITS.longBreakMinutes.max,
      DEFAULT_SETTINGS.longBreakMinutes,
    ),
    sessionsBeforeLongBreak: clampDuration(
      raw?.sessionsBeforeLongBreak,
      DURATION_LIMITS.sessionsBeforeLongBreak.min,
      DURATION_LIMITS.sessionsBeforeLongBreak.max,
      DEFAULT_SETTINGS.sessionsBeforeLongBreak,
    ),
    autoAdvance,
    soundEnabled:
      typeof raw?.soundEnabled === 'boolean' ? raw.soundEnabled : DEFAULT_SETTINGS.soundEnabled,
    soundVolume: clampDuration(
      raw?.soundVolume,
      0,
      100,
      DEFAULT_SETTINGS.soundVolume,
    ),
    soundProfile:
      raw?.soundProfile === 'rhodes' ||
      raw?.soundProfile === 'bowl' ||
      raw?.soundProfile === 'marimba' ||
      raw?.soundProfile === 'minimal' ||
      raw?.soundProfile === 'stone'
        ? raw.soundProfile
        : DEFAULT_SETTINGS.soundProfile,
    repeatAlarm,
    alarmRepeatCount: clampDuration(
      raw?.alarmRepeatCount,
      DURATION_LIMITS.alarmRepeatCount.min,
      DURATION_LIMITS.alarmRepeatCount.max,
      DEFAULT_SETTINGS.alarmRepeatCount,
    ),
    notificationsEnabled:
      typeof raw?.notificationsEnabled === 'boolean'
        ? raw.notificationsEnabled
        : DEFAULT_SETTINGS.notificationsEnabled,
    hapticsEnabled:
      typeof raw?.hapticsEnabled === 'boolean'
        ? raw.hapticsEnabled
        : DEFAULT_SETTINGS.hapticsEnabled,
    alarmHapticsEnabled:
      typeof raw?.alarmHapticsEnabled === 'boolean'
        ? raw.alarmHapticsEnabled
        : DEFAULT_SETTINGS.alarmHapticsEnabled,
    aodEnabled:
      typeof raw?.aodEnabled === 'boolean' ? raw.aodEnabled : DEFAULT_SETTINGS.aodEnabled,
    aodTimeoutSeconds:
      raw?.aodTimeoutSeconds === 15 ||
      raw?.aodTimeoutSeconds === 30 ||
      raw?.aodTimeoutSeconds === 60
        ? raw.aodTimeoutSeconds
        : DEFAULT_SETTINGS.aodTimeoutSeconds,
    aodOnLockEnabled:
      typeof raw?.aodOnLockEnabled === 'boolean'
        ? raw.aodOnLockEnabled
        : DEFAULT_SETTINGS.aodOnLockEnabled,
    gestureOnlyMode:
      typeof raw?.gestureOnlyMode === 'boolean'
        ? raw.gestureOnlyMode
        : DEFAULT_SETTINGS.gestureOnlyMode,
  };
}

const V3_GESTURE_DEFAULT_KEY = 'simple_pomodoro_v3_gesture_default';

export function loadSettings(defaultGestureOnly = false): PomodoroSettings {
  try {
    const raw =
      globalThis.localStorage?.getItem(STORAGE_KEY) ??
      globalThis.localStorage?.getItem(LEGACY_STORAGE_KEY);
    if (!raw) {
      if (defaultGestureOnly) {
        globalThis.localStorage?.setItem(V3_GESTURE_DEFAULT_KEY, '1');
      }
      return { ...DEFAULT_SETTINGS, gestureOnlyMode: defaultGestureOnly };
    }
    const parsed = JSON.parse(raw) as Partial<PomodoroSettings>;
    const sanitized = sanitizeSettings(parsed);
    if (
      defaultGestureOnly &&
      globalThis.localStorage?.getItem(V3_GESTURE_DEFAULT_KEY) !== '1'
    ) {
      sanitized.gestureOnlyMode = true;
      saveSettings(sanitized);
      globalThis.localStorage?.setItem(V3_GESTURE_DEFAULT_KEY, '1');
    }
    return sanitized;
  } catch {
    return { ...DEFAULT_SETTINGS, gestureOnlyMode: defaultGestureOnly };
  }
}

export function saveSettings(settings: PomodoroSettings): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(sanitizeSettings(settings)));
  } catch {
    // Ignorar errores de cuota o almacenamiento privado no disponible
  }
}

export function formatTime(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export class PomodoroEngine {
  private settings: PomodoroSettings;
  private cycleSteps: CycleStep[];
  private stepIndex = 0;
  private isRunning = false;
  private remainingMs: number;
  private endTimestamp: number | null = null;

  constructor(initialSettings: PomodoroSettings = DEFAULT_SETTINGS) {
    this.settings = sanitizeSettings(initialSettings);
    this.cycleSteps = buildCycleSteps(this.settings.sessionsBeforeLongBreak);
    this.remainingMs = this.getDurationMs(this.cycleSteps[0].type);
  }

  public getSettings(): PomodoroSettings {
    return { ...this.settings };
  }

  public getDurationMs(phase: PhaseType): number {
    switch (phase) {
      case 'focus':
        return this.settings.focusMinutes * 60_000;
      case 'shortBreak':
        return this.settings.shortBreakMinutes * 60_000;
      case 'longBreak':
        return this.settings.longBreakMinutes * 60_000;
    }
  }

  public getSegmentStates(): SegmentState[] {
    const count = this.settings.sessionsBeforeLongBreak;
    const states: SegmentState[] = [];
    for (let block = 1; block <= count; block += 1) {
      const focusStepIdx = (block - 1) * 2;
      if (this.stepIndex > focusStepIdx) {
        states.push('completed');
      } else if (this.stepIndex === focusStepIdx) {
        states.push('active');
      } else {
        states.push('pending');
      }
    }
    return states;
  }

  public getSnapshot(now: number = Date.now()): PomodoroSnapshot {
    const step = this.cycleSteps[this.stepIndex];
    const totalMs = this.getDurationMs(step.type);
    const remainingMs = this.isRunning && this.endTimestamp !== null
      ? Math.max(0, this.endTimestamp - now)
      : this.remainingMs;
    const progress = totalMs > 0 ? Math.max(0, Math.min(1, 1 - remainingMs / totalMs)) : 0;

    return {
      step,
      stepIndex: this.stepIndex,
      totalMs,
      remainingMs,
      endTimestamp: this.isRunning ? this.endTimestamp : null,
      progress,
      isRunning: this.isRunning,
      segmentStates: this.getSegmentStates(),
    };
  }

  public start(now: number = Date.now()): void {
    if (this.isRunning) {
      return;
    }
    if (this.remainingMs <= 0) {
      this.remainingMs = this.getDurationMs(this.cycleSteps[this.stepIndex].type);
    }
    this.isRunning = true;
    this.endTimestamp = now + this.remainingMs;
  }

  public pause(now: number = Date.now()): void {
    if (!this.isRunning) {
      return;
    }
    this.remainingMs = this.endTimestamp !== null ? Math.max(0, this.endTimestamp - now) : this.remainingMs;
    this.endTimestamp = null;
    this.isRunning = false;
  }

  public toggle(now: number = Date.now()): boolean {
    if (this.isRunning) {
      this.pause(now);
    } else {
      this.start(now);
    }
    return this.isRunning;
  }

  public resetPhase(): void {
    this.isRunning = false;
    this.endTimestamp = null;
    this.remainingMs = this.getDurationMs(this.cycleSteps[this.stepIndex].type);
  }

  public resetCycle(): CycleStep {
    this.stepIndex = 0;
    this.isRunning = false;
    this.endTimestamp = null;
    const first = this.cycleSteps[0];
    this.remainingMs = this.getDurationMs(first.type);
    return first;
  }

  public nextPhase(now: number = Date.now(), preserveRunning = false): CycleStep {
    this.stepIndex = (this.stepIndex + 1) % this.cycleSteps.length;
    const step = this.cycleSteps[this.stepIndex];
    this.remainingMs = this.getDurationMs(step.type);

    if (preserveRunning) {
      this.isRunning = true;
      this.endTimestamp = now + this.remainingMs;
    } else {
      this.isRunning = false;
      this.endTimestamp = null;
    }
    return step;
  }

  public previousPhase(now: number = Date.now(), preserveRunning = false): CycleStep | null {
    if (this.stepIndex <= 0) {
      return null;
    }
    this.stepIndex -= 1;
    const step = this.cycleSteps[this.stepIndex];
    this.remainingMs = this.getDurationMs(step.type);

    if (preserveRunning) {
      this.isRunning = true;
      this.endTimestamp = now + this.remainingMs;
    } else {
      this.isRunning = false;
      this.endTimestamp = null;
    }
    return step;
  }

  public getNextStep(): { step: CycleStep; durationMs: number } {
    const nextStep = this.cycleSteps[(this.stepIndex + 1) % this.cycleSteps.length];
    return { step: nextStep, durationMs: this.getDurationMs(nextStep.type) };
  }

  public jumpToFocusBlock(blockNumber: number): CycleStep {
    const clampedBlock = Math.max(
      1,
      Math.min(this.settings.sessionsBeforeLongBreak, Math.round(blockNumber)),
    );
    this.stepIndex = (clampedBlock - 1) * 2;
    const step = this.cycleSteps[this.stepIndex];
    this.isRunning = false;
    this.endTimestamp = null;
    this.remainingMs = this.getDurationMs(step.type);
    return step;
  }

  public updateSettings(partial: Partial<PomodoroSettings>): PomodoroSettings {
    const prev = this.settings;
    const prevType = this.cycleSteps[this.stepIndex]?.type ?? 'focus';
    const next = sanitizeSettings({ ...prev, ...partial });
    this.settings = next;
    this.cycleSteps = buildCycleSteps(next.sessionsBeforeLongBreak);

    let clamped = false;
    if (this.stepIndex >= this.cycleSteps.length) {
      this.stepIndex = 0;
      clamped = true;
    }

    const currentType = this.cycleSteps[this.stepIndex].type;
    const prevDuration =
      prevType === 'focus'
        ? prev.focusMinutes * 60_000
        : prevType === 'shortBreak'
          ? prev.shortBreakMinutes * 60_000
          : prev.longBreakMinutes * 60_000;
    const nextDuration = this.getDurationMs(currentType);

    if (!this.isRunning && (clamped || nextDuration !== prevDuration)) {
      this.remainingMs = nextDuration;
    }
    return this.getSettings();
  }

  public tick(now: number = Date.now()): TickResult {
    const currentStep = this.cycleSteps[this.stepIndex];
    if (!this.isRunning || this.endTimestamp === null) {
      return { completed: false, newStep: currentStep };
    }

    const left = this.endTimestamp - now;
    if (left > 0) {
      this.remainingMs = left;
      return { completed: false, newStep: currentStep };
    }

    const completedPhase = currentStep.type;
    const completedLabel = currentStep.label;
    const completedEndTimestamp = this.endTimestamp;
    const newStep = this.nextPhase(now, this.settings.autoAdvance);
    return {
      completed: true,
      completedPhase,
      completedLabel,
      completedEndTimestamp,
      newStep,
    };
  }
}
