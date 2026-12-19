package com.horizonteminimal.pomodoro;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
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

    private static final Object COMPLETION_LOCK = new Object();
    private static String lastCompletionKey = "";

    private TimerNotificationHelper() {}

    static void ensureChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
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
        ongoing.setDescription("Muestra la cuenta regresiva a color de Simple Pomodoro en curso.");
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

    static int getPhaseColor(String phase) {
        if ("shortBreak".equals(phase)) {
            return Color.parseColor("#FF7058");
        }
        if ("longBreak".equals(phase)) {
            return Color.parseColor("#C8B6FF");
        }
        return Color.parseColor("#7CE8B5");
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
        boolean isRunning
    ) {
        ensureChannels(context);

        long safeTotalMs = Math.max(1000L, totalMs);
        long safeRemainingMs = Math.max(0L, Math.min(safeTotalMs, remainingMs));
        int totalSec = Math.max(1, (int) Math.round(safeTotalMs / 1000.0));
        int elapsedSec = Math.max(0, Math.min(totalSec, (int) Math.round((safeTotalMs - safeRemainingMs) / 1000.0)));
        String formatted = formatRemaining(safeRemainingMs);
        String safeLabel = (phaseLabel == null || phaseLabel.isEmpty()) ? "ENFOQUE" : phaseLabel;
        int phaseColor = getPhaseColor(phase);

        // setColor + setColorized(true) pinta toda la tarjeta de la notificación con el color de la fase
        // (no se usa setRequestPromotedOngoing porque en Android 16 desactiva el fondo colorizado).
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ONGOING)
            .setSmallIcon(R.drawable.ic_stat_timer)
            .setColor(phaseColor)
            .setColorized(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(createOpenAppIntent(context))
            .setProgress(totalSec, elapsedSec, false);

        if (isRunning) {
            long targetWhen = endTimestamp > 0L ? endTimestamp : System.currentTimeMillis() + safeRemainingMs;
            builder
                .setUsesChronometer(true)
                .setChronometerCountDown(true)
                .setWhen(targetWhen)
                .setShowWhen(true)
                .setContentTitle(safeLabel)
                .setContentText(formatted + " restantes")
                .setSubText("Simple Pomodoro")
                .addAction(0, "Pausar", createActionIntent(context, ACTION_TOGGLE, 101))
                .addAction(0, "Siguiente", createActionIntent(context, ACTION_NEXT, 102));
        } else {
            builder
                .setUsesChronometer(false)
                .setShowWhen(false)
                .setContentTitle(safeLabel + " · Pausado")
                .setContentText(formatted + " restantes")
                .setSubText("Simple Pomodoro")
                .addAction(0, "Reanudar", createActionIntent(context, ACTION_TOGGLE, 101))
                .addAction(0, "Reiniciar", createActionIntent(context, ACTION_RESET, 103));
        }

        return builder.build();
    }

    static void showPhaseComplete(
        Context context,
        String completedPhase,
        String completedLabel,
        String nextLabel,
        String nextFormattedTime,
        boolean autoAdvance,
        boolean soundEnabled,
        String completionKey
    ) {
        if (!canPostNotifications(context)) {
            return;
        }
        ensureChannels(context);

        synchronized (COMPLETION_LOCK) {
            if (completionKey != null && !completionKey.isEmpty() && completionKey.equals(lastCompletionKey)) {
                return;
            }
            if (completionKey != null && !completionKey.isEmpty()) {
                lastCompletionKey = completionKey;
            }
        }

        String safeCompletedLabel = (completedLabel == null || completedLabel.isEmpty()) ? "ENFOQUE" : completedLabel;
        String safeNextLabel = (nextLabel == null || nextLabel.isEmpty()) ? "Siguiente fase" : nextLabel;
        String safeNextTime = nextFormattedTime == null ? "" : nextFormattedTime;

        String title;
        if ("focus".equals(completedPhase)) {
            title = "¡" + safeCompletedLabel + " completado!";
        } else if ("shortBreak".equals(completedPhase)) {
            title = "¡Descanso corto terminado!";
        } else {
            title = "¡Descanso largo terminado!";
        }

        String body = "Siguiente: " + safeNextLabel
            + (safeNextTime.isEmpty() ? "" : " (" + safeNextTime + ")")
            + (autoAdvance ? " · En curso" : "");

        String channelId = soundEnabled ? CHANNEL_ALERTS : CHANNEL_ALERTS_SILENT;
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channelId)
            .setSmallIcon(R.drawable.ic_stat_timer)
            .setColor(getPhaseColor(completedPhase))
            .setColorized(true)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setSilent(!soundEnabled)
            .setContentIntent(createOpenAppIntent(context));

        try {
            NotificationManagerCompat.from(context).notify(ALERT_ID, builder.build());
        } catch (SecurityException ignored) {
            // Permiso revocado en tiempo de ejecución
        }
    }

    static void cancelOngoing(Context context) {
        NotificationManagerCompat.from(context).cancel(ONGOING_ID);
    }
}
