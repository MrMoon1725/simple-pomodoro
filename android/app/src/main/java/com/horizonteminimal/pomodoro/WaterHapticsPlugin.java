package com.horizonteminimal.pomodoro;

import android.app.Activity;
import android.app.ActivityManager;
import android.content.Context;
import android.graphics.Color;
import android.os.Build;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.os.vibrator.VibratorEnvelopeEffectInfo;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "WaterHaptics")
public class WaterHapticsPlugin extends Plugin {
    private static final Object ALARM_HAPTIC_LOCK = new Object();
    private static String lastAlarmHapticKey = "";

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

    private static void playEffectWithUsage(Vibrator vibrator, VibrationEffect effect, int usage) {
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
        } catch (Exception ignored) {
            // Ignorar si el dispositivo restringe vibración háptica en este modo
        }
    }

    private void playEffect(Vibrator vibrator, VibrationEffect effect) {
        int usage = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            ? VibrationAttributes.USAGE_TOUCH
            : 0;
        playEffectWithUsage(vibrator, effect, usage);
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

    private boolean tryEnvelopeDropletStart(Vibrator vibrator) {
        if (!canUseEnvelope(vibrator, 5)) {
            return false;
        }
        try {
            VibratorEnvelopeEffectInfo info = vibrator.getEnvelopeEffectInfo();
            VibrationEffect effect = new VibrationEffect.BasicEnvelopeBuilder()
                .setInitialSharpness(0.18f)
                .addControlPoint(0.34f, 0.22f, clampDuration(18L, info))
                .addControlPoint(0.74f, 0.82f, clampDuration(28L, info))
                .addControlPoint(0.14f, 0.50f, clampDuration(26L, info))
                .addControlPoint(0.26f, 0.65f, clampDuration(18L, info))
                .addControlPoint(0.0f, 0.30f, clampDuration(34L, info))
                .build();
            playEffect(vibrator, effect);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private boolean tryEnvelopeDropletPause(Vibrator vibrator) {
        if (!canUseEnvelope(vibrator, 4)) {
            return false;
        }
        try {
            VibratorEnvelopeEffectInfo info = vibrator.getEnvelopeEffectInfo();
            VibrationEffect effect = new VibrationEffect.BasicEnvelopeBuilder()
                .setInitialSharpness(0.68f)
                .addControlPoint(0.28f, 0.65f, clampDuration(18L, info))
                .addControlPoint(0.62f, 0.72f, clampDuration(22L, info))
                .addControlPoint(0.30f, 0.24f, clampDuration(30L, info))
                .addControlPoint(0.0f, 0.12f, clampDuration(32L, info))
                .build();
            playEffect(vibrator, effect);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private boolean tryEnvelopeTap(Vibrator vibrator) {
        if (!canUseEnvelope(vibrator, 2)) {
            return false;
        }
        try {
            VibratorEnvelopeEffectInfo info = vibrator.getEnvelopeEffectInfo();
            VibrationEffect effect = new VibrationEffect.BasicEnvelopeBuilder()
                .setInitialSharpness(0.60f)
                .addControlPoint(0.32f, 0.72f, clampDuration(12L, info))
                .addControlPoint(0.0f, 0.40f, clampDuration(12L, info))
                .build();
            playEffect(vibrator, effect);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private boolean tryEnvelopePhaseSwitch(Vibrator vibrator) {
        if (!canUseEnvelope(vibrator, 3)) {
            return false;
        }
        try {
            VibratorEnvelopeEffectInfo info = vibrator.getEnvelopeEffectInfo();
            VibrationEffect effect = new VibrationEffect.BasicEnvelopeBuilder()
                .setInitialSharpness(0.30f)
                .addControlPoint(0.34f, 0.35f, clampDuration(16L, info))
                .addControlPoint(0.52f, 0.72f, clampDuration(22L, info))
                .addControlPoint(0.0f, 0.30f, clampDuration(24L, info))
                .build();
            playEffect(vibrator, effect);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private boolean tryEnvelopePhaseComplete(Vibrator vibrator) {
        if (!canUseEnvelope(vibrator, 7)) {
            return false;
        }
        try {
            VibratorEnvelopeEffectInfo info = vibrator.getEnvelopeEffectInfo();
            VibrationEffect effect = new VibrationEffect.BasicEnvelopeBuilder()
                .setInitialSharpness(0.22f)
                .addControlPoint(0.38f, 0.30f, clampDuration(20L, info))
                .addControlPoint(0.76f, 0.84f, clampDuration(32L, info))
                .addControlPoint(0.12f, 0.45f, clampDuration(36L, info))
                .addControlPoint(0.48f, 0.72f, clampDuration(24L, info))
                .addControlPoint(0.10f, 0.40f, clampDuration(32L, info))
                .addControlPoint(0.24f, 0.55f, clampDuration(18L, info))
                .addControlPoint(0.0f, 0.22f, clampDuration(36L, info))
                .build();
            playEffect(vibrator, effect);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private void playFallbackWaveform(Vibrator vibrator, long[] timings, int[] amplitudes, int predefinedEffect) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && vibrator.hasAmplitudeControl()) {
            playEffect(vibrator, VibrationEffect.createWaveform(timings, amplitudes, -1));
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            playEffect(vibrator, VibrationEffect.createPredefined(predefinedEffect));
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            playEffect(vibrator, VibrationEffect.createOneShot(12L, VibrationEffect.DEFAULT_AMPLITUDE));
        }
    }

    @PluginMethod
    public void dropletStart(PluginCall call) {
        Vibrator vibrator = getVibrator();
        if (vibrator == null || !vibrator.hasVibrator()) {
            call.resolve();
            return;
        }

        if (tryEnvelopeDropletStart(vibrator)) {
            call.resolve();
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
            && vibrator.areAllPrimitivesSupported(
                VibrationEffect.Composition.PRIMITIVE_LOW_TICK,
                VibrationEffect.Composition.PRIMITIVE_QUICK_RISE,
                VibrationEffect.Composition.PRIMITIVE_TICK
            )) {
            VibrationEffect effect = VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.28f, 0)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, 0.60f, 22)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.22f, 42)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.12f, 55)
                .compose();
            playEffect(vibrator, effect);
            call.resolve();
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
            && vibrator.areAllPrimitivesSupported(
                VibrationEffect.Composition.PRIMITIVE_TICK,
                VibrationEffect.Composition.PRIMITIVE_QUICK_RISE
            )) {
            VibrationEffect effect = VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.25f, 0)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, 0.56f, 24)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.18f, 44)
                .compose();
            playEffect(vibrator, effect);
            call.resolve();
            return;
        }

        playFallbackWaveform(
            vibrator,
            new long[] { 0, 10, 14, 12, 24, 8 },
            new int[] { 0, 68, 0, 142, 0, 48 },
            VibrationEffect.EFFECT_CLICK
        );
        call.resolve();
    }

    @PluginMethod
    public void dropletPause(PluginCall call) {
        Vibrator vibrator = getVibrator();
        if (vibrator == null || !vibrator.hasVibrator()) {
            call.resolve();
            return;
        }

        if (tryEnvelopeDropletPause(vibrator)) {
            call.resolve();
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
            && vibrator.areAllPrimitivesSupported(
                VibrationEffect.Composition.PRIMITIVE_TICK,
                VibrationEffect.Composition.PRIMITIVE_QUICK_FALL,
                VibrationEffect.Composition.PRIMITIVE_LOW_TICK
            )) {
            VibrationEffect effect = VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.22f, 0)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_FALL, 0.52f, 28)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.18f, 36)
                .compose();
            playEffect(vibrator, effect);
            call.resolve();
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
            && vibrator.areAllPrimitivesSupported(
                VibrationEffect.Composition.PRIMITIVE_TICK,
                VibrationEffect.Composition.PRIMITIVE_QUICK_FALL
            )) {
            VibrationEffect effect = VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.22f, 0)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_FALL, 0.48f, 28)
                .compose();
            playEffect(vibrator, effect);
            call.resolve();
            return;
        }

        playFallbackWaveform(
            vibrator,
            new long[] { 0, 8, 16, 12, 18, 9 },
            new int[] { 0, 56, 0, 118, 0, 42 },
            VibrationEffect.EFFECT_TICK
        );
        call.resolve();
    }

    @PluginMethod
    public void tap(PluginCall call) {
        Vibrator vibrator = getVibrator();
        if (vibrator == null || !vibrator.hasVibrator()) {
            call.resolve();
            return;
        }

        if (tryEnvelopeTap(vibrator)) {
            call.resolve();
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            if (vibrator.areAllPrimitivesSupported(VibrationEffect.Composition.PRIMITIVE_TICK)) {
                VibrationEffect effect = VibrationEffect.startComposition()
                    .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.30f, 0)
                    .compose();
                playEffect(vibrator, effect);
                call.resolve();
                return;
            }
            if (vibrator.areAllPrimitivesSupported(VibrationEffect.Composition.PRIMITIVE_CLICK)) {
                VibrationEffect effect = VibrationEffect.startComposition()
                    .addPrimitive(VibrationEffect.Composition.PRIMITIVE_CLICK, 0.25f, 0)
                    .compose();
                playEffect(vibrator, effect);
                call.resolve();
                return;
            }
        }

        playFallbackWaveform(
            vibrator,
            new long[] { 0, 9 },
            new int[] { 0, 74 },
            VibrationEffect.EFFECT_TICK
        );
        call.resolve();
    }

    @PluginMethod
    public void phaseSwitch(PluginCall call) {
        Vibrator vibrator = getVibrator();
        if (vibrator == null || !vibrator.hasVibrator()) {
            call.resolve();
            return;
        }

        if (tryEnvelopePhaseSwitch(vibrator)) {
            call.resolve();
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
            && vibrator.areAllPrimitivesSupported(
                VibrationEffect.Composition.PRIMITIVE_LOW_TICK,
                VibrationEffect.Composition.PRIMITIVE_TICK
            )) {
            VibrationEffect effect = VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.30f, 0)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.42f, 35)
                .compose();
            playEffect(vibrator, effect);
            call.resolve();
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
            && vibrator.areAllPrimitivesSupported(VibrationEffect.Composition.PRIMITIVE_TICK)) {
            VibrationEffect effect = VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.28f, 0)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.42f, 35)
                .compose();
            playEffect(vibrator, effect);
            call.resolve();
            return;
        }

        playFallbackWaveform(
            vibrator,
            new long[] { 0, 10, 22, 11 },
            new int[] { 0, 70, 0, 102 },
            VibrationEffect.EFFECT_CLICK
        );
        call.resolve();
    }

    @PluginMethod
    public void phaseComplete(PluginCall call) {
        Vibrator vibrator = getVibrator();
        if (vibrator == null || !vibrator.hasVibrator()) {
            call.resolve();
            return;
        }

        if (tryEnvelopePhaseComplete(vibrator)) {
            call.resolve();
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
            && vibrator.areAllPrimitivesSupported(
                VibrationEffect.Composition.PRIMITIVE_LOW_TICK,
                VibrationEffect.Composition.PRIMITIVE_QUICK_RISE,
                VibrationEffect.Composition.PRIMITIVE_TICK
            )) {
            VibrationEffect effect = VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.35f, 0)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, 0.68f, 24)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.42f, 68)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.20f, 65)
                .compose();
            playEffect(vibrator, effect);
            call.resolve();
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
            && vibrator.areAllPrimitivesSupported(
                VibrationEffect.Composition.PRIMITIVE_QUICK_RISE,
                VibrationEffect.Composition.PRIMITIVE_TICK
            )) {
            VibrationEffect effect = VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, 0.62f, 0)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.40f, 64)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.22f, 58)
                .compose();
            playEffect(vibrator, effect);
            call.resolve();
            return;
        }

        playFallbackWaveform(
            vibrator,
            new long[] { 0, 14, 30, 12, 34, 9 },
            new int[] { 0, 130, 0, 96, 0, 52 },
            VibrationEffect.EFFECT_DOUBLE_CLICK
        );
        call.resolve();
    }

    private static boolean tryEnvelopeAlarmWaterDrops(Vibrator vibrator) {
        if (!canUseEnvelope(vibrator, 9)) {
            return false;
        }
        try {
            VibratorEnvelopeEffectInfo info = vibrator.getEnvelopeEffectInfo();
            VibrationEffect effect = new VibrationEffect.BasicEnvelopeBuilder()
                .setInitialSharpness(0.18f)
                // Gota 1 (más clara)
                .addControlPoint(0.36f, 0.28f, clampDuration(18L, info))
                .addControlPoint(0.78f, 0.84f, clampDuration(26L, info))
                .addControlPoint(0.0f, 0.34f, clampDuration(42L, info))
                // Gota 2 (eco medio)
                .addControlPoint(0.0f, 0.22f, clampDuration(105L, info))
                .addControlPoint(0.56f, 0.68f, clampDuration(24L, info))
                .addControlPoint(0.0f, 0.28f, clampDuration(40L, info))
                // Gota 3 (eco suave)
                .addControlPoint(0.0f, 0.18f, clampDuration(100L, info))
                .addControlPoint(0.34f, 0.50f, clampDuration(20L, info))
                .addControlPoint(0.0f, 0.18f, clampDuration(44L, info))
                .build();
            int usage = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? VibrationAttributes.USAGE_ALARM
                : 0;
            playEffectWithUsage(vibrator, effect, usage);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private static void playFallbackWaveformWithUsage(
        Vibrator vibrator,
        long[] timings,
        int[] amplitudes,
        int predefinedEffect,
        int usage
    ) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && vibrator.hasAmplitudeControl()) {
            playEffectWithUsage(vibrator, VibrationEffect.createWaveform(timings, amplitudes, -1), usage);
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            playEffectWithUsage(vibrator, VibrationEffect.createPredefined(predefinedEffect), usage);
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            playEffectWithUsage(vibrator, VibrationEffect.createOneShot(18L, VibrationEffect.DEFAULT_AMPLITUDE), usage);
        }
    }

    static void playAlarmWaterDrops(Context context, String completionKey) {
        String safeKey = completionKey == null ? "" : completionKey.trim();
        synchronized (ALARM_HAPTIC_LOCK) {
            if (!safeKey.isEmpty() && safeKey.equals(lastAlarmHapticKey)) {
                return;
            }
            if (!safeKey.isEmpty()) {
                lastAlarmHapticKey = safeKey;
            }
        }

        Vibrator vibrator = getVibrator(context);
        if (vibrator == null || !vibrator.hasVibrator()) {
            return;
        }

        if (tryEnvelopeAlarmWaterDrops(vibrator)) {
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
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.35f, 0)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, 0.74f, 20)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.30f, 38)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.28f, 135)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, 0.56f, 20)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.22f, 36)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_LOW_TICK, 0.20f, 125)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.36f, 24)
                .compose();
            playEffectWithUsage(vibrator, effect, usage);
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
            && vibrator.areAllPrimitivesSupported(
                VibrationEffect.Composition.PRIMITIVE_QUICK_RISE,
                VibrationEffect.Composition.PRIMITIVE_TICK
            )) {
            VibrationEffect effect = VibrationEffect.startComposition()
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, 0.70f, 0)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.30f, 36)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, 0.50f, 140)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.22f, 34)
                .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.30f, 135)
                .compose();
            playEffectWithUsage(vibrator, effect, usage);
            return;
        }

        playFallbackWaveformWithUsage(
            vibrator,
            new long[] { 0, 14, 24, 10, 130, 12, 22, 9, 125, 10, 18, 7 },
            new int[] { 0, 155, 0, 75, 0, 118, 0, 58, 0, 82, 0, 40 },
            VibrationEffect.EFFECT_DOUBLE_CLICK,
            usage
        );
    }

    @PluginMethod
    public void alarmWaterDrops(PluginCall call) {
        String completionKey = call.getString("completionKey", "");
        playAlarmWaterDrops(getContext(), completionKey);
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

        Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                Window window = activity.getWindow();
                window.getDecorView().setBackgroundColor(bgColor);

                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
                    applyLegacyBarColors(window, bgColor);
                }

                WindowInsetsControllerCompat controller =
                    WindowCompat.getInsetsController(window, window.getDecorView());
                controller.setAppearanceLightStatusBars(false);
                controller.setAppearanceLightNavigationBars(false);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    ActivityManager.TaskDescription taskDescription =
                        new ActivityManager.TaskDescription.Builder()
                            .setLabel("Simple Pomodoro")
                            .setPrimaryColor(bgColor)
                            .setBackgroundColor(bgColor)
                            .setStatusBarColor(bgColor)
                            .setNavigationBarColor(bgColor)
                            .build();
                    activity.setTaskDescription(taskDescription);
                }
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
