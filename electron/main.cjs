'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const {
  app,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  dialog,
  ipcMain,
  nativeImage,
} = require('electron');

const APP_USER_MODEL_ID = 'com.simplepomodoro.app';
const MAX_MAIN_LOG_BYTES = 64 * 1024;

function getMainLogPath() {
  try {
    return path.join(app.getPath('userData'), 'electron-main.log');
  } catch {
    return null;
  }
}

function appendMainLog(level, source, message) {
  const logPath = getMainLogPath();
  if (!logPath) {
    return;
  }
  try {
    const line = `[${new Date().toISOString()}] [${level}] [${source}] ${message}\n`;
    let existing = '';
    if (fs.existsSync(logPath)) {
      existing = fs.readFileSync(logPath, 'utf8');
    }
    const buf = Buffer.from(existing + line, 'utf8');
    const slice = buf.length > MAX_MAIN_LOG_BYTES ? buf.subarray(buf.length - MAX_MAIN_LOG_BYTES) : buf;
    fs.writeFileSync(logPath, slice);
  } catch {
    // Nunca interrumpir la app por error de logging
  }
}

process.on('uncaughtException', (err) => {
  appendMainLog('ERROR', 'uncaughtException', err && err.stack ? err.stack : String(err));
});

process.on('unhandledRejection', (reason) => {
  const msg = reason instanceof Error && reason.stack ? reason.stack : String(reason);
  appendMainLog('ERROR', 'unhandledRejection', msg);
});

if (process.platform === 'win32') {
  app.setAppUserModelId(APP_USER_MODEL_ID);
}

let mainWindow = null;
let tray = null;
let activeStatusNotification = null;
let activeCompleteNotification = null;
let lastCompletionKey = '';
let lastCompleteAtMs = 0;
let lastTimerPayload = null;
let prevTimerState = {
  phaseLabel: null,
  isRunning: false,
  isAtStart: true,
  notificationsEnabled: true,
};

function getAssetPath(fileName) {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, fileName);
  }
  return path.join(__dirname, '..', 'build', fileName);
}

function ensureWindowsAppUserModelId() {
  if (process.platform !== 'win32') {
    return;
  }

  const keyPath = `HKCU\\Software\\Classes\\AppUserModelId\\${APP_USER_MODEL_ID}`;
  const iconPngPath = getAssetPath('icon.png');
  const entries = [
    ['/v', 'DisplayName', '/t', 'REG_SZ', '/d', 'Simple Pomodoro'],
    ['/v', 'IconUri', '/t', 'REG_SZ', '/d', iconPngPath],
    ['/v', 'IconBackgroundColor', '/t', 'REG_SZ', '/d', 'FF06140E'],
  ];

  for (const args of entries) {
    execFile('reg.exe', ['add', keyPath, ...args, '/f'], { windowsHide: true }, () => {
      // Ignorar errores de registro si la política del sistema lo restringe
    });
  }
}

function formatEndClock(endTimestamp) {
  if (!endTimestamp || !Number.isFinite(endTimestamp)) {
    return '';
  }
  try {
    return new Intl.DateTimeFormat('es', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(endTimestamp));
  } catch {
    const d = new Date(endTimestamp);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
}

function focusMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function sendTimerAction(action) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('timer:action', action);
  }
}

function closeStatusNotification() {
  if (activeStatusNotification) {
    try {
      activeStatusNotification.close();
    } catch {
      // Ignorar si ya fue cerrada por el sistema
    }
    activeStatusNotification = null;
  }
}

function closeCompleteNotification() {
  if (activeCompleteNotification) {
    try {
      activeCompleteNotification.close();
    } catch {
      // Ignorar si ya fue cerrada por el sistema
    }
    activeCompleteNotification = null;
  }
}

function showStatusNotification(payload) {
  if (!payload || !Notification.isSupported()) {
    return;
  }

  closeStatusNotification();

  let title = `${payload.formattedTime} · ${payload.phaseLabel}`;
  let body = `Listo para iniciar · Siguiente: ${payload.nextLabel}`;

  if (payload.isRunning) {
    const endClock = formatEndClock(payload.endTimestamp);
    body = endClock
      ? `En curso · Termina a las ${endClock} · Siguiente: ${payload.nextLabel}`
      : `En curso · Siguiente: ${payload.nextLabel}`;
  } else if (!payload.isAtStart) {
    title = `${payload.formattedTime} · ${payload.phaseLabel} (Pausado)`;
    body = `Temporizador en pausa · Siguiente: ${payload.nextLabel}`;
  }

  try {
    const notification = new Notification({
      id: 'simple-pomodoro-timer-status',
      groupId: 'simple-pomodoro-timer',
      title,
      body,
      icon: getAssetPath('icon.png'),
      silent: true,
    });
    notification.on('click', () => {
      focusMainWindow();
    });
    notification.on('close', () => {
      if (activeStatusNotification === notification) {
        activeStatusNotification = null;
      }
    });
    activeStatusNotification = notification;
    notification.show();
  } catch {
    activeStatusNotification = null;
  }
}

