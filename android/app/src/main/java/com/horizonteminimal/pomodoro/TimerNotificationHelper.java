package com.horizonteminimal.pomodoro;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.widget.RemoteViews;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

final class TimerNotificationHelper {
    static final String CHANNEL_ONGOING = "simple_pomodoro_timer_ongoing";
    static final String CHANNEL_ALERTS = "simple_pomodoro_timer_alerts";
    static final String CHANNEL_ALERTS_SILENT = "simple_pomodoro_timer_alerts_silent";

    static final int ONGOING_ID = 1001;
    static final int ALERT_ID = 1002;

    static final String ACTION_TOGGLE = "com.simplepomodoro.app.ACTION_TOGGLE";
    static final String ACTION_NEXT = "com.simplepomodoro.app.ACTION_NEXT";
    static final String ACTION_RESET = "com.simplepomodoro.app.ACTION_RESET";
    static final String ACTION_STOP_ALARM = "com.simplepomodoro.app.ACTION_STOP_ALARM";

    private static volatile boolean sChannelsInitialized = false;

    private TimerNotificationHelper() {}

    static void ensureChannels(Context context) {
        if (sChannelsInitialized || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) {
            return;
        }

        NotificationChannel ongoing = new NotificationChannel(
            CHANNEL_ONGOING,
            "Temporizador activo",
            NotificationManager.IMPORTANCE_LOW
        );
        ongoing.setDescription("Muestra la cuenta regresiva de Simple Pomodoro en curso.");
        ongoing.setSound(null, null);
        ongoing.enableVibration(false);
        ongoing.setShowBadge(false);
        ongoing.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);

        NotificationChannel alerts = new NotificationChannel(
            CHANNEL_ALERTS,
            "Avisos de fase",
            NotificationManager.IMPORTANCE_HIGH
        );
        alerts.setDescription("Notifica cuando termina un bloque de enfoque o descanso.");
        alerts.enableVibration(true);
        alerts.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);

        NotificationChannel alertsSilent = new NotificationChannel(
            CHANNEL_ALERTS_SILENT,
            "Avisos de fase (silenciosos)",
            NotificationManager.IMPORTANCE_HIGH
        );
        alertsSilent.setDescription("Notifica el fin de fase sin sonido.");
        alertsSilent.setSound(null, null);
        alertsSilent.enableVibration(true);
        alertsSilent.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);

        manager.createNotificationChannel(ongoing);
        manager.createNotificationChannel(alerts);
        manager.createNotificationChannel(alertsSilent);
        sChannelsInitialized = true;
    }

    static boolean canPostNotifications(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            int granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            );
            if (granted != PackageManager.PERMISSION_GRANTED) {
                return false;
            }
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    static String formatRemaining(long remainingMs) {
        long clampedMs = Math.max(0L, remainingMs);
        long totalSeconds = (clampedMs + 999L) / 1000L;
        long minutes = totalSeconds / 60L;
        long seconds = totalSeconds % 60L;
        return String.format(java.util.Locale.ROOT, "%02d:%02d", minutes, seconds);
    }

    private static PendingIntent createOpenAppIntent(Context context) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getActivity(context, 0, intent, flags);
    }

    private static PendingIntent createActionIntent(Context context, String action, int requestCode) {
        Intent intent = new Intent(context, TimerActionReceiver.class);
        intent.setAction(action);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getBroadcast(context, requestCode, intent, flags);
    }

    static Notification buildTimerNotification(
        Context context,
        String phase,
        String phaseLabel,
        long remainingMs,
        long totalMs,
        long endTimestamp,
        boolean isRunning,
        boolean isAlarmRinging
    ) {
        ensureChannels(context);

        long safeTotalMs = Math.max(1000L, totalMs);
        long safeRemainingMs = Math.max(0L, Math.min(safeTotalMs, remainingMs));
        String formatted = formatRemaining(safeRemainingMs);
        String safeLabel = (phaseLabel == null || phaseLabel.isEmpty()) ? "ENFOQUE" : phaseLabel;

        if (isAlarmRinging) {
            PendingIntent stopAlarmIntent = createActionIntent(context, ACTION_STOP_ALARM, 104);

            RemoteViews alarmCollapsed = new RemoteViews(
                context.getPackageName(),
                R.layout.notification_alarm_collapsed
            );
            alarmCollapsed.setTextViewText(R.id.notif_phase_label, safeLabel);
            alarmCollapsed.setOnClickPendingIntent(R.id.notif_btn_stop_alarm, stopAlarmIntent);

            RemoteViews alarmExpanded = new RemoteViews(
                context.getPackageName(),
                R.layout.notification_alarm_expanded
            );
            alarmExpanded.setTextViewText(R.id.notif_phase_label, safeLabel);
            alarmExpanded.setOnClickPendingIntent(R.id.notif_btn_stop_alarm, stopAlarmIntent);

            return new NotificationCompat.Builder(context, CHANNEL_ONGOING)
                .setSmallIcon(R.drawable.ic_stat_timer)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setOngoing(true)
                .setAutoCancel(false)
                .setContentIntent(createOpenAppIntent(context))
                .setContentTitle(safeLabel + " · ¡Tiempo completado!")
                .setContentText("Pulsa para detener la alarma")
                .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
                .setCustomContentView(alarmCollapsed)
                .setCustomBigContentView(alarmExpanded)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
                .build();
        }

        String displayLabel = isRunning ? safeLabel : safeLabel + " · Pausado";

        RemoteViews collapsed = new RemoteViews(
            context.getPackageName(),
            R.layout.notification_timer_collapsed
        );
        collapsed.setTextViewText(R.id.notif_phase_label, displayLabel);
        collapsed.setTextViewText(R.id.notif_timer_text, formatted);

        RemoteViews expanded = new RemoteViews(
            context.getPackageName(),
            R.layout.notification_timer_expanded
        );
        expanded.setTextViewText(R.id.notif_phase_label, displayLabel);
        expanded.setTextViewText(R.id.notif_timer_text, formatted);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ONGOING)
            .setSmallIcon(R.drawable.ic_stat_timer)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(createOpenAppIntent(context))
            .setContentTitle(displayLabel)
            .setContentText(formatted)
            .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
            .setCustomContentView(collapsed)
            .setCustomBigContentView(expanded)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE);

        return builder.build();
    }

    static void cancelAlert(Context context) {
        NotificationManagerCompat.from(context).cancel(ALERT_ID);
    }

    static void cancelOngoing(Context context) {
        NotificationManagerCompat.from(context).cancel(ONGOING_ID);
    }
}
