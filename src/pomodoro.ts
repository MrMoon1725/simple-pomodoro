export type PhaseType = 'focus' | 'shortBreak' | 'longBreak';
export type SegmentState = 'completed' | 'active' | 'pending';

export interface CycleStep {
  readonly index: number;
  readonly type: PhaseType;
  readonly label: string;
  readonly focusBlock: 1 | 2 | 3 | 4;
}

export interface PomodoroSettings {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  autoAdvance: boolean;
  soundEnabled: boolean;
  soundVolume: number;
  repeatAlarm: boolean;
  notificationsEnabled: boolean;
  hapticsEnabled: boolean;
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
  segmentStates: [SegmentState, SegmentState, SegmentState, SegmentState];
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
} as const;

export const DEFAULT_SETTINGS: Readonly<PomodoroSettings> = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  autoAdvance: false,
  soundEnabled: true,
  soundVolume: 85,
  repeatAlarm: false,
  notificationsEnabled: true,
  hapticsEnabled: true,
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

export const CYCLE_STEPS: readonly CycleStep[] = [
  { index: 0, type: 'focus', label: 'ENFOQUE 1/4', focusBlock: 1 },
  { index: 1, type: 'shortBreak', label: 'DESCANSO CORTO', focusBlock: 1 },
  { index: 2, type: 'focus', label: 'ENFOQUE 2/4', focusBlock: 2 },
  { index: 3, type: 'shortBreak', label: 'DESCANSO CORTO', focusBlock: 2 },
  { index: 4, type: 'focus', label: 'ENFOQUE 3/4', focusBlock: 3 },
  { index: 5, type: 'shortBreak', label: 'DESCANSO CORTO', focusBlock: 3 },
  { index: 6, type: 'focus', label: 'ENFOQUE 4/4', focusBlock: 4 },
  { index: 7, type: 'longBreak', label: 'DESCANSO LARGO', focusBlock: 4 },
];

export function clampDuration(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  const rounded = Math.round(num);
  return Math.max(min, Math.min(max, rounded));
}

export function sanitizeSettings(raw: Partial<PomodoroSettings> | null | undefined): PomodoroSettings {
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
    autoAdvance:
      typeof raw?.autoAdvance === 'boolean' ? raw.autoAdvance : DEFAULT_SETTINGS.autoAdvance,
    soundEnabled:
      typeof raw?.soundEnabled === 'boolean' ? raw.soundEnabled : DEFAULT_SETTINGS.soundEnabled,
    soundVolume: clampDuration(
      raw?.soundVolume,
      0,
      100,
      DEFAULT_SETTINGS.soundVolume,
    ),
    repeatAlarm:
      typeof raw?.repeatAlarm === 'boolean' ? raw.repeatAlarm : DEFAULT_SETTINGS.repeatAlarm,
    notificationsEnabled:
      typeof raw?.notificationsEnabled === 'boolean'
        ? raw.notificationsEnabled
        : DEFAULT_SETTINGS.notificationsEnabled,
    hapticsEnabled:
      typeof raw?.hapticsEnabled === 'boolean'
        ? raw.hapticsEnabled
        : DEFAULT_SETTINGS.hapticsEnabled,
  };
}

export function loadSettings(): PomodoroSettings {
  try {
    const raw =
      globalThis.localStorage?.getItem(STORAGE_KEY) ??
      globalThis.localStorage?.getItem(LEGACY_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_SETTINGS };
    }
    const parsed = JSON.parse(raw) as Partial<PomodoroSettings>;
    return sanitizeSettings(parsed);
  } catch {
    return { ...DEFAULT_SETTINGS };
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
  private stepIndex = 0;
  private isRunning = false;
  private remainingMs: number;
  private endTimestamp: number | null = null;

  constructor(initialSettings: PomodoroSettings = DEFAULT_SETTINGS) {
    this.settings = sanitizeSettings(initialSettings);
    this.remainingMs = this.getDurationMs(CYCLE_STEPS[0].type);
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

  public getSegmentStates(): [SegmentState, SegmentState, SegmentState, SegmentState] {
    const states: [SegmentState, SegmentState, SegmentState, SegmentState] = [
      'pending',
      'pending',
      'pending',
      'pending',
    ];
    for (let block = 1; block <= 4; block += 1) {
      const focusStepIdx = (block - 1) * 2;
      if (this.stepIndex > focusStepIdx) {
        states[block - 1] = 'completed';
      } else if (this.stepIndex === focusStepIdx) {
        states[block - 1] = 'active';
      } else {
        states[block - 1] = 'pending';
      }
    }
    return states;
  }

  public getSnapshot(now: number = Date.now()): PomodoroSnapshot {
    const step = CYCLE_STEPS[this.stepIndex];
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
      this.remainingMs = this.getDurationMs(CYCLE_STEPS[this.stepIndex].type);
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
    this.remainingMs = this.getDurationMs(CYCLE_STEPS[this.stepIndex].type);
  }

  public nextPhase(now: number = Date.now(), preserveRunning = false): CycleStep {
    this.stepIndex = (this.stepIndex + 1) % CYCLE_STEPS.length;
    const step = CYCLE_STEPS[this.stepIndex];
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
    const nextStep = CYCLE_STEPS[(this.stepIndex + 1) % CYCLE_STEPS.length];
    return { step: nextStep, durationMs: this.getDurationMs(nextStep.type) };
  }

  public jumpToFocusBlock(blockNumber: 1 | 2 | 3 | 4): CycleStep {
    this.stepIndex = (blockNumber - 1) * 2;
    const step = CYCLE_STEPS[this.stepIndex];
    this.isRunning = false;
    this.endTimestamp = null;
    this.remainingMs = this.getDurationMs(step.type);
    return step;
  }

  public updateSettings(partial: Partial<PomodoroSettings>): PomodoroSettings {
    const prev = this.settings;
    const next = sanitizeSettings({ ...prev, ...partial });
    this.settings = next;

    const currentType = CYCLE_STEPS[this.stepIndex].type;
    const prevDuration =
      currentType === 'focus'
        ? prev.focusMinutes * 60_000
        : currentType === 'shortBreak'
          ? prev.shortBreakMinutes * 60_000
          : prev.longBreakMinutes * 60_000;
    const nextDuration = this.getDurationMs(currentType);

    if (!this.isRunning && nextDuration !== prevDuration) {
      this.remainingMs = nextDuration;
    }
    return this.getSettings();
  }

  public tick(now: number = Date.now()): TickResult {
    const currentStep = CYCLE_STEPS[this.stepIndex];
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