function showPhaseCompleteNotification(payload) {
  if (!payload || !payload.notificationsEnabled || !Notification.isSupported()) {
    return;
  }

  if (payload.completionKey && payload.completionKey === lastCompletionKey) {
    return;
  }
  lastCompletionKey = payload.completionKey || String(Date.now());
  lastCompleteAtMs = Date.now();

  closeStatusNotification();
  closeCompleteNotification();

  const title =
    payload.completedPhase === 'focus'
      ? `¡${payload.completedLabel} completado!`
      : payload.completedPhase === 'shortBreak'
        ? '¡Descanso corto terminado!'
        : '¡Descanso largo terminado!';
  const body = `Siguiente: ${payload.nextLabel} (${payload.nextFormattedTime})${payload.autoAdvance ? ' · En curso' : ''}`;

  try {
    const notification = new Notification({
      id: 'simple-pomodoro-phase-complete',
      groupId: 'simple-pomodoro-timer',
      title,
      body,
      icon: getAssetPath('icon.png'),
      silent: !payload.soundEnabled,
    });
    notification.on('click', () => {
      focusMainWindow();
    });
    notification.on('close', () => {
      if (activeCompleteNotification === notification) {
        activeCompleteNotification = null;
      }
    });
    activeCompleteNotification = notification;
    notification.show();
  } catch {
    activeCompleteNotification = null;
  }

  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isFocused()) {
    mainWindow.flashFrame(true);
  }
}

function getTrayStatusLabel(payload) {
  if (!payload) {
    return 'Simple Pomodoro · Listo';
  }
  if (payload.isRunning) {
    return `${payload.formattedTime} · ${payload.phaseLabel} (En curso)`;
  }
  if (!payload.isAtStart) {
    return `${payload.formattedTime} · ${payload.phaseLabel} (Pausado)`;
  }
  return `${payload.formattedTime} · ${payload.phaseLabel} (Listo)`;
}

