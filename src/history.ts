import type { PhaseType } from './pomodoro';

export type HistoryOutcome = 'completed' | 'skipped' | 'reset';

export interface HistoryEntry {
  id: string;
  timestamp: number;
  phase: PhaseType;
  phaseLabel: string;
  focusBlock: number;
  plannedSeconds: number;
  elapsedSeconds: number;
  outcome: HistoryOutcome;
}

export interface HistoryStats {
  todayFocusSeconds: number;
  todayCompletedFocus: number;
  totalFocusSeconds: number;
  totalBreakSeconds: number;
  totalSkipped: number;
  totalCompleted: number;
}

export const HISTORY_STORAGE_KEY = 'simple_pomodoro_history_v1';
const MAX_ENTRIES = 200;

const SHORT_MONTHS_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

function isValidPhase(value: unknown): value is PhaseType {
  return value === 'focus' || value === 'shortBreak' || value === 'longBreak';
}

function isValidOutcome(value: unknown): value is HistoryOutcome {
  return value === 'completed' || value === 'skipped' || value === 'reset';
}

function sanitizeEntry(raw: unknown): HistoryEntry | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.id !== 'string' ||
    typeof obj.timestamp !== 'number' ||
    !Number.isFinite(obj.timestamp) ||
    !isValidPhase(obj.phase) ||
    typeof obj.phaseLabel !== 'string' ||
    !isValidOutcome(obj.outcome)
  ) {
    return null;
  }

  const blockNum = Math.round(Number(obj.focusBlock));
  const focusBlock = Number.isFinite(blockNum) && blockNum >= 1 && blockNum <= 8 ? blockNum : 1;

  const plannedSeconds =
    typeof obj.plannedSeconds === 'number' && Number.isFinite(obj.plannedSeconds)
      ? Math.max(0, Math.round(obj.plannedSeconds))
      : 0;
  const elapsedSeconds =
    typeof obj.elapsedSeconds === 'number' && Number.isFinite(obj.elapsedSeconds)
      ? Math.max(0, Math.round(obj.elapsedSeconds))
      : 0;

  return {
    id: obj.id,
    timestamp: obj.timestamp,
    phase: obj.phase,
    phaseLabel: obj.phaseLabel,
    focusBlock,
    plannedSeconds,
    elapsedSeconds,
    outcome: obj.outcome,
  };
}

export function loadHistory(): HistoryEntry[] {
  try {
    const raw = globalThis.localStorage?.getItem(HISTORY_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const cleaned: HistoryEntry[] = [];
    for (const item of parsed) {
      const entry = sanitizeEntry(item);
      if (entry) {
        cleaned.push(entry);
      }
      if (cleaned.length >= MAX_ENTRIES) {
        break;
      }
    }
    return cleaned;
  } catch {
    return [];
  }
}

let cachedEntries: HistoryEntry[] | null = null;
let saveHistoryTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
let pendingSaveEntries: HistoryEntry[] | null = null;
const SAVE_HISTORY_DEBOUNCE_MS = 350;

export function saveHistory(entries: HistoryEntry[]): void {
  cachedEntries = entries.slice(0, MAX_ENTRIES);
  try {
    globalThis.localStorage?.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify(cachedEntries),
    );
  } catch {
    // Ignorar errores de cuota o almacenamiento privado no disponible
  }
}

export function flushPendingHistory(): void {
  if (saveHistoryTimer !== null) {
    globalThis.clearTimeout(saveHistoryTimer);
    saveHistoryTimer = null;
  }
  if (pendingSaveEntries !== null) {
    const toWrite = pendingSaveEntries;
    pendingSaveEntries = null;
    saveHistory(toWrite);
  }
}

function scheduleSaveHistory(entries: HistoryEntry[]): void {
  pendingSaveEntries = entries;
  if (saveHistoryTimer !== null) {
    globalThis.clearTimeout(saveHistoryTimer);
  }
  saveHistoryTimer = globalThis.setTimeout(() => {
    saveHistoryTimer = null;
    if (pendingSaveEntries !== null) {
      const toWrite = pendingSaveEntries;
      pendingSaveEntries = null;
      saveHistory(toWrite);
    }
  }, SAVE_HISTORY_DEBOUNCE_MS);
}

export function recordHistoryEntry(entry: Omit<HistoryEntry, 'id'>): HistoryEntry[] {
  const fullEntry: HistoryEntry = {
    ...entry,
    id: `${entry.timestamp}-${Math.random().toString(36).slice(2, 7)}`,
    plannedSeconds: Math.max(0, Math.round(entry.plannedSeconds)),
    elapsedSeconds: Math.max(0, Math.round(entry.elapsedSeconds)),
  };
  const base = cachedEntries ?? loadHistory();
  const updated = [fullEntry, ...base].slice(0, MAX_ENTRIES);
  cachedEntries = updated;
  scheduleSaveHistory(updated);
  return updated;
}

export function clearHistory(): HistoryEntry[] {
  if (saveHistoryTimer !== null) {
    globalThis.clearTimeout(saveHistoryTimer);
    saveHistoryTimer = null;
  }
  pendingSaveEntries = null;
  cachedEntries = [];
  try {
    globalThis.localStorage?.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    // Ignorar errores de almacenamiento
  }
  return [];
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function computeHistoryStats(
  entries: HistoryEntry[],
  now: number = Date.now(),
): HistoryStats {
  const today = new Date(now);
  let todayFocusSeconds = 0;
  let todayCompletedFocus = 0;
  let totalFocusSeconds = 0;
  let totalBreakSeconds = 0;
  let totalSkipped = 0;
  let totalCompleted = 0;

  for (const entry of entries) {
    if (entry.outcome === 'completed') {
      totalCompleted += 1;
    } else if (entry.outcome === 'skipped') {
      totalSkipped += 1;
    }
    if (entry.phase === 'focus') {
      totalFocusSeconds += entry.elapsedSeconds;
      if (isSameLocalDay(new Date(entry.timestamp), today)) {
        todayFocusSeconds += entry.elapsedSeconds;
        if (entry.outcome === 'completed') {
          todayCompletedFocus += 1;
        }
      }
    } else {
      totalBreakSeconds += entry.elapsedSeconds;
    }
  }

  return {
    todayFocusSeconds,
    todayCompletedFocus,
    totalFocusSeconds,
    totalBreakSeconds,
    totalSkipped,
    totalCompleted,
  };
}

export function formatDurationCompact(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe === 0) {
    return '0 min';
  }
  if (safe < 60) {
    return `${safe} s`;
  }
  if (safe < 3600) {
    return `${Math.floor(safe / 60)} min`;
  }
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  return `${hours} h ${mins} min`;
}

export function formatClockPair(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatHistoryTimestamp(timestamp: number, now: number = Date.now()): string {
  const date = new Date(timestamp);
  const today = new Date(now);
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);

  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const timePart = `${hh}:${mm}`;

  if (isSameLocalDay(date, today)) {
    return `Hoy · ${timePart}`;
  }
  if (isSameLocalDay(date, yesterday)) {
    return `Ayer · ${timePart}`;
  }
  const day = String(date.getDate()).padStart(2, '0');
  const month = SHORT_MONTHS_ES[date.getMonth()] ?? '';
  return `${day} ${month} · ${timePart}`;
}
