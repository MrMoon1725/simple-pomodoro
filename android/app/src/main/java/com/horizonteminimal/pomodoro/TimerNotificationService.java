package com.horizonteminimal.pomodoro;

import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.ServiceCompat;

public class TimerNotificationService extends Service {
    static final String EXTRA_PHASE = "phase";
    static final String EXTRA_PHASE_LABEL = "phaseLabel";
    static final String EXTRA_REMAINING_MS = "remainingMs";
    static final String EXTRA_TOTAL_MS = "totalMs";
    static final String EXTRA_END_TIMESTAMP = "endTimestamp";
    static final String EXTRA_IS_RUNNING = "isRunning";
    static final String EXTRA_IS_ALARM_RINGING = "isAlarmRinging";
    static final String EXTRA_SOUND_ENABLED = "soundEnabled";
    static final String EXTRA_SOUND_PROFILE = "soundProfile";
    static final String EXTRA_REPEAT_ALARM = "repeatAlarm";
    static final String EXTRA_ALARM_REPEAT_COUNT = "alarmRepeatCount";
    static final String EXTRA_SOUND_VOLUME = "soundVolume";
    static final String EXTRA_ALARM_HAPTICS_ENABLED = "alarmHapticsEnabled";
    static final String EXTRA_AUTO_ADVANCE = "autoAdvance";
    static final String EXTRA_NEXT_PHASE = "nextPhase";
    static final String EXTRA_NEXT_LABEL = "nextLabel";
    static final String EXTRA_NEXT_FORMATTED_TIME = "nextFormattedTime";
    static final String EXTRA_NEXT_DURATION_MS = "nextDurationMs";
    static final String EXTRA_GENERATION = "generation";

    private static volatile TimerNotificationService sInstance = null;
    private static final java.util.concurrent.atomic.AtomicLong sGeneration =
        new java.util.concurrent.atomic.AtomicLong(0L);
    private static volatile boolean sShouldBeActive = false;

    static long markActive() {
        sShouldBeActive = true;
        return sGeneration.incrementAndGet();
    }

    static boolean updateRunningInstance(Intent intent) {
        final TimerNotificationService instance = sInstance;
        if (instance == null || intent == null) {
            return false;
        }
        final Intent copy = new Intent(intent);
        instance.handler.post(() -> {
            if (sInstance == instance) {
                instance.applyIntentState(copy, false, -1);
            }
        });
        return true;
    }

    static void clearAlarmState() {
        final TimerNotificationService instance = sInstance;
        if (instance == null) {
            return;
        }
        instance.handler.post(() -> {
            if (sInstance != instance) {
                return;
            }
            instance.isAlarmRinging = false;
            if (instance.isRunning && TimerNotificationHelper.canPostNotifications(instance)) {
                long left = Math.max(0L, instance.endTimestamp - System.currentTimeMillis());
                Notification updated = TimerNotificationHelper.buildTimerNotification(
                    instance,
                    instance.phase,
                    instance.phaseLabel,
                    left,
                    instance.totalMs,
                    instance.endTimestamp,
                    true,
                    false
                );
                try {
                    NotificationManagerCompat.from(instance)
                        .notify(TimerNotificationHelper.ONGOING_ID, updated);
                } catch (SecurityException ignored) {
                    // Permiso revocado en tiempo de ejecución
                }
            }
        });
    }

    private final Handler handler = new Handler(Looper.getMainLooper());
    private String phase = "focus";
    private String phaseLabel = "ENFOQUE 1/4";
    private long totalMs = 25L * 60_000L;
    private long endTimestamp = 0L;
    private boolean isRunning = false;
    private boolean isAlarmRinging = false;
    private boolean soundEnabled = true;
    private String soundProfile = "rhodes";
    private boolean repeatAlarm = false;
    private int alarmRepeatCount = 15;
    private int soundVolume = 85;
    private boolean alarmHapticsEnabled = true;
    private boolean autoAdvance = false;
    private String nextPhase = "shortBreak";
    private String nextLabel = "DESCANSO CORTO";
    private String nextFormattedTime = "05:00";
    private long nextDurationMs = 5L * 60_000L;

