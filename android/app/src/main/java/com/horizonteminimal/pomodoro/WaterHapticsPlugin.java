package com.horizonteminimal.pomodoro;

import android.app.Activity;
import android.app.ActivityManager;
import android.content.Context;
import android.graphics.Color;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.os.vibrator.VibratorEnvelopeEffectInfo;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "WaterHaptics")
public class WaterHapticsPlugin extends Plugin {
    private static volatile WaterHapticsPlugin sInstance = null;

    private SensorManager sensorManager = null;
    private Sensor lightSensor = null;
    private boolean lightListenerRegistered = false;
    private volatile boolean isAodActive = false;
    private volatile int lastPhaseBgColor = Color.parseColor("#06140E");
    private volatile int lastAppliedDecorBgColor = Color.parseColor("#06140E");
    private final Handler uiHandler = new Handler(Looper.getMainLooper());
    private Runnable pendingTaskDescRunnable = null;
    private Vibrator cachedVibrator = null;
    private boolean hapticsCacheReady = false;
    private boolean hasVibratorCached = false;
    private VibrationAttributes touchAttrsCached = null;
    private VibrationEffect effectDropletStart = null;
    private VibrationEffect effectDropletPause = null;
    private VibrationEffect effectTap = null;
    private VibrationEffect effectPhaseSwitch = null;
    private VibrationEffect effectPhaseComplete = null;
    private float smoothedBrightness = -1f;
    private float lastAppliedBrightness = -1f;
    private long lastBrightnessApplyMs = 0L;
    private float lastEmittedOpacity = -1f;

    static boolean isAodCurrentlyActive() {
        WaterHapticsPlugin instance = sInstance;
        return instance != null && instance.isAodActive;
    }

    static void exitAodImmediatelyFromUiThread(Activity activity) {
        if (activity == null) {
            return;
        }
        if (Looper.myLooper() != Looper.getMainLooper()) {
            activity.runOnUiThread(() -> exitAodImmediatelyFromUiThread(activity));
            return;
        }

        final WaterHapticsPlugin instance = sInstance;
        int bgColor = Color.parseColor("#06140E");
        WebView webView = null;
        if (instance != null) {
            instance.isAodActive = false;
            instance.stopAmbientLightSensor();
            bgColor = instance.lastPhaseBgColor;
            if (instance.getBridge() != null) {
                webView = instance.getBridge().getWebView();
            }
        }

        try {
            Window window = activity.getWindow();
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

            WindowManager.LayoutParams lp = window.getAttributes();
            lp.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
            lp.preferredRefreshRate = 0f;
            window.setAttributes(lp);

            View decor = window.getDecorView();
            decor.setBackgroundColor(bgColor);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
                decor.setRequestedFrameRate(View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT);
                if (webView != null) {
                    webView.setRequestedFrameRate(View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT);
                }
            }

            WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(window, decor);
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.show(WindowInsetsCompat.Type.systemBars());
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        } catch (Exception ignored) {
            // Ignorar si la ventana no está disponible durante transición
        }

