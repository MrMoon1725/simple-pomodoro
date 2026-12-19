package com.horizonteminimal.pomodoro;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class TimerActionReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) {
            return;
        }

        String action = intent.getAction();
        if (TimerNotificationHelper.ACTION_STOP_ALARM.equals(action)) {
            NativeAlarmPlayer.stop();
            TimerNotificationService.clearAlarmState();
            androidx.core.app.NotificationManagerCompat.from(context)
                .cancel(TimerNotificationHelper.ALERT_ID);
            boolean handled = TimerNotificationPlugin.dispatchAction("stopAlarm");
            if (!handled) {
                TimerNotificationService.stopAndClear(context);
                Intent openIntent = new Intent(context, MainActivity.class);
                openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                context.startActivity(openIntent);
            }
            return;
        }

        NativeAlarmPlayer.stop();

        String jsAction;
        if (TimerNotificationHelper.ACTION_TOGGLE.equals(action)) {
            jsAction = "toggle";
        } else if (TimerNotificationHelper.ACTION_NEXT.equals(action)) {
            jsAction = "next";
        } else if (TimerNotificationHelper.ACTION_RESET.equals(action)) {
            jsAction = "reset";
        } else {
            return;
        }

        boolean handled = TimerNotificationPlugin.dispatchAction(jsAction);
        if (!handled) {
            Intent openIntent = new Intent(context, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            context.startActivity(openIntent);
        }
    }
}