    private final Runnable tickRunnable = new Runnable() {
        @Override
        public void run() {
            if (!isRunning) {
                return;
            }
            long left = Math.max(0L, endTimestamp - System.currentTimeMillis());
            if (left <= 0L) {
                String completionKey = String.valueOf(endTimestamp);
                TimerNotificationHelper.cancelAlert(TimerNotificationService.this);

                boolean shouldPlaySound = soundEnabled && soundVolume > 0;
                boolean shouldAlert = shouldPlaySound || alarmHapticsEnabled;
                if (shouldAlert) {
                    NativeAlarmPlayer.play(
                        TimerNotificationService.this,
                        repeatAlarm,
                        alarmRepeatCount,
                        shouldPlaySound ? soundVolume : 0,
                        alarmHapticsEnabled,
                        soundProfile,
                        completionKey,
                        () -> {
                            clearAlarmState();
                            TimerNotificationPlugin.dispatchAction("stopAlarm");
                            if (!isRunning) {
                                stopAndClear(TimerNotificationService.this);
                            }
                        }
                    );
                }

                if (autoAdvance) {
                    phase = (nextPhase == null || nextPhase.isEmpty()) ? "shortBreak" : nextPhase;
                    phaseLabel = (nextLabel == null || nextLabel.isEmpty()) ? "SIGUIENTE FASE" : nextLabel;
                    totalMs = Math.max(1000L, nextDurationMs);
                    endTimestamp = System.currentTimeMillis() + totalMs;
                    isRunning = true;
                    isAlarmRinging = repeatAlarm && shouldAlert;

                    if (TimerNotificationHelper.canPostNotifications(TimerNotificationService.this)) {
                        Notification nextNotif = TimerNotificationHelper.buildTimerNotification(
                            TimerNotificationService.this,
                            phase,
                            phaseLabel,
                            totalMs,
                            totalMs,
                            endTimestamp,
                            true,
                            isAlarmRinging
                        );
                        try {
                            NotificationManagerCompat.from(TimerNotificationService.this)
                                .notify(TimerNotificationHelper.ONGOING_ID, nextNotif);
                        } catch (SecurityException ignored) {
                            // Permiso revocado en tiempo de ejecución
                        }
                    }

                    handler.postDelayed(this, Math.max(250L, Math.min(1000L, totalMs)));
                    return;
                }

                if (repeatAlarm && shouldAlert) {
                    isRunning = false;
                    isAlarmRinging = true;
                    if (TimerNotificationHelper.canPostNotifications(TimerNotificationService.this)) {
                        Notification alarmNotif = TimerNotificationHelper.buildTimerNotification(
                            TimerNotificationService.this,
                            phase,
                            phaseLabel,
                            0L,
                            totalMs,
                            0L,
                            false,
                            true
                        );
                        try {
                            NotificationManagerCompat.from(TimerNotificationService.this)
                                .notify(TimerNotificationHelper.ONGOING_ID, alarmNotif);
                        } catch (SecurityException ignored) {
                            // Permiso revocado en tiempo de ejecución
                        }
                    }
                    return;
                }

                ServiceCompat.stopForeground(
                    TimerNotificationService.this,
                    ServiceCompat.STOP_FOREGROUND_REMOVE
                );
                stopSelf();
                return;
            }

            if (!isAlarmRinging && TimerNotificationHelper.canPostNotifications(TimerNotificationService.this)) {
                Notification updated = TimerNotificationHelper.buildTimerNotification(
                    TimerNotificationService.this,
                    phase,
                    phaseLabel,
                    left,
                    totalMs,
                    endTimestamp,
                    true,
                    false
                );
                try {
                    NotificationManagerCompat.from(TimerNotificationService.this)
                        .notify(TimerNotificationHelper.ONGOING_ID, updated);
                } catch (SecurityException ignored) {
                    // Permiso revocado en tiempo de ejecución
                }
            }

            long delayMs = Math.max(250L, Math.min(1000L, left));
            handler.postDelayed(this, delayMs);
        }
    };

    static void stopAndClear(Context context) {
        sShouldBeActive = false;
        sGeneration.incrementAndGet();
        TimerNotificationService instance = sInstance;
        if (instance != null) {
            instance.isRunning = false;
            instance.isAlarmRinging = false;
            instance.handler.removeCallbacks(instance.tickRunnable);
            try {
                ServiceCompat.stopForeground(instance, ServiceCompat.STOP_FOREGROUND_REMOVE);
            } catch (Exception ignored) {
                // Ignorar si ya no estaba en primer plano
            }
            instance.stopSelf();
        }
        TimerNotificationHelper.cancelOngoing(context);
    }

    private void promoteToForeground(Notification notification) {
        int fgsType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE
            ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            : 0;
        ServiceCompat.startForeground(this, TimerNotificationHelper.ONGOING_ID, notification, fgsType);
    }

    private Notification buildPlaceholderNotification() {
        return TimerNotificationHelper.buildTimerNotification(
            this,
            phase,
            phaseLabel,
            0L,
            totalMs,
            0L,
            false,
            false
        );
    }

    @Override
    public void onCreate() {
        super.onCreate();
        AppCrashLogger.install(this);
        sInstance = this;
        TimerNotificationHelper.ensureChannels(this);
    }

    @Override
    public int onStartCommand(@Nullable Intent intent, int flags, int startId) {
        if (intent == null) {
            try {
                promoteToForeground(buildPlaceholderNotification());
                ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
            } catch (Exception e) {
                AppCrashLogger.logEvent(this, "TimerService", "startForeground (null intent) falló: " + e.getMessage());
            }
            TimerNotificationHelper.cancelOngoing(this);
            stopSelf(startId);
            return START_NOT_STICKY;
        }
        applyIntentState(intent, true, startId);
        return START_NOT_STICKY;
    }

