export type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'EVENT';

export interface LogEntry {
  ts: string;
  level: LogLevel;
  source: string;
  message: string;
  detail?: string;
}

export interface DiagnosticReportContext {
  appVersion: string;
  platform: string;
  stateSummary?: Record<string, unknown>;
  nativeReport?: string;
}

const LOG_STORAGE_KEY = 'simple-pomodoro.logs.v1';
const MAX_ENTRIES = 400;
const MAX_DETAIL_LEN = 2000;
const MAX_MESSAGE_LEN = 500;

let initialized = false;
let cachedEntries: LogEntry[] | null = null;
let originalConsoleError: ((...args: unknown[]) => void) | null = null;
let originalConsoleWarn: ((...args: unknown[]) => void) | null = null;

function truncate(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen)}… [truncado]`;
}

function serializeDetail(detail: unknown): string | undefined {
  if (detail === undefined || detail === null) return undefined;
  if (detail instanceof Error) {
    const base = detail.stack || `${detail.name}: ${detail.message}`;
    return truncate(base, MAX_DETAIL_LEN);
  }
  if (typeof detail === 'string') {
    const trimmed = detail.trim();
    return trimmed ? truncate(trimmed, MAX_DETAIL_LEN) : undefined;
  }
  try {
    return truncate(JSON.stringify(detail), MAX_DETAIL_LEN);
  } catch {
    return truncate(String(detail), MAX_DETAIL_LEN);
  }
}

function formatConsoleArgs(args: unknown[]): { message: string; detail?: string } {
  const parts: string[] = [];
  let errorStack: string | undefined;

  for (const arg of args) {
    if (arg instanceof Error) {
      parts.push(`${arg.name}: ${arg.message}`);
      if (arg.stack && !errorStack) {
        errorStack = arg.stack;
      }
    } else if (typeof arg === 'string') {
      parts.push(arg);
    } else {
      try {
        parts.push(JSON.stringify(arg));
      } catch {
        parts.push(String(arg));
      }
    }
  }

  return {
    message: truncate(parts.join(' ').trim() || '(sin mensaje)', MAX_MESSAGE_LEN),
    detail: errorStack ? truncate(errorStack, MAX_DETAIL_LEN) : undefined,
  };
}

function loadEntries(): LogEntry[] {
  if (cachedEntries) return cachedEntries;
  try {
    const raw = window.localStorage.getItem(LOG_STORAGE_KEY);
    if (!raw) {
      cachedEntries = [];
      return cachedEntries;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      cachedEntries = parsed.slice(-MAX_ENTRIES).filter(
        (item): item is LogEntry =>
          Boolean(item) &&
          typeof item.ts === 'string' &&
          typeof item.level === 'string' &&
          typeof item.source === 'string' &&
          typeof item.message === 'string',
      );
      return cachedEntries;
    }
  } catch {
    // Ignorar corrupción o restricciones de localStorage
  }
  cachedEntries = [];
  return cachedEntries;
}

function saveEntries(entries: LogEntry[]): void {
  try {
    window.localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Si se alcanza la cuota, conservar solo la mitad más reciente
    try {
      const trimmed = entries.slice(-Math.floor(MAX_ENTRIES / 2));
      cachedEntries = trimmed;
      window.localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // Nunca romper la app por fallo de almacenamiento
    }
  }
}

const SAVE_LOGS_DEBOUNCE_MS = 600;
let saveLogsTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
let logsDirty = false;

export function flushPendingLogs(): void {
  if (saveLogsTimer !== null) {
    globalThis.clearTimeout(saveLogsTimer);
    saveLogsTimer = null;
  }
  if (logsDirty && cachedEntries) {
    logsDirty = false;
    saveEntries(cachedEntries);
  }
}

function scheduleSaveLogs(): void {
  logsDirty = true;
  if (saveLogsTimer !== null) {
    globalThis.clearTimeout(saveLogsTimer);
  }
  saveLogsTimer = globalThis.setTimeout(() => {
    saveLogsTimer = null;
    if (logsDirty && cachedEntries) {
      logsDirty = false;
      saveEntries(cachedEntries);
    }
  }, SAVE_LOGS_DEBOUNCE_MS);
}

function appendEntry(level: LogLevel, source: string, message: string, detail?: unknown): void {
  const entries = loadEntries();
  const entry: LogEntry = {
    ts: new Date().toISOString(),
    level,
    source: truncate(source, 48),
    message: truncate(message, MAX_MESSAGE_LEN),
  };
  const serialized = serializeDetail(detail);
  if (serialized) {
    entry.detail = serialized;
  }
  entries.push(entry);
  if (entries.length > MAX_ENTRIES) {
    entries.splice(0, entries.length - MAX_ENTRIES);
  }
  if (level === 'ERROR') {
    logsDirty = false;
    if (saveLogsTimer !== null) {
      globalThis.clearTimeout(saveLogsTimer);
      saveLogsTimer = null;
    }
    saveEntries(entries);
  } else {
    scheduleSaveLogs();
  }
}

export function logInfo(source: string, message: string, detail?: unknown): void {
  appendEntry('INFO', source, message, detail);
}

export function logEvent(source: string, message: string, detail?: unknown): void {
  appendEntry('EVENT', source, message, detail);
}

export function logWarn(source: string, message: string, detail?: unknown): void {
  appendEntry('WARN', source, message, detail);
}

export function logError(source: string, message: string, detail?: unknown): void {
  appendEntry('ERROR', source, message, detail);
}

export function initLogger(appVersion: string, platform: string): void {
  if (initialized) return;
  initialized = true;

  logInfo('boot', `Inicio de Simple Pomodoro v${appVersion}`, {
    platform,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    visibility: document.visibilityState,
    userAgent: navigator.userAgent,
  });

  window.addEventListener('error', (event) => {
    const location =
      event.filename ? `${event.filename}:${event.lineno}:${event.colno}` : 'unknown';
    const detail =
      event.error instanceof Error
        ? event.error.stack || `${event.error.name}: ${event.error.message}\n@ ${location}`
        : `@ ${location}`;
    logError('window.error', event.message || 'Error no controlado', detail);
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    if (reason instanceof Error) {
      logError('unhandledrejection', `${reason.name}: ${reason.message}`, reason.stack);
    } else {
      logError('unhandledrejection', 'Promesa rechazada sin capturar', reason);
    }
  });

  document.addEventListener('visibilitychange', () => {
    logEvent('lifecycle', `visibilitychange → ${document.visibilityState}`);
    if (document.visibilityState !== 'visible') {
      flushPendingLogs();
    }
  });

  window.addEventListener('pagehide', (event) => {
    logEvent('lifecycle', 'pagehide', { persisted: event.persisted });
    flushPendingLogs();
  });

  originalConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    originalConsoleError?.(...args);
    const { message, detail } = formatConsoleArgs(args);
    appendEntry('ERROR', 'console.error', message, detail);
  };

  originalConsoleWarn = console.warn.bind(console);
  console.warn = (...args: unknown[]) => {
    originalConsoleWarn?.(...args);
    const { message, detail } = formatConsoleArgs(args);
    appendEntry('WARN', 'console.warn', message, detail);
  };
}

export function getLogFilename(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    '-',
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join('');
  return `simple-pomodoro-logs-${stamp}.txt`;
}

export function buildDiagnosticReport(context: DiagnosticReportContext): string {
  flushPendingLogs();
  const now = new Date();
  const lines: string[] = [
    '================================================',
    'Simple Pomodoro — Reporte de Diagnóstico',
    '================================================',
    `Versión: ${context.appVersion}`,
    `Plataforma: ${context.platform}`,
    `Fecha (ISO): ${now.toISOString()}`,
    `Fecha (local): ${now.toLocaleString()}`,
    `Viewport: ${window.innerWidth}x${window.innerHeight} (DPR ${window.devicePixelRatio || 1})`,
    `User-Agent: ${navigator.userAgent}`,
  ];

  if (context.stateSummary) {
    lines.push(`Estado actual: ${JSON.stringify(context.stateSummary)}`);
  }

  lines.push('');
  lines.push('=== LOGS NATIVOS / CIERRES INESPERADOS ===');
  if (context.nativeReport && context.nativeReport.trim()) {
    lines.push(context.nativeReport.trim());
  } else {
    lines.push('(sin reporte nativo disponible en esta plataforma)');
  }

  lines.push('');
  lines.push('=== LOGS DE LA APLICACIÓN (JS) ===');
  const entries = loadEntries();
  if (entries.length === 0) {
    lines.push('(sin registros guardados)');
  } else {
    for (const entry of entries) {
      lines.push(`[${entry.ts}] [${entry.level}] [${entry.source}] ${entry.message}`);
      if (entry.detail) {
        const indented = entry.detail
          .split('\n')
          .map((l) => `    ${l}`)
          .join('\n');
        lines.push(indented);
      }
    }
  }

  lines.push('');
  return lines.join('\n');
}
