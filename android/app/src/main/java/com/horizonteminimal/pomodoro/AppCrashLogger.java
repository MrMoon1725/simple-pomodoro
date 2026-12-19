package com.horizonteminimal.pomodoro;

import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Process;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

public final class AppCrashLogger {
    private static final String CRASH_FILE = "native_crashes.log";
    private static final String EVENTS_FILE = "native_events.log";
    private static final int MAX_CRASH_BYTES = 64 * 1024;
    private static final int MAX_EVENTS_BYTES = 48 * 1024;
    private static final int MAX_LOGCAT_BYTES = 24 * 1024;
    private static final AtomicBoolean INSTALLED = new AtomicBoolean(false);
    private static final Object FILE_LOCK = new Object();

    private static Context appContext;
    private static Thread.UncaughtExceptionHandler previousHandler;

    private AppCrashLogger() {}

    public static void install(Context context) {
        if (context == null) {
            return;
        }
        appContext = context.getApplicationContext();
        if (!INSTALLED.compareAndSet(false, true)) {
            return;
        }

        previousHandler = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, throwable) -> {
            try {
                writeCrashSync(appContext, thread, throwable);
            } catch (Throwable ignored) {
                // Evitar recursión si falla la escritura del log de cierre
            }
            if (previousHandler != null) {
                previousHandler.uncaughtException(thread, throwable);
            }
        });

        logEvent(appContext, "AppCrashLogger", "Handler de cierres instalado");
    }

    public static void logEvent(Context context, String tag, String message) {
        if (context == null) {
            return;
        }
        try {
            String line = "[" + nowIso() + "] [" + tag + "] " + message + "\n";
            appendWithCap(new File(context.getApplicationContext().getFilesDir(), EVENTS_FILE), line, MAX_EVENTS_BYTES);
        } catch (Throwable ignored) {
            // Nunca interrumpir la app por errores de logging
        }
    }

    private static void writeCrashSync(Context context, Thread thread, Throwable throwable) {
        if (context == null || throwable == null) {
            return;
        }
        StringWriter sw = new StringWriter();
        PrintWriter pw = new PrintWriter(sw);
        throwable.printStackTrace(pw);
        pw.flush();

        StringBuilder sb = new StringBuilder();
        sb.append("------------------------------------------------\n");
        sb.append("Timestamp: ").append(nowIso()).append('\n');
        sb.append(formatAppDeviceInfo(context)).append('\n');
        sb.append("Thread: ").append(thread != null ? thread.getName() : "unknown").append('\n');
        sb.append(sw).append('\n');

        appendWithCap(new File(context.getFilesDir(), CRASH_FILE), sb.toString(), MAX_CRASH_BYTES);
    }

    public static String collectNativeReport(Context context) {
        if (context == null) {
            return "(contexto Android nulo)";
        }
        Context ctx = context.getApplicationContext();
        StringBuilder sb = new StringBuilder();

        sb.append("--- Dispositivo y App ---\n");
        sb.append(formatAppDeviceInfo(ctx)).append('\n');

        sb.append("\n--- Historical Process Exit Reasons ---\n");
        sb.append(collectExitReasons(ctx));

        sb.append("\n--- Cierres Java registrados (").append(CRASH_FILE).append(") ---\n");
        String crashes = readFileTail(new File(ctx.getFilesDir(), CRASH_FILE), MAX_CRASH_BYTES);
        sb.append(crashes.isEmpty() ? "(sin cierres Java registrados)\n" : crashes);

        sb.append("\n--- Eventos nativos (").append(EVENTS_FILE).append(") ---\n");
        String events = readFileTail(new File(ctx.getFilesDir(), EVENTS_FILE), MAX_EVENTS_BYTES);
        sb.append(events.isEmpty() ? "(sin eventos nativos)\n" : events);

        sb.append("\n--- Logcat reciente ---\n");
        String logcat = collectRecentLogcat();
        sb.append(logcat.isEmpty() ? "(sin líneas de logcat relevantes)\n" : logcat);

        return sb.toString();
    }

    private static String formatAppDeviceInfo(Context context) {
        String versionName = "?";
        long versionCode = -1;
        try {
            PackageManager pm = context.getPackageManager();
            PackageInfo pi = pm.getPackageInfo(context.getPackageName(), 0);
            if (pi.versionName != null) {
                versionName = pi.versionName;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                versionCode = pi.getLongVersionCode();
            } else {
                //noinspection deprecation
                versionCode = pi.versionCode;
            }
        } catch (Throwable ignored) {
            // Ignorar
        }
        return "App: " + context.getPackageName()
            + " v" + versionName + " (" + versionCode + ")\n"
            + "Dispositivo: " + Build.MANUFACTURER + " " + Build.MODEL + "\n"
            + "Android: " + Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ")";
    }

    private static String collectExitReasons(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            return "(no disponible en Android < 11)\n";
        }
        try {
            ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
            if (am == null) {
                return "(ActivityManager no disponible)\n";
            }
            List<ApplicationExitInfo> exits = am.getHistoricalProcessExitReasons(context.getPackageName(), 0, 5);
            if (exits == null || exits.isEmpty()) {
                return "(sin salidas históricas registradas)\n";
            }
            StringBuilder sb = new StringBuilder();
            SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSZ", Locale.US);
            for (ApplicationExitInfo info : exits) {
                sb.append("- ")
                    .append(fmt.format(new Date(info.getTimestamp())))
                    .append(" | reason=").append(exitReasonName(info.getReason()))
                    .append(" (").append(info.getReason()).append(')')
                    .append(" | status=").append(info.getStatus())
                    .append(" | importance=").append(info.getImportance())
                    .append(" | desc=").append(info.getDescription() != null ? info.getDescription() : "-")
                    .append('\n');
            }
            return sb.toString();
        } catch (Throwable t) {
            return "(error leyendo exit reasons: " + t.getMessage() + ")\n";
        }
    }

    private static String exitReasonName(int reason) {
        switch (reason) {
            case ApplicationExitInfo.REASON_EXIT_SELF: return "EXIT_SELF";
            case ApplicationExitInfo.REASON_SIGNALED: return "SIGNALED";
            case ApplicationExitInfo.REASON_LOW_MEMORY: return "LOW_MEMORY";
            case ApplicationExitInfo.REASON_CRASH: return "CRASH";
            case ApplicationExitInfo.REASON_CRASH_NATIVE: return "CRASH_NATIVE";
            case ApplicationExitInfo.REASON_ANR: return "ANR";
            case ApplicationExitInfo.REASON_INITIALIZATION_FAILURE: return "INIT_FAILURE";
            case ApplicationExitInfo.REASON_PERMISSION_CHANGE: return "PERMISSION_CHANGE";
            case ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE: return "EXCESSIVE_RESOURCE";
            case ApplicationExitInfo.REASON_USER_REQUESTED: return "USER_REQUESTED";
            case ApplicationExitInfo.REASON_USER_STOPPED: return "USER_STOPPED";
            case ApplicationExitInfo.REASON_DEPENDENCY_DIED: return "DEPENDENCY_DIED";
            case ApplicationExitInfo.REASON_OTHER: return "OTHER";
            default: return "UNKNOWN";
        }
    }

    private static String collectRecentLogcat() {
        String pidStr = String.valueOf(Process.myPid());
        StringBuilder sb = new StringBuilder();
        java.lang.Process proc = null;
        try {
            proc = Runtime.getRuntime().exec(new String[]{"logcat", "-d", "-t", "200", "-v", "time"});
            try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(proc.getInputStream(), StandardCharsets.UTF_8)
            )) {
                String line;
                while ((line = reader.readLine()) != null) {
                    if (
                        line.contains(pidStr)
                        || line.contains("Pomodoro")
                        || line.contains("Capacitor")
                        || line.contains("AndroidRuntime")
                        || line.contains("FATAL")
                    ) {
                        sb.append(line).append('\n');
                    }
                }
            }
        } catch (Throwable ignored) {
            return "";
        } finally {
            if (proc != null) {
                proc.destroy();
            }
        }

        String result = sb.toString();
        byte[] bytes = result.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > MAX_LOGCAT_BYTES) {
            return new String(bytes, bytes.length - MAX_LOGCAT_BYTES, MAX_LOGCAT_BYTES, StandardCharsets.UTF_8);
        }
        return result;
    }

    private static void appendWithCap(File file, String content, int maxBytes) {
        synchronized (FILE_LOCK) {
            String existing = readFileTail(file, maxBytes);
            String combined = existing + content;
            byte[] bytes = combined.getBytes(StandardCharsets.UTF_8);
            int offset = bytes.length > maxBytes ? bytes.length - maxBytes : 0;
            try (FileOutputStream fos = new FileOutputStream(file, false)) {
                fos.write(bytes, offset, bytes.length - offset);
                fos.flush();
            } catch (Throwable ignored) {
                // Ignorar
            }
        }
    }

    private static String readFileTail(File file, int maxBytes) {
        if (!file.exists() || !file.isFile()) {
            return "";
        }
        try (FileInputStream fis = new FileInputStream(file)) {
            long len = file.length();
            if (len > maxBytes) {
                long skip = len - maxBytes;
                long skipped = fis.skip(skip);
                if (skipped < 0) {
                    return "";
                }
            }
            byte[] buffer = new byte[(int) Math.min(len, maxBytes)];
            int totalRead = 0;
            while (totalRead < buffer.length) {
                int r = fis.read(buffer, totalRead, buffer.length - totalRead);
                if (r < 0) break;
                totalRead += r;
            }
            return new String(buffer, 0, totalRead, StandardCharsets.UTF_8);
        } catch (Throwable ignored) {
            return "";
        }
    }

    private static String nowIso() {
        return new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSZ", Locale.US).format(new Date());
    }
}