    private void applyIntentState(Intent intent, boolean callStartForeground, int startId) {
        long gen = intent.getLongExtra(EXTRA_GENERATION, 0L);
        boolean isStale = !sShouldBeActive || (gen > 0L && gen < sGeneration.get());
        if (isStale) {
            if (callStartForeground) {
                try {
                    promoteToForeground(buildPlaceholderNotification());
                    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
                } catch (Exception e) {
                    AppCrashLogger.logEvent(this, "TimerService", "startForeground (stale intent) falló: " + e.getMessage());
                }
                TimerNotificationHelper.cancelOngoing(this);
                stopSelf(startId);
            }
            return;
        }

        handler.removeCallbacks(tickRunnable);

        phase = intent.getStringExtra(EXTRA_PHASE);
        if (phase == null) phase = "focus";
        phaseLabel = intent.getStringExtra(EXTRA_PHASE_LABEL);
        if (phaseLabel == null) phaseLabel = "ENFOQUE 1/4";

        long remainingMs = Math.max(0L, intent.getLongExtra(EXTRA_REMAINING_MS, 0L));
        totalMs = Math.max(1000L, intent.getLongExtra(EXTRA_TOTAL_MS, 25L * 60_000L));
        long providedEnd = intent.getLongExtra(EXTRA_END_TIMESTAMP, 0L);
        isRunning = intent.getBooleanExtra(EXTRA_IS_RUNNING, true);
        isAlarmRinging = intent.getBooleanExtra(EXTRA_IS_ALARM_RINGING, false);
        endTimestamp = isRunning
            ? (providedEnd > 0L ? providedEnd : System.currentTimeMillis() + remainingMs)
            : 0L;
        soundEnabled = intent.getBooleanExtra(EXTRA_SOUND_ENABLED, true);
        String nextProfile = intent.getStringExtra(EXTRA_SOUND_PROFILE);
        soundProfile = (nextProfile == null || nextProfile.isEmpty()) ? "rhodes" : nextProfile;
        autoAdvance = intent.getBooleanExtra(EXTRA_AUTO_ADVANCE, false);
        repeatAlarm = !autoAdvance && intent.getBooleanExtra(EXTRA_REPEAT_ALARM, false);
        alarmRepeatCount = Math.max(2, Math.min(60, intent.getIntExtra(EXTRA_ALARM_REPEAT_COUNT, 15)));
        soundVolume = Math.max(0, Math.min(100, intent.getIntExtra(EXTRA_SOUND_VOLUME, 85)));
        alarmHapticsEnabled = intent.getBooleanExtra(EXTRA_ALARM_HAPTICS_ENABLED, true);
        nextPhase = intent.getStringExtra(EXTRA_NEXT_PHASE);
        if (nextPhase == null || nextPhase.isEmpty()) nextPhase = "shortBreak";
        nextLabel = intent.getStringExtra(EXTRA_NEXT_LABEL);
        if (nextLabel == null) nextLabel = "Siguiente fase";
        nextFormattedTime = intent.getStringExtra(EXTRA_NEXT_FORMATTED_TIME);
        if (nextFormattedTime == null) nextFormattedTime = "";
        nextDurationMs = Math.max(1000L, intent.getLongExtra(EXTRA_NEXT_DURATION_MS, 5L * 60_000L));

        long initialLeft = isRunning
            ? Math.max(0L, endTimestamp - System.currentTimeMillis())
            : remainingMs;
        Notification notification = TimerNotificationHelper.buildTimerNotification(
            this,
            phase,
            phaseLabel,
            initialLeft,
            totalMs,
            endTimestamp,
            isRunning,
            isAlarmRinging
        );

        if (callStartForeground) {
            try {
                promoteToForeground(notification);
            } catch (Exception e) {
                AppCrashLogger.logEvent(this, "TimerService", "startForeground falló: " + e.getMessage());
                stopSelf(startId);
                return;
            }
        } else if (TimerNotificationHelper.canPostNotifications(this)) {
            try {
                NotificationManagerCompat.from(this)
                    .notify(TimerNotificationHelper.ONGOING_ID, notification);
            } catch (SecurityException ignored) {
                // Permiso revocado en tiempo de ejecución
            }
        }

        if (isRunning) {
            handler.postDelayed(tickRunnable, Math.max(250L, Math.min(1000L, initialLeft)));
        }
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        isRunning = false;
        handler.removeCallbacks(tickRunnable);
        TimerNotificationHelper.cancelOngoing(this);
        stopSelf();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        isRunning = false;
        handler.removeCallbacks(tickRunnable);
        if (!sShouldBeActive) {
            try {
                ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
            } catch (Exception ignored) {
                // Ignorar si ya fue detenido
            }
        }
        if (sInstance == this) {
            sInstance = null;
        }
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
