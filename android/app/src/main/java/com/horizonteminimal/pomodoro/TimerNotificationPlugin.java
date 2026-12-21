package com.horizonteminimal.pomodoro;

import android.Manifest;
import android.app.Notification;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.lang.ref.WeakReference;

@CapacitorPlugin(
    name = "TimerNotification",
    permissions = {
        @Permission(
            alias = "notifications",
            strings = { Manifest.permission.POST_NOTIFICATIONS }
        )
    }
)
public class TimerNotificationPlugin extends Plugin {
    private static WeakReference<TimerNotificationPlugin> activeInstance = new WeakReference<>(null);

    @Override
    public void load() {
        super.load();
        activeInstance = new WeakReference<>(this);
        TimerNotificationHelper.ensureChannels(getContext());
    }

    @Override
    protected void handleOnDestroy() {
        TimerNotificationPlugin current = activeInstance.get();
        if (current == this) {
            activeInstance.clear();
        }
        super.handleOnDestroy();
    }

    static boolean dispatchAction(String action) {
        TimerNotificationPlugin plugin = activeInstance.get();
        if (plugin == null) {
            return false;
        }
        JSObject data = new JSObject();
        data.put("action", action);
        plugin.notifyListeners("timerAction", data);
        return true;
    }

    @Override
    @PluginMethod
    public void checkPermissions(PluginCall call) {
        JSObject result = new JSObject();
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            boolean enabled = NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
            result.put("notifications", enabled ? "granted" : "denied");
            call.resolve(result);
            return;
        }
        super.checkPermissions(call);
    }

    @Override
    @PluginMethod
    public void requestPermissions(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            checkPermissions(call);
            return;
        }
        if (getPermissionState("notifications") == PermissionState.GRANTED) {
            JSObject result = new JSObject();
            result.put("notifications", "granted");
            call.resolve(result);
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationsPermissionCallback");
    }

    @PermissionCallback
    private void notificationsPermissionCallback(PluginCall call) {
        JSObject result = new JSObject();
        PermissionState state = getPermissionState("notifications");
        result.put("notifications", state == PermissionState.GRANTED ? "granted" : "denied");
        call.resolve(result);
    }

    @PluginMethod
    public void updateTimer(PluginCall call) {
        Context context = getContext();
        TimerNotificationHelper.ensureChannels(context);

        boolean notificationsEnabled = Boolean.TRUE.equals(call.getBoolean("notificationsEnabled", true));
        boolean isRunning = Boolean.TRUE.equals(call.getBoolean("isRunning", false));
        boolean isAtStart = Boolean.TRUE.equals(call.getBoolean("isAtStart", true));
        boolean isAlarmRinging = Boolean.TRUE.equals(call.getBoolean("isAlarmRinging", false));

        if (!notificationsEnabled || (!isRunning && isAtStart && !isAlarmRinging)) {
            TimerNotificationService.stopAndClear(context);
            call.resolve();
            return;
        }

        if (!TimerNotificationHelper.canPostNotifications(context)) {
            TimerNotificationService.stopAndClear(context);
            call.resolve();
            return;
        }

        String phase = call.getString("phase", "focus");
        String phaseLabel = call.getString("phaseLabel", "ENFOQUE 1/4");
        long remainingMs = Math.max(0L, Math.round(call.getDouble("remainingMs", 0.0)));
        long totalMs = Math.max(1000L, Math.round(call.getDouble("totalMs", 25.0 * 60_000.0)));
        Double endDouble = call.getDouble("endTimestamp");
        long endTimestamp = endDouble != null ? Math.round(endDouble) : 0L;
        boolean soundEnabled = Boolean.TRUE.equals(call.getBoolean("soundEnabled", true));
        String soundProfile = call.getString("soundProfile", "rhodes");
        boolean repeatAlarm = Boolean.TRUE.equals(call.getBoolean("repeatAlarm", false));
        int alarmRepeatCount = Math.max(2, Math.min(60, (int) Math.round(call.getDouble("alarmRepeatCount", 15.0))));
        int soundVolume = Math.max(0, Math.min(100, (int) Math.round(call.getDouble("soundVolume", 85.0))));
        boolean alarmHapticsEnabled = Boolean.TRUE.equals(call.getBoolean("alarmHapticsEnabled", true));
        boolean autoAdvance = Boolean.TRUE.equals(call.getBoolean("autoAdvance", false));
        String nextPhase = call.getString("nextPhase", "shortBreak");
        String nextLabel = call.getString("nextLabel", "Siguiente fase");
        String nextFormattedTime = call.getString("nextFormattedTime", "");
        long nextDurationMs = Math.max(1000L, Math.round(call.getDouble("nextDurationMs", 5.0 * 60_000.0)));

        long gen = TimerNotificationService.markActive();

        Intent serviceIntent = new Intent(context, TimerNotificationService.class);
        serviceIntent.putExtra(TimerNotificationService.EXTRA_PHASE, phase);
        serviceIntent.putExtra(TimerNotificationService.EXTRA_PHASE_LABEL, phaseLabel);
        serviceIntent.putExtra(TimerNotificationService.EXTRA_REMAINING_MS, remainingMs);
        serviceIntent.putExtra(TimerNotificationService.EXTRA_TOTAL_MS, totalMs);
        serviceIntent.putExtra(TimerNotificationService.EXTRA_END_TIMESTAMP, isRunning ? endTimestamp : 0L);
        serviceIntent.putExtra(TimerNotificationService.EXTRA_IS_RUNNING, isRunning);
        serviceIntent.putExtra(TimerNotificationService.EXTRA_IS_ALARM_RINGING, isAlarmRinging);
        serviceIntent.putExtra(TimerNotificationService.EXTRA_SOUND_ENABLED, soundEnabled);
        serviceIntent.putExtra(TimerNotificationService.EXTRA_SOUND_PROFILE, soundProfile);
        serviceIntent.putExtra(TimerNotificationService.EXTRA_REPEAT_ALARM, repeatAlarm);
        serviceIntent.putExtra(TimerNotificationService.EXTRA_ALARM_REPEAT_COUNT, alarmRepeatCount);
        serviceIntent.putExtra(TimerNotificationService.EXTRA_SOUND_VOLUME, soundVolume);
        serviceIntent.putExtra(TimerNotificationService.EXTRA_ALARM_HAPTICS_ENABLED, alarmHapticsEnabled);
        serviceIntent.putExtra(TimerNotificationService.EXTRA_AUTO_ADVANCE, autoAdvance);
        serviceIntent.putExtra(TimerNotificationService.EXTRA_NEXT_PHASE, nextPhase);
        serviceIntent.putExtra(TimerNotificationService.EXTRA_NEXT_LABEL, nextLabel);
        serviceIntent.putExtra(TimerNotificationService.EXTRA_NEXT_FORMATTED_TIME, nextFormattedTime);
        serviceIntent.putExtra(TimerNotificationService.EXTRA_NEXT_DURATION_MS, nextDurationMs);
        serviceIntent.putExtra(TimerNotificationService.EXTRA_GENERATION, gen);

        if (!TimerNotificationService.updateRunningInstance(serviceIntent)) {
            Notification immediate = TimerNotificationHelper.buildTimerNotification(
                context,
                phase,
                phaseLabel,
                remainingMs,
                totalMs,
                isRunning ? endTimestamp : 0L,
                isRunning,
                isAlarmRinging
            );
            try {
                NotificationManagerCompat.from(context)
                    .notify(TimerNotificationHelper.ONGOING_ID, immediate);
            } catch (SecurityException secIgnored) {
                // Permiso revocado en tiempo de ejecución
            }
            try {
                ContextCompat.startForegroundService(context, serviceIntent);
            } catch (Exception e) {
                AppCrashLogger.logEvent(context, "TimerNotificationPlugin", "startForegroundService falló: " + e.getMessage());
            }
        }

        call.resolve();
    }

    @PluginMethod
    public void playAlarm(PluginCall call) {
        boolean repeat = Boolean.TRUE.equals(call.getBoolean("repeat", false));
        int maxRepeats = Math.max(1, Math.min(60, (int) Math.round(call.getDouble("maxRepeats", 15.0))));
        int volume = Math.max(0, Math.min(100, (int) Math.round(call.getDouble("volume", 85.0))));
        boolean vibrate = Boolean.TRUE.equals(call.getBoolean("vibrate", false));
        String soundProfile = call.getString("soundProfile", "rhodes");
        String completionKey = call.getString("completionKey", "");
        NativeAlarmPlayer.play(
            getContext(),
            repeat,
            maxRepeats,
            volume,
            vibrate,
            soundProfile,
            completionKey,
            () -> dispatchAction("stopAlarm")
        );
        call.resolve();
    }

    @PluginMethod
    public void stopAlarm(PluginCall call) {
        NativeAlarmPlayer.stop();
        NotificationManagerCompat.from(getContext()).cancel(TimerNotificationHelper.ALERT_ID);
        call.resolve();
    }

    @PluginMethod
    public void setAlarmVolume(PluginCall call) {
        int volume = Math.max(0, Math.min(100, (int) Math.round(call.getDouble("volume", 85.0))));
        NativeAlarmPlayer.setVolume(volume);
        call.resolve();
    }

    @PluginMethod
    public void showPhaseComplete(PluginCall call) {
        // Evitar la segunda notificación duplicada; la notificación principal con color y acciones ya muestra el estado
        TimerNotificationHelper.cancelAlert(getContext());
        call.resolve();
    }

    @PluginMethod
    public void clearTimer(PluginCall call) {
        TimerNotificationService.stopAndClear(getContext());
        call.resolve();
    }
}
