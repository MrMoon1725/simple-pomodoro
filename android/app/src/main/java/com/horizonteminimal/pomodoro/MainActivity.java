package com.horizonteminimal.pomodoro;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static volatile boolean sAodEnabled = true;
    private static volatile boolean sAodOnLockEnabled = true;
    private static volatile boolean sLockedAodSession = false;
    private static volatile boolean sWakeFromAodToLockScreen = false;

    private volatile boolean isForegroundActivity = false;
    private boolean swallowingAodWakeTouch = false;
    private long lastLockWakeElapsedMs = 0L;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock pendingWakeLock = null;
    private boolean screenReceiverRegistered = false;

    private float lastSafeTopDp = 0f;
    private float lastSafeBottomDp = 0f;
    private float lastSafeLeftDp = 0f;
    private float lastSafeRightDp = 0f;
    private String lastPushedSafeInsetsKey = "";

    private final BroadcastReceiver screenStateReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || intent.getAction() == null) {
                return;
            }
            String action = intent.getAction();
            if (Intent.ACTION_USER_PRESENT.equals(action)) {
                sLockedAodSession = false;
                sWakeFromAodToLockScreen = false;
                releasePendingWakeLock();
                setTurnScreenOnCompat(false);
                if (WaterHapticsPlugin.isAodCurrentlyActive()) {
                    WaterHapticsPlugin.exitAodImmediatelyFromUiThread(MainActivity.this);
                }
                syncShowWhenLockedFlag();
                return;
            }

            if (Intent.ACTION_SCREEN_OFF.equals(action)) {
                if (!isForegroundActivity || !sAodEnabled || !sAodOnLockEnabled) {
                    return;
                }
                if (sWakeFromAodToLockScreen) {
                    return;
                }
                long now = SystemClock.elapsedRealtime();
                if (!sLockedAodSession) {
                    sLockedAodSession = true;
                    lastLockWakeElapsedMs = now;
                    setShowWhenLockedCompat(true);
                    setTurnScreenOnCompat(true);
                    WaterHapticsPlugin.notifyLockAodTrigger("lockEnter");
                    AppCrashLogger.logEvent(
                        MainActivity.this,
                        "AOD",
                        "Bloqueo dentro de la app -> activando AOD sobre pantalla de bloqueo"
                    );
                    mainHandler.postDelayed(() -> {
                        if (!sLockedAodSession || isFinishing() || isDestroyed()) {
                            return;
                        }
                        try {
                            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                        } catch (Exception ignored) {
                            // Ignorar si la ventana no está lista
                        }
                        wakeBrieflyForLockAod(false);
                    }, 200L);
                } else {
                    if (now - lastLockWakeElapsedMs < 650L) {
                        return;
                    }
                    sLockedAodSession = false;
                    sWakeFromAodToLockScreen = true;
                    lastLockWakeElapsedMs = now;
                    releasePendingWakeLock();
                    setShowWhenLockedCompat(false);
                    setTurnScreenOnCompat(false);
                    WaterHapticsPlugin.exitAodImmediatelyFromUiThread(MainActivity.this);
                    AppCrashLogger.logEvent(
                        MainActivity.this,
                        "AOD",
                        "Segundo toque de bloqueo -> despertando fuera de AOD"
                    );
                    mainHandler.postDelayed(() -> {
                        if (!sWakeFromAodToLockScreen || isFinishing() || isDestroyed()) {
                            return;
                        }
                        wakeBrieflyForLockAod(true);
                    }, 180L);
                }
            }
        }
    };

    static void updateAodConfig(Activity activity, boolean enabled, boolean onLockEnabled) {
        sAodEnabled = enabled;
        sAodOnLockEnabled = onLockEnabled;
        if (activity instanceof MainActivity) {
            final MainActivity main = (MainActivity) activity;
            main.runOnUiThread(main::syncShowWhenLockedFlag);
        }
    }

    static void clearLockedAodSession(Activity activity) {
        sLockedAodSession = false;
        if (activity instanceof MainActivity) {
            final MainActivity main = (MainActivity) activity;
            main.runOnUiThread(() -> {
                main.releasePendingWakeLock();
                main.setTurnScreenOnCompat(false);
                main.syncShowWhenLockedFlag();
            });
        }
    }

    @Override
    public boolean dispatchTouchEvent(MotionEvent ev) {
        if (ev != null) {
            int action = ev.getActionMasked();
            if (action == MotionEvent.ACTION_DOWN && WaterHapticsPlugin.isAodCurrentlyActive()) {
                swallowingAodWakeTouch = true;
                sLockedAodSession = false;
                sWakeFromAodToLockScreen = false;
                releasePendingWakeLock();
                setTurnScreenOnCompat(false);
                WaterHapticsPlugin.exitAodImmediatelyFromUiThread(this);
                return true;
            }
            if (swallowingAodWakeTouch) {
                if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) {
                    swallowingAodWakeTouch = false;
                }
                return true;
            }
        }
        return super.dispatchTouchEvent(ev);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        AppCrashLogger.install(this);
        registerPlugin(TimerNotificationPlugin.class);
        registerPlugin(WaterHapticsPlugin.class);
        registerPlugin(DiagnosticsPlugin.class);
        super.onCreate(savedInstanceState);

        try {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        } catch (Exception ignored) {
            // Ignorar en dispositivos que restringen orientación por política del sistema
        }

        int initialBg = Color.parseColor("#06140E");
        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.getDecorView().setBackgroundColor(initialBg);

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            applyLegacyTransparentBars(window);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }

        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(window, window.getDecorView());
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);

        ViewCompat.setOnApplyWindowInsetsListener(window.getDecorView(), (view, windowInsets) -> {
            Insets insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            float density = getResources().getDisplayMetrics().density;
            if (density <= 0f) density = 1f;
            lastSafeTopDp = insets.top / density;
            lastSafeBottomDp = insets.bottom / density;
            lastSafeLeftDp = insets.left / density;
            lastSafeRightDp = insets.right / density;
            pushSafeAreaInsetsToWebView();
            return windowInsets;
        });

        IntentFilter filter = new IntentFilter();
        filter.addAction(Intent.ACTION_SCREEN_OFF);
        filter.addAction(Intent.ACTION_USER_PRESENT);
        try {
            ContextCompat.registerReceiver(
                this,
                screenStateReceiver,
                filter,
                ContextCompat.RECEIVER_NOT_EXPORTED
            );
            screenReceiverRegistered = true;
        } catch (Exception e) {
            AppCrashLogger.logEvent(this, "AOD", "No se pudo registrar receptor de bloqueo: " + e.getMessage());
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        isForegroundActivity = true;
        KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
        if (km == null || !km.isKeyguardLocked()) {
            sWakeFromAodToLockScreen = false;
            sLockedAodSession = false;
        }
        syncShowWhenLockedFlag();
        ViewCompat.requestApplyInsets(getWindow().getDecorView());
        pushSafeAreaInsetsToWebView();
    }

    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        isForegroundActivity = false;
        sLockedAodSession = false;
        sWakeFromAodToLockScreen = false;
        swallowingAodWakeTouch = false;
        releasePendingWakeLock();
        setShowWhenLockedCompat(false);
        setTurnScreenOnCompat(false);
        if (WaterHapticsPlugin.isAodCurrentlyActive()) {
            WaterHapticsPlugin.exitAodImmediatelyFromUiThread(this);
        }
    }

    @Override
    public void onStop() {
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null && pm.isInteractive()) {
            isForegroundActivity = false;
            sLockedAodSession = false;
            sWakeFromAodToLockScreen = false;
            swallowingAodWakeTouch = false;
            releasePendingWakeLock();
            setShowWhenLockedCompat(false);
            if (WaterHapticsPlugin.isAodCurrentlyActive()) {
                WaterHapticsPlugin.exitAodImmediatelyFromUiThread(this);
            }
        }
        super.onStop();
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        releasePendingWakeLock();
        if (screenReceiverRegistered) {
            try {
                unregisterReceiver(screenStateReceiver);
            } catch (Exception ignored) {
                // Ignorar si ya fue desregistrado
            }
            screenReceiverRegistered = false;
        }
        super.onDestroy();
    }

    private void syncShowWhenLockedFlag() {
        setShowWhenLockedCompat(isForegroundActivity && sAodEnabled && sAodOnLockEnabled);
    }

    private void setShowWhenLockedCompat(boolean show) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
                setShowWhenLocked(show);
            } else {
                applyLegacyShowWhenLocked(show);
            }
        } catch (Exception ignored) {
            // Ignorar si la ventana aún no está disponible
        }
    }

    private void setTurnScreenOnCompat(boolean turnOn) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
                setTurnScreenOn(turnOn);
            } else {
                applyLegacyTurnScreenOn(turnOn);
            }
        } catch (Exception ignored) {
            // Ignorar si la ventana aún no está disponible
        }
    }

    @SuppressWarnings("deprecation")
    private void applyLegacyShowWhenLocked(boolean show) {
        Window window = getWindow();
        if (show) {
            window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);
        }
    }

    @SuppressWarnings("deprecation")
    private void applyLegacyTurnScreenOn(boolean turnOn) {
        Window window = getWindow();
        if (turnOn) {
            window.addFlags(WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
    }

    @SuppressWarnings("deprecation")
    private void wakeBrieflyForLockAod(boolean bright) {
        try {
            releasePendingWakeLock();
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm == null) {
                return;
            }
            int level = bright
                ? PowerManager.SCREEN_BRIGHT_WAKE_LOCK
                : PowerManager.SCREEN_DIM_WAKE_LOCK;
            long timeoutMs = bright ? 900L : 1400L;
            PowerManager.WakeLock wl = pm.newWakeLock(
                level | PowerManager.ACQUIRE_CAUSES_WAKEUP,
                "SimplePomodoro:LockAodWake"
            );
            wl.setReferenceCounted(false);
            wl.acquire(timeoutMs);
            pendingWakeLock = wl;
            mainHandler.postDelayed(() -> {
                if (pendingWakeLock == wl) {
                    releasePendingWakeLock();
                }
            }, timeoutMs + 50L);
        } catch (Exception e) {
            AppCrashLogger.logEvent(this, "AOD", "No se pudo despertar pantalla para AOD: " + e.getMessage());
        }
    }

    private void releasePendingWakeLock() {
        PowerManager.WakeLock wl = pendingWakeLock;
        pendingWakeLock = null;
        if (wl != null) {
            try {
                if (wl.isHeld()) {
                    wl.release();
                }
            } catch (Exception ignored) {
                // Ignorar si ya fue liberado
            }
        }
    }

    private void pushSafeAreaInsetsToWebView() {
        if (getBridge() == null || getBridge().getWebView() == null) {
            return;
        }
        final String key = String.format(
            java.util.Locale.ROOT,
            "%.1f|%.1f|%.1f|%.1f",
            lastSafeTopDp,
            lastSafeBottomDp,
            lastSafeLeftDp,
            lastSafeRightDp
        );
        if (key.equals(lastPushedSafeInsetsKey)) {
            return;
        }
        lastPushedSafeInsetsKey = key;
        final String js = String.format(
            java.util.Locale.ROOT,
            "document.documentElement.style.setProperty('--safe-top','%.1fpx');"
                + "document.documentElement.style.setProperty('--safe-bottom','%.1fpx');"
                + "document.documentElement.style.setProperty('--safe-left','%.1fpx');"
                + "document.documentElement.style.setProperty('--safe-right','%.1fpx');",
            lastSafeTopDp,
            lastSafeBottomDp,
            lastSafeLeftDp,
            lastSafeRightDp
        );
        getBridge().getWebView().post(() -> {
            try {
                getBridge().getWebView().evaluateJavascript(js, null);
            } catch (Exception ignored) {
                // WebView aún no listo
            }
        });
    }

    @SuppressWarnings("deprecation")
    private void applyLegacyTransparentBars(Window window) {
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
    }
}