        if (webView != null) {
            final WebView targetWebView = webView;
            targetWebView.post(() -> {
                try {
                    targetWebView.evaluateJavascript(
                        "window.__spExitAod && window.__spExitAod();",
                        null
                    );
                } catch (Exception ignored) {
                    // WebView aún no disponible
                }
            });
        } else {
            notifyLockAodTrigger("lockExit");
        }
    }

    private final SensorEventListener lightSensorListener = new SensorEventListener() {
        @Override
        public void onSensorChanged(SensorEvent event) {
            if (!isAodActive || event == null || event.values == null || event.values.length == 0) {
                return;
            }
            float lux = Math.max(0f, event.values[0]);
            float targetBrightness = mapLuxToAodBrightness(lux);
            if (smoothedBrightness < 0f) {
                smoothedBrightness = targetBrightness;
            } else {
                float alpha = targetBrightness > smoothedBrightness ? 0.55f : 0.35f;
                smoothedBrightness += alpha * (targetBrightness - smoothedBrightness);
            }

            long now = SystemClock.elapsedRealtime();
            float brightnessThreshold = smoothedBrightness < 0.06f ? 0.003f : 0.015f;
            boolean shouldApplyBrightness =
                lastAppliedBrightness < 0f
                    || (Math.abs(smoothedBrightness - lastAppliedBrightness) >= brightnessThreshold
                        && now - lastBrightnessApplyMs >= 400L);

            if (shouldApplyBrightness) {
                lastAppliedBrightness = smoothedBrightness;
                lastBrightnessApplyMs = now;
                final float applied = smoothedBrightness;
                Activity activity = getActivity();
                if (activity != null) {
                    activity.runOnUiThread(() -> {
                        if (!isAodActive) {
                            return;
                        }
                        try {
                            Window window = activity.getWindow();
                            WindowManager.LayoutParams lp = window.getAttributes();
                            lp.screenBrightness = applied;
                            window.setAttributes(lp);
                        } catch (Exception ignored) {
                            // Ignorar si la ventana no está disponible
                        }
                    });
                }
            }

            float opacity = mapLuxToTextOpacity(lux);
            if (lastEmittedOpacity < 0f || Math.abs(opacity - lastEmittedOpacity) >= 0.025f) {
                lastEmittedOpacity = opacity;
                JSObject payload = new JSObject();
                payload.put("type", "light");
                payload.put("opacity", opacity);
                payload.put("lux", lux);
                payload.put("brightness", smoothedBrightness);
                notifyListeners("aodEvent", payload);
            }
        }

        @Override
        public void onAccuracyChanged(Sensor sensor, int accuracy) {
            // No requerido
        }
    };

    private static float lerpLogLux(float lux, float luxLow, float luxHigh, float outLow, float outHigh) {
        if (lux <= luxLow) return outLow;
        if (lux >= luxHigh) return outHigh;
        double t = (Math.log10(lux + 1.0) - Math.log10(luxLow + 1.0))
            / (Math.log10(luxHigh + 1.0) - Math.log10(luxLow + 1.0));
        return (float) (outLow + t * (outHigh - outLow));
    }

    private static float mapLuxToAodBrightness(float lux) {
        float clamped = Math.max(0f, lux);
        if (clamped <= 15f) {
            return lerpLogLux(clamped, 0f, 15f, 0.003f, 0.018f);
        }
        if (clamped <= 300f) {
            return lerpLogLux(clamped, 15f, 300f, 0.018f, 0.24f);
        }
        if (clamped <= 2500f) {
            return lerpLogLux(clamped, 300f, 2500f, 0.24f, 0.78f);
        }
        return Math.min(1.0f, lerpLogLux(clamped, 2500f, 10000f, 0.78f, 1.0f));
    }

    private static float mapLuxToTextOpacity(float lux) {
        float clamped = Math.max(0f, lux);
        if (clamped <= 15f) {
            return lerpLogLux(clamped, 0f, 15f, 0.18f, 0.30f);
        }
        if (clamped <= 300f) {
            return lerpLogLux(clamped, 15f, 300f, 0.30f, 0.62f);
        }
        if (clamped <= 2500f) {
            return lerpLogLux(clamped, 300f, 2500f, 0.62f, 0.94f);
        }
        return Math.min(1.0f, lerpLogLux(clamped, 2500f, 8000f, 0.94f, 1.0f));
    }

    static void notifyLockAodTrigger(String type) {
        WaterHapticsPlugin instance = sInstance;
        if (instance == null || type == null) {
            return;
        }
        JSObject payload = new JSObject();
        payload.put("type", type);
        instance.notifyListeners("aodEvent", payload);
    }

    @Override
    public void load() {
        super.load();
        sInstance = this;
        Context ctx = getContext();
        if (ctx != null) {
            sensorManager = (SensorManager) ctx.getSystemService(Context.SENSOR_SERVICE);
            if (sensorManager != null) {
                lightSensor = sensorManager.getDefaultSensor(Sensor.TYPE_LIGHT);
            }
        }
        ensureHapticsCache();
    }

    @Override
    protected void handleOnDestroy() {
        stopAmbientLightSensor();
        if (pendingTaskDescRunnable != null) {
            uiHandler.removeCallbacks(pendingTaskDescRunnable);
            pendingTaskDescRunnable = null;
        }
        if (sInstance == this) {
            sInstance = null;
        }
        super.handleOnDestroy();
    }

    private boolean startAmbientLightSensor() {
        if (sensorManager == null || lightSensor == null) {
            return false;
        }
        if (lightListenerRegistered) {
            return true;
        }
        smoothedBrightness = -1f;
        lastAppliedBrightness = -1f;
        lastBrightnessApplyMs = 0L;
        lastEmittedOpacity = -1f;
        try {
            lightListenerRegistered = sensorManager.registerListener(
                lightSensorListener,
                lightSensor,
                SensorManager.SENSOR_DELAY_NORMAL,
                500_000
            );
            return lightListenerRegistered;
        } catch (Exception ignored) {
            lightListenerRegistered = false;
            return false;
        }
    }

    private void stopAmbientLightSensor() {
        if (sensorManager != null && lightListenerRegistered) {
            try {
                sensorManager.unregisterListener(lightSensorListener);
            } catch (Exception ignored) {
                // Ignorar si ya fue desregistrado
            }
        }
        lightListenerRegistered = false;
        smoothedBrightness = -1f;
        lastAppliedBrightness = -1f;
        lastBrightnessApplyMs = 0L;
        lastEmittedOpacity = -1f;
    }

    private static Vibrator getVibrator(Context context) {
        if (context == null) {
            return null;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            VibratorManager manager =
                (VibratorManager) context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
            return manager != null ? manager.getDefaultVibrator() : null;
        }
        return getLegacyVibrator(context);
    }

    private Vibrator getVibrator() {
        return getVibrator(getContext());
    }

    @SuppressWarnings("deprecation")
    private static Vibrator getLegacyVibrator(Context context) {
        return (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
    }

    private static void playEffectWithUsage(Context context, Vibrator vibrator, VibrationEffect effect, int usage) {
        if (vibrator == null || effect == null) {
            return;
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                VibrationAttributes attrs = VibrationAttributes.createForUsage(usage);
                vibrator.vibrate(effect, attrs);
            } else {
                vibrator.vibrate(effect);
            }
        } catch (Exception e) {
            if (context != null) {
                AppCrashLogger.logEvent(context, "WaterHaptics", "Fallback vibrate tras error con usage=" + usage + ": " + e.getMessage());
            }
            try {
                vibrator.vibrate(effect);
            } catch (Exception ignored) {
                // Ignorar si el dispositivo restringe vibración háptica en este modo
            }
        }
    }

    private void playEffect(Vibrator vibrator, VibrationEffect effect) {
        if (vibrator == null || effect == null) {
            return;
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && touchAttrsCached != null) {
                vibrator.vibrate(effect, touchAttrsCached);
            } else {
                vibrator.vibrate(effect);
            }
        } catch (Exception ignored) {
            try {
                vibrator.vibrate(effect);
            } catch (Exception ignoredFallback) {
                // Ignorar si el dispositivo restringe vibración háptica en este modo
            }
        }
    }

    private static long clampDuration(long desiredMs, VibratorEnvelopeEffectInfo info) {
        if (Build.VERSION.SDK_INT < 36 || info == null) {
            return Math.max(10L, desiredMs);
        }
        long minMs = Math.max(10L, info.getMinControlPointDurationMillis());
        long maxMs = Math.max(minMs, info.getMaxControlPointDurationMillis());
        return Math.max(minMs, Math.min(maxMs, desiredMs));
    }

    private static boolean canUseEnvelope(Vibrator vibrator, int requiredPoints) {
        if (Build.VERSION.SDK_INT < 36) {
            return false;
        }
        try {
            if (!vibrator.areEnvelopeEffectsSupported()) {
                return false;
            }
            VibratorEnvelopeEffectInfo info = vibrator.getEnvelopeEffectInfo();
            return info != null && info.getMaxSize() >= requiredPoints;
        } catch (Exception ignored) {
            return false;
        }
    }

    private VibrationEffect buildFallbackEffect(
        Vibrator vibrator,
        long[] timings,
        int[] amplitudes,
        int predefinedEffect
    ) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && vibrator.hasAmplitudeControl()) {
            return VibrationEffect.createWaveform(timings, amplitudes, -1);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            return VibrationEffect.createPredefined(predefinedEffect);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return VibrationEffect.createOneShot(12L, VibrationEffect.DEFAULT_AMPLITUDE);
        }
        return null;
    }

    private VibrationEffect buildDropletStartEffect(Vibrator vibrator) {
        if (canUseEnvelope(vibrator, 5)) {
            try {
                VibratorEnvelopeEffectInfo info = vibrator.getEnvelopeEffectInfo();
                return new VibrationEffect.BasicEnvelopeBuilder()
                    .setInitialSharpness(0.18f)
                    .addControlPoint(0.56f, 0.22f, clampDuration(22L, info))
                    .addControlPoint(1.00f, 0.82f, clampDuration(34L, info))
                    .addControlPoint(0.24f, 0.50f, clampDuration(24L, info))
                    .addControlPoint(0.48f, 0.65f, clampDuration(22L, info))
                    .addControlPoint(0.0f, 0.30f, clampDuration(38L, info))
                    .build();
            } catch (Exception ignored) {
                // Fallback below
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
            && vibrator.areAllPrimitivesSupported(
                VibrationEffect.Composition.PRIMITIVE_LOW_TICK,
                VibrationEffect.Composition.PRIMITIVE_QUICK_RISE,
                VibrationEffect.Composition.PRIMITIVE_TICK
            )) {
            return VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.52f, 0)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, 0.96f, 22)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.45f, 42)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.26f, 55)
                .compose();
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
            && vibrator.areAllPrimitivesSupported(
                VibrationEffect.Composition.PRIMITIVE_TICK,
                VibrationEffect.Composition.PRIMITIVE_QUICK_RISE
            )) {
            return VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.48f, 0)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, 0.92f, 24)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.38f, 44)
                .compose();
        }
        return buildFallbackEffect(
            vibrator,
            new long[] { 0, 10, 14, 12, 24, 8 },
            new int[] { 0, 130, 0, 235, 0, 95 },
            VibrationEffect.EFFECT_CLICK
        );
    }

    private VibrationEffect buildDropletPauseEffect(Vibrator vibrator) {
        if (canUseEnvelope(vibrator, 4)) {
            try {
                VibratorEnvelopeEffectInfo info = vibrator.getEnvelopeEffectInfo();
                return new VibrationEffect.BasicEnvelopeBuilder()
                    .setInitialSharpness(0.68f)
                    .addControlPoint(0.48f, 0.65f, clampDuration(20L, info))
                    .addControlPoint(0.92f, 0.72f, clampDuration(28L, info))
                    .addControlPoint(0.46f, 0.24f, clampDuration(32L, info))
                    .addControlPoint(0.0f, 0.12f, clampDuration(34L, info))
                    .build();
            } catch (Exception ignored) {
                // Fallback below
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
            && vibrator.areAllPrimitivesSupported(
                VibrationEffect.Composition.PRIMITIVE_TICK,
                VibrationEffect.Composition.PRIMITIVE_QUICK_FALL,
                VibrationEffect.Composition.PRIMITIVE_LOW_TICK
            )) {
            return VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.46f, 0)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_FALL, 0.88f, 28)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.38f, 36)
                .compose();
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
            && vibrator.areAllPrimitivesSupported(
                VibrationEffect.Composition.PRIMITIVE_TICK,
                VibrationEffect.Composition.PRIMITIVE_QUICK_FALL
            )) {
            return VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.44f, 0)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_FALL, 0.84f, 28)
                .compose();
        }
        return buildFallbackEffect(
            vibrator,
            new long[] { 0, 8, 16, 12, 18, 9 },
            new int[] { 0, 115, 0, 215, 0, 88 },
            VibrationEffect.EFFECT_TICK
        );
    }

    private VibrationEffect buildTapEffect(Vibrator vibrator) {
        if (canUseEnvelope(vibrator, 2)) {
            try {
                VibratorEnvelopeEffectInfo info = vibrator.getEnvelopeEffectInfo();
                return new VibrationEffect.BasicEnvelopeBuilder()
                    .setInitialSharpness(0.60f)
                    .addControlPoint(0.68f, 0.72f, clampDuration(16L, info))
                    .addControlPoint(0.0f, 0.40f, clampDuration(14L, info))
                    .build();
            } catch (Exception ignored) {
                // Fallback below
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            if (vibrator.areAllPrimitivesSupported(VibrationEffect.Composition.PRIMITIVE_TICK)) {
                return VibrationEffect.startComposition()
                    .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.68f, 0)
                    .compose();
            }
            if (vibrator.areAllPrimitivesSupported(VibrationEffect.Composition.PRIMITIVE_CLICK)) {
                return VibrationEffect.startComposition()
                    .addPrimitive(VibrationEffect.Composition.PRIMITIVE_CLICK, 0.62f, 0)
                    .compose();
            }
        }
        return buildFallbackEffect(
            vibrator,
            new long[] { 0, 14 },
            new int[] { 0, 175 },
            VibrationEffect.EFFECT_TICK
        );
    }

    private VibrationEffect buildPhaseSwitchEffect(Vibrator vibrator) {
        if (canUseEnvelope(vibrator, 3)) {
            try {
                VibratorEnvelopeEffectInfo info = vibrator.getEnvelopeEffectInfo();
                return new VibrationEffect.BasicEnvelopeBuilder()
                    .setInitialSharpness(0.30f)
                    .addControlPoint(0.58f, 0.35f, clampDuration(20L, info))
                    .addControlPoint(0.92f, 0.72f, clampDuration(28L, info))
                    .addControlPoint(0.0f, 0.30f, clampDuration(26L, info))
                    .build();
            } catch (Exception ignored) {
                // Fallback below
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
            && vibrator.areAllPrimitivesSupported(
                VibrationEffect.Composition.PRIMITIVE_LOW_TICK,
                VibrationEffect.Composition.PRIMITIVE_TICK
            )) {
            return VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.56f, 0)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.85f, 35)
                .compose();
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
            && vibrator.areAllPrimitivesSupported(VibrationEffect.Composition.PRIMITIVE_TICK)) {
            return VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.52f, 0)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.82f, 35)
                .compose();
        }
        return buildFallbackEffect(
            vibrator,
            new long[] { 0, 14, 22, 16 },
            new int[] { 0, 145, 0, 210 },
            VibrationEffect.EFFECT_CLICK
        );
    }

    private VibrationEffect buildPhaseCompleteEffect(Vibrator vibrator) {
        if (canUseEnvelope(vibrator, 7)) {
            try {
                VibratorEnvelopeEffectInfo info = vibrator.getEnvelopeEffectInfo();
                return new VibrationEffect.BasicEnvelopeBuilder()
                    .setInitialSharpness(0.22f)
                    .addControlPoint(0.58f, 0.30f, clampDuration(22L, info))
                    .addControlPoint(1.00f, 0.84f, clampDuration(36L, info))
                    .addControlPoint(0.22f, 0.45f, clampDuration(34L, info))
                    .addControlPoint(0.78f, 0.72f, clampDuration(28L, info))
                    .addControlPoint(0.18f, 0.40f, clampDuration(30L, info))
                    .addControlPoint(0.48f, 0.55f, clampDuration(22L, info))
                    .addControlPoint(0.0f, 0.22f, clampDuration(38L, info))
                    .build();
            } catch (Exception ignored) {
                // Fallback below
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
            && vibrator.areAllPrimitivesSupported(
                VibrationEffect.Composition.PRIMITIVE_LOW_TICK,
                VibrationEffect.Composition.PRIMITIVE_QUICK_RISE,
                VibrationEffect.Composition.PRIMITIVE_TICK
            )) {
            return VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.58f, 0)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, 1.00f, 24)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.72f, 68)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.40f, 65)
                .compose();
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
            && vibrator.areAllPrimitivesSupported(
                VibrationEffect.Composition.PRIMITIVE_QUICK_RISE,
                VibrationEffect.Composition.PRIMITIVE_TICK
            )) {
            return VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, 0.95f, 0)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.68f, 64)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.42f, 58)
                .compose();
        }
        return buildFallbackEffect(
            vibrator,
            new long[] { 0, 18, 28, 16, 32, 14 },
            new int[] { 0, 245, 0, 185, 0, 115 },
            VibrationEffect.EFFECT_DOUBLE_CLICK
        );
    }

    private void ensureHapticsCache() {
        if (hapticsCacheReady) {
            return;
        }
        hapticsCacheReady = true;
        cachedVibrator = getVibrator();
        hasVibratorCached = cachedVibrator != null && cachedVibrator.hasVibrator();
        if (!hasVibratorCached) {
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            touchAttrsCached = VibrationAttributes.createForUsage(VibrationAttributes.USAGE_TOUCH);
        }
        effectDropletStart = buildDropletStartEffect(cachedVibrator);
        effectDropletPause = buildDropletPauseEffect(cachedVibrator);
        effectTap = buildTapEffect(cachedVibrator);
        effectPhaseSwitch = buildPhaseSwitchEffect(cachedVibrator);
        effectPhaseComplete = buildPhaseCompleteEffect(cachedVibrator);
    }

    @PluginMethod
    public void dropletStart(PluginCall call) {
        ensureHapticsCache();
        if (hasVibratorCached && effectDropletStart != null) {
            playEffect(cachedVibrator, effectDropletStart);
        }
        call.resolve();
    }

    @PluginMethod
    public void dropletPause(PluginCall call) {
        ensureHapticsCache();
        if (hasVibratorCached && effectDropletPause != null) {
            playEffect(cachedVibrator, effectDropletPause);
        }
        call.resolve();
    }

    @PluginMethod
    public void tap(PluginCall call) {
        ensureHapticsCache();
        if (hasVibratorCached && effectTap != null) {
            playEffect(cachedVibrator, effectTap);
        }
        call.resolve();
    }

    @PluginMethod
    public void phaseSwitch(PluginCall call) {
        ensureHapticsCache();
        if (hasVibratorCached && effectPhaseSwitch != null) {
            playEffect(cachedVibrator, effectPhaseSwitch);
        }
        call.resolve();
    }

    @PluginMethod
    public void phaseComplete(PluginCall call) {
        ensureHapticsCache();
        if (hasVibratorCached && effectPhaseComplete != null) {
            playEffect(cachedVibrator, effectPhaseComplete);
        }
        call.resolve();
    }

    private static void playFallbackWaveformWithUsage(
        Context context,
        Vibrator vibrator,
        long[] timings,
        int[] amplitudes,
        int predefinedEffect,
        int usage
    ) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && vibrator.hasAmplitudeControl()) {
            playEffectWithUsage(context, vibrator, VibrationEffect.createWaveform(timings, amplitudes, -1), usage);
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            playEffectWithUsage(context, vibrator, VibrationEffect.createPredefined(predefinedEffect), usage);
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            playEffectWithUsage(context, vibrator, VibrationEffect.createOneShot(18L, VibrationEffect.DEFAULT_AMPLITUDE), usage);
        }
    }

    static void playAlarmWaterDropsOnce(Context context) {
        Vibrator vibrator = getVibrator(context);
        if (vibrator == null || !vibrator.hasVibrator()) {
            return;
        }

        int usage = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            ? VibrationAttributes.USAGE_ALARM
            : 0;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
            && vibrator.areAllPrimitivesSupported(
                VibrationEffect.Composition.PRIMITIVE_LOW_TICK,
                VibrationEffect.Composition.PRIMITIVE_QUICK_RISE,
                VibrationEffect.Composition.PRIMITIVE_TICK
            )) {
            VibrationEffect effect = VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.68f, 0)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, 1.00f, 22)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.65f, 40)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.58f, 150)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, 0.92f, 22)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.55f, 38)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.48f, 140)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, 0.78f, 20)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.42f, 36)
                .compose();
            playEffectWithUsage(context, vibrator, effect, usage);
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
            && vibrator.areAllPrimitivesSupported(
                VibrationEffect.Composition.PRIMITIVE_QUICK_RISE,
                VibrationEffect.Composition.PRIMITIVE_TICK
            )) {
            VibrationEffect effect = VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, 1.00f, 0)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.62f, 38)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, 0.88f, 145)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.52f, 36)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, 0.72f, 140)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.40f, 34)
                .compose();
            playEffectWithUsage(context, vibrator, effect, usage);
            return;
        }

        playFallbackWaveformWithUsage(
            context,
            vibrator,
            new long[] { 0, 18, 28, 12, 145, 16, 26, 11, 135, 14, 22, 9 },
            new int[] { 0, 255, 0, 175, 0, 230, 0, 150, 0, 195, 0, 115 },
            VibrationEffect.EFFECT_DOUBLE_CLICK,
            usage
        );
    }

    static void cancelVibration(Context context) {
        Vibrator vibrator = getVibrator(context);
        if (vibrator == null) {
            return;
        }
        try {
            vibrator.cancel();
        } catch (Exception ignored) {
            // Ignorar si el dispositivo restringe cancelar vibración
        }
    }

    @PluginMethod
    public void alarmWaterDrops(PluginCall call) {
        playAlarmWaterDropsOnce(getContext());
        call.resolve();
    }

    @PluginMethod
    public void setSystemPhaseColors(PluginCall call) {
        String bgHex = call.getString("backgroundColor", "#06140E");
        int parsedBg;
        try {
            parsedBg = Color.parseColor(bgHex);
        } catch (IllegalArgumentException e) {
            parsedBg = Color.parseColor("#06140E");
        }
        final int bgColor = parsedBg;
        lastPhaseBgColor = bgColor;

        final Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                if (bgColor != lastAppliedDecorBgColor) {
                    lastAppliedDecorBgColor = bgColor;
                    activity.getWindow().getDecorView().setBackgroundColor(bgColor);
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    if (pendingTaskDescRunnable != null) {
                        uiHandler.removeCallbacks(pendingTaskDescRunnable);
                    }
                    final int taskColor = bgColor;
                    pendingTaskDescRunnable = () -> {
                        pendingTaskDescRunnable = null;
                        if (activity.isFinishing() || activity.isDestroyed()) {
                            return;
                        }
                        try {
                            ActivityManager.TaskDescription taskDescription =
                                new ActivityManager.TaskDescription.Builder()
                                    .setLabel("Simple Pomodoro")
                                    .setPrimaryColor(taskColor)
                                    .setBackgroundColor(taskColor)
                                    .setStatusBarColor(Color.TRANSPARENT)
                                    .setNavigationBarColor(Color.TRANSPARENT)
                                    .build();
                            activity.setTaskDescription(taskDescription);
                        } catch (Exception ignored) {
                            // Ignorar si la ventana no está disponible durante transición
                        }
                    };
                    uiHandler.postDelayed(pendingTaskDescRunnable, 350L);
                }
            } catch (Exception ignored) {
                // Ignorar si la ventana no está disponible durante transición
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setAodConfig(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        boolean lockScreenAod = Boolean.TRUE.equals(call.getBoolean("lockScreenAod", true));
        MainActivity.updateAodConfig(getActivity(), enabled, lockScreenAod);
        call.resolve();
    }

    @PluginMethod
    public void setAodMode(PluginCall call) {
        final boolean active = Boolean.TRUE.equals(call.getBoolean("active", false));
        final boolean keepScreenOn = Boolean.TRUE.equals(call.getBoolean("keepScreenOn", false));
        String bgHex = call.getString("backgroundColor", "#06140E");
        int parsedBg;
        try {
            parsedBg = Color.parseColor(bgHex);
        } catch (IllegalArgumentException e) {
            parsedBg = Color.parseColor("#06140E");
        }
        final int bgColor = parsedBg;
        lastPhaseBgColor = bgColor;

        isAodActive = active;
        final boolean hasLightSensor = active && startAmbientLightSensor();
        if (!active) {
            stopAmbientLightSensor();
        }

        Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }

        if (!active) {
            PowerManager pm = (PowerManager) activity.getSystemService(Context.POWER_SERVICE);
            if (pm != null && pm.isInteractive()) {
                MainActivity.clearLockedAodSession(activity);
            }
        }

        activity.runOnUiThread(() -> {
            try {
                Window window = activity.getWindow();
                if (active && keepScreenOn) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }

                WindowManager.LayoutParams lp = window.getAttributes();
                if (active) {
                    lp.screenBrightness = hasLightSensor
                        ? 0.025f
                        : WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
                } else {
                    lp.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
                }
                // Evitar bloqueo rígido a 1 Hz que congela el VSync táctil; ARR gestiona el reposo
                lp.preferredRefreshRate = 0f;
                window.setAttributes(lp);

                View decor = window.getDecorView();
                decor.setBackgroundColor(active ? Color.BLACK : bgColor);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
                    float rate = active
                        ? View.REQUESTED_FRAME_RATE_CATEGORY_LOW
                        : View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT;
                    decor.setRequestedFrameRate(rate);
                    if (getBridge() != null && getBridge().getWebView() != null) {
                        getBridge().getWebView().setRequestedFrameRate(rate);
                    }
                }

                WindowInsetsControllerCompat controller =
                    WindowCompat.getInsetsController(window, decor);
                controller.setSystemBarsBehavior(
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                );
                if (active) {
                    controller.hide(WindowInsetsCompat.Type.systemBars());
                } else {
                    controller.show(WindowInsetsCompat.Type.systemBars());
                }
                controller.setAppearanceLightStatusBars(false);
                controller.setAppearanceLightNavigationBars(false);
            } catch (Exception ignored) {
                // Ignorar si la ventana no está disponible durante transición
            }
            call.resolve();
        });
    }

    @SuppressWarnings("deprecation")
    private void applyLegacyBarColors(Window window, int color) {
        window.setStatusBarColor(color);
        window.setNavigationBarColor(color);
    }
}
