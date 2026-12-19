package com.horizonteminimal.pomodoro;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.os.Handler;
import android.os.Looper;

final class NativeAlarmPlayer {
    static final int MAX_REPEATS = 15;
    static final long REPEAT_INTERVAL_MS = 4000L;

    private static final Object LOCK = new Object();
    private static final Handler MAIN_HANDLER = new Handler(Looper.getMainLooper());

    private static MediaPlayer activePlayer = null;
    private static Runnable repeatRunnable = null;
    private static int playCount = 0;
    private static int maxRepeats = MAX_REPEATS;
    private static boolean repeating = false;
    private static float volumeGain = 0.85f;
    private static boolean vibrateEnabled = false;
    private static String activeSoundProfile = "rhodes";
    private static Context lastAppContext = null;
    private static String lastCompletionKey = "";
    private static long lastPlayTimeMs = 0L;
    private static Runnable onFinishedCallback = null;

    private NativeAlarmPlayer() {}

    private static int resolveAlarmRawRes(String profile) {
        if ("bowl".equals(profile)) {
            return R.raw.alarm_bowl;
        }
        if ("marimba".equals(profile)) {
            return R.raw.alarm_marimba;
        }
        if ("minimal".equals(profile)) {
            return R.raw.alarm_minimal;
        }
        if ("stone".equals(profile)) {
            return R.raw.alarm_stone;
        }
        return R.raw.alarm_horizonte;
    }

    static void play(
        Context context,
        boolean repeat,
        int requestedMaxRepeats,
        int volumePercent,
        boolean vibrate,
        String soundProfile,
        String completionKey,
        Runnable onFinished
    ) {
        final Context appContext = context.getApplicationContext();
        final float vol = Math.max(0f, Math.min(1f, volumePercent / 100f));
        if (vol <= 0f && !vibrate) {
            return;
        }

        final String safeKey = completionKey == null ? "" : completionKey;
        final String safeProfile = (soundProfile == null || soundProfile.isEmpty()) ? "rhodes" : soundProfile;
        synchronized (LOCK) {
            long now = System.currentTimeMillis();
            if (!safeKey.isEmpty() && safeKey.equals(lastCompletionKey)) {
                return;
            }
            if (safeKey.isEmpty() && activePlayer != null && (now - lastPlayTimeMs) < 500L) {
                return;
            }

            stopLocked();

            lastAppContext = appContext;
            lastCompletionKey = safeKey;
            lastPlayTimeMs = now;
            volumeGain = vol;
            vibrateEnabled = vibrate;
            activeSoundProfile = safeProfile;
            repeating = repeat;
            maxRepeats = Math.max(1, Math.min(60, requestedMaxRepeats));
            playCount = 1;
            onFinishedCallback = onFinished;

            startOnceLocked(appContext);

            if (repeating) {
                scheduleNextLocked(appContext);
            }
        }
    }

    private static void startOnceLocked(Context appContext) {
        releasePlayerLocked();

        if (vibrateEnabled) {
            WaterHapticsPlugin.playAlarmWaterDropsOnce(appContext);
        }

        if (volumeGain <= 0f) {
            return;
        }

        AssetFileDescriptor afd = null;
        MediaPlayer mp = null;
        try {
            afd = appContext.getResources().openRawResourceFd(resolveAlarmRawRes(activeSoundProfile));
            if (afd == null) {
                return;
            }

            mp = new MediaPlayer();
            mp.setAudioAttributes(
                new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build()
            );
            mp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
            mp.setVolume(volumeGain, volumeGain);
            mp.setOnCompletionListener(completed -> {
                Runnable callbackToRun = null;
                synchronized (LOCK) {
                    if (activePlayer == completed) {
                        releasePlayerLocked();
                    }
                    if (!repeating || playCount >= maxRepeats) {
                        if (repeatRunnable != null) {
                            MAIN_HANDLER.removeCallbacks(repeatRunnable);
                            repeatRunnable = null;
                        }
                        if (repeating) {
                            callbackToRun = onFinishedCallback;
                        }
                        repeating = false;
                        onFinishedCallback = null;
                    }
                }
                if (callbackToRun != null) {
                    MAIN_HANDLER.post(callbackToRun);
                }
            });
            mp.setOnErrorListener((failed, what, extra) -> {
                synchronized (LOCK) {
                    if (activePlayer == failed) {
                        releasePlayerLocked();
                    }
                }
                return true;
            });
            mp.prepare();
            mp.start();
            activePlayer = mp;
        } catch (Exception ignored) {
            if (mp != null) {
                try {
                    mp.release();
                } catch (Exception releaseIgnored) {
                    // Ignorar
                }
            }
            activePlayer = null;
        } finally {
            if (afd != null) {
                try {
                    afd.close();
                } catch (Exception closeIgnored) {
                    // Ignorar
                }
            }
        }
    }

    private static void scheduleNextLocked(Context appContext) {
        if (repeatRunnable != null) {
            MAIN_HANDLER.removeCallbacks(repeatRunnable);
        }
        repeatRunnable = () -> {
            Runnable callbackToRun = null;
            synchronized (LOCK) {
                if (!repeating) {
                    return;
                }
                if (playCount >= maxRepeats) {
                    repeating = false;
                    callbackToRun = onFinishedCallback;
                    onFinishedCallback = null;
                } else {
                    playCount += 1;
                    startOnceLocked(appContext);
                    if (playCount < maxRepeats || volumeGain <= 0f) {
                        scheduleNextLocked(appContext);
                    }
                }
            }
            if (callbackToRun != null) {
                MAIN_HANDLER.post(callbackToRun);
            }
        };
        MAIN_HANDLER.postDelayed(repeatRunnable, REPEAT_INTERVAL_MS);
    }

    static void stop() {
        synchronized (LOCK) {
            stopLocked();
        }
    }

    static void setVolume(int volumePercent) {
        float vol = Math.max(0f, Math.min(1f, volumePercent / 100f));
        synchronized (LOCK) {
            volumeGain = vol;
            if (activePlayer != null) {
                try {
                    activePlayer.setVolume(vol, vol);
                } catch (Exception ignored) {
                    // Ignorar si ya fue liberado
                }
            }
        }
    }

    private static void stopLocked() {
        repeating = false;
        playCount = 0;
        vibrateEnabled = false;
        onFinishedCallback = null;
        if (repeatRunnable != null) {
            MAIN_HANDLER.removeCallbacks(repeatRunnable);
            repeatRunnable = null;
        }
        releasePlayerLocked();
        if (lastAppContext != null) {
            WaterHapticsPlugin.cancelVibration(lastAppContext);
        }
    }

    private static void releasePlayerLocked() {
        if (activePlayer != null) {
            MediaPlayer mp = activePlayer;
            activePlayer = null;
            try {
                if (mp.isPlaying()) {
                    mp.stop();
                }
            } catch (Exception ignored) {
                // Ignorar
            }
            try {
                mp.release();
            } catch (Exception ignored) {
                // Ignorar
            }
        }
    }
}