function buildTrayMenu() {
  const payload = lastTimerPayload;
  const isRunning = Boolean(payload?.isRunning);

  return Menu.buildFromTemplate([
    {
      label: getTrayStatusLabel(payload),
      enabled: false,
    },
    { type: 'separator' },
    {
      label: isRunning ? 'Pausar' : 'Iniciar',
      click: () => sendTimerAction('toggle'),
    },
    {
      label: 'Siguiente fase',
      click: () => sendTimerAction('next'),
    },
    {
      label: 'Reiniciar fase',
      click: () => sendTimerAction('reset'),
    },
    {
      label: 'Mostrar notificación actual',
      enabled: Boolean(payload),
      click: () => {
        if (lastTimerPayload) {
          showStatusNotification(lastTimerPayload);
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Mostrar ventana',
      click: () => focusMainWindow(),
    },
    {
      label: 'Salir',
      click: () => app.quit(),
    },
  ]);
}

function createTray() {
  if (tray) {
    return;
  }

  const primaryIconPath = getAssetPath(process.platform === 'win32' ? 'icon.ico' : 'icon.png');
  const fallbackIconPath = getAssetPath('icon.png');

  try {
    let icon = nativeImage.createFromPath(primaryIconPath);
    if (icon.isEmpty()) {
      icon = nativeImage.createFromPath(fallbackIconPath);
    }
    tray = new Tray(icon);
    tray.setToolTip('Simple Pomodoro');
    tray.setContextMenu(buildTrayMenu());
    tray.on('click', () => {
      focusMainWindow();
    });
    tray.on('right-click', () => {
      if (tray && !tray.isDestroyed()) {
        tray.popUpContextMenu(buildTrayMenu());
      }
    });
  } catch {
    tray = null;
  }
}

function updateTaskbarProgress(payload) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  const progress = Math.max(0.01, Math.min(1, Number(payload?.progress) || 0));
  if (payload?.isRunning) {
    mainWindow.setProgressBar(progress, { mode: 'normal' });
  } else if (payload && !payload.isAtStart) {
    mainWindow.setProgressBar(progress, { mode: 'paused' });
  } else {
    mainWindow.setProgressBar(-1);
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    focusMainWindow();
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 920,
    height: 680,
    minWidth: 400,
    minHeight: 540,
    backgroundColor: '#06140E',
    title: 'Simple Pomodoro',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#06140E',
      symbolColor: '#FFFFFF',
      height: 48,
    },
    icon: getAssetPath('icon.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  mainWindow.setMenu(null);

  mainWindow.once('ready-to-show', () => {
    if (mainWindow) {
      mainWindow.show();
    }
  });

  mainWindow.on('focus', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.flashFrame(false);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    appendMainLog('ERROR', 'render-process-gone', JSON.stringify(details));
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

ipcMain.handle('window:get-always-on-top', () => {
  return mainWindow ? mainWindow.isAlwaysOnTop() : false;
});

ipcMain.handle('window:set-always-on-top', (_event, value) => {
  if (!mainWindow) return false;
  const flag = Boolean(value);
  mainWindow.setAlwaysOnTop(flag, 'floating');
  return mainWindow.isAlwaysOnTop();
});

ipcMain.handle('window:toggle-always-on-top', () => {
  if (!mainWindow) return false;
  const next = !mainWindow.isAlwaysOnTop();
  mainWindow.setAlwaysOnTop(next, 'floating');
  return mainWindow.isAlwaysOnTop();
});

ipcMain.handle('logs:get-main', () => {
  const lines = [
    `App: ${app.getName()} v${app.getVersion()}`,
    `Electron: ${process.versions.electron}`,
    `Chrome: ${process.versions.chrome}`,
    `Node: ${process.versions.node}`,
    `OS: ${process.platform} ${process.arch}`,
    '',
    '--- electron-main.log ---',
  ];
  const logPath = getMainLogPath();
  if (logPath && fs.existsSync(logPath)) {
    try {
      const content = fs.readFileSync(logPath, 'utf8').trim();
      lines.push(content || '(vacío)');
    } catch (err) {
      lines.push(`(error leyendo electron-main.log: ${err && err.message ? err.message : String(err)})`);
    }
  } else {
    lines.push('(sin errores registrados en proceso principal)');
  }
  return { report: lines.join('\n') };
});

ipcMain.handle('logs:export', async (_event, payload) => {
  const rawName = payload && typeof payload.filename === 'string' ? payload.filename : 'simple-pomodoro-logs.txt';
  const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'simple-pomodoro-logs.txt';
  const content = payload && typeof payload.content === 'string' ? payload.content : '';
  const defaultPath = path.join(app.getPath('downloads'), safeName);

  const result = await dialog.showSaveDialog(mainWindow || undefined, {
    title: 'Exportar logs de Simple Pomodoro',
    defaultPath,
    filters: [{ name: 'Archivo de texto', extensions: ['txt', 'log'] }],
  });

  if (result.canceled || !result.filePath) {
    return { exported: false, canceled: true, filePath: '' };
  }

  fs.writeFileSync(result.filePath, content, 'utf8');
  return { exported: true, canceled: false, filePath: result.filePath };
});

ipcMain.on('timer:sync', (_event, payload) => {
  if (!payload || typeof payload !== 'object') {
    return;
  }

  lastTimerPayload = payload;

  if (tray && !tray.isDestroyed()) {
    const tooltip = payload.isRunning
      ? `${payload.formattedTime} · ${payload.phaseLabel} (En curso) — Simple Pomodoro`
      : !payload.isAtStart
        ? `${payload.formattedTime} · ${payload.phaseLabel} (Pausado) — Simple Pomodoro`
        : `${payload.formattedTime} · ${payload.phaseLabel} — Simple Pomodoro`;
    tray.setToolTip(tooltip);
  }

  updateTaskbarProgress(payload);

  const stateChanged =
    prevTimerState.isRunning !== payload.isRunning ||
    prevTimerState.phaseLabel !== payload.phaseLabel ||
    prevTimerState.isAtStart !== payload.isAtStart ||
    prevTimerState.notificationsEnabled !== payload.notificationsEnabled;

  if (stateChanged && tray && !tray.isDestroyed()) {
    tray.setContextMenu(buildTrayMenu());
  }

  const startedOrResumed = !prevTimerState.isRunning && payload.isRunning;
  const phaseSwitchedWhileRunning =
    payload.isRunning &&
    prevTimerState.phaseLabel !== null &&
    prevTimerState.phaseLabel !== payload.phaseLabel &&
    Date.now() - lastCompleteAtMs >= 2000;
  const pausedMidSession =
    prevTimerState.isRunning && !payload.isRunning && !payload.isAtStart;

  if (!payload.notificationsEnabled || (!payload.isRunning && payload.isAtStart)) {
    closeStatusNotification();
  } else if (startedOrResumed || phaseSwitchedWhileRunning || pausedMidSession) {
    showStatusNotification(payload);
  }

  prevTimerState = {
    phaseLabel: payload.phaseLabel,
    isRunning: Boolean(payload.isRunning),
    isAtStart: Boolean(payload.isAtStart),
    notificationsEnabled: Boolean(payload.notificationsEnabled),
  };
});

ipcMain.on('timer:phase-complete', (_event, payload) => {
  showPhaseCompleteNotification(payload);
});

ipcMain.on('timer:clear', () => {
  closeStatusNotification();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setProgressBar(-1);
  }
});

ipcMain.on('window:set-phase-theme', (_event, theme) => {
  if (!mainWindow || mainWindow.isDestroyed() || !theme || typeof theme !== 'object') {
    return;
  }
  const bg = typeof theme.backgroundColor === 'string' ? theme.backgroundColor : '#06140E';
  try {
    mainWindow.setBackgroundColor(bg);
    if (typeof mainWindow.setTitleBarOverlay === 'function') {
      mainWindow.setTitleBarOverlay({
        color: bg,
        symbolColor: '#FFFFFF',
        height: 48,
      });
    }
  } catch {
    // Ignorar en plataformas que no admiten titleBarOverlay dinámico
  }
});

app.whenReady().then(() => {
  ensureWindowsAppUserModelId();
  createWindow();
  createTray();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  closeStatusNotification();
  closeCompleteNotification();
  if (tray && !tray.isDestroyed()) {
    tray.destroy();
    tray = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
