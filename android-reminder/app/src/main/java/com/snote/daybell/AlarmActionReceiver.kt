package com.snote.daybell

import android.app.AlarmManager
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class AlarmActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getStringExtra("id") ?: return
        val title = intent.getStringExtra("title") ?: "Reminder"
        val repeatDaily = intent.getBooleanExtra("repeatDaily", false)
        val snoozeEnabled = intent.getBooleanExtra("snoozeEnabled", true)
        val snoozeMinutes = intent.getIntExtra("snoozeMinutes", 5).coerceIn(1, 60)

        when (intent.action) {
            ACTION_COMPLETE -> {
                // Acknowledge this occurrence; keep a daily repeat for tomorrow.
                if (!repeatDaily) {
                    AlarmScheduler.cancel(context, id)
                    ReminderStore.remove(context, id)
                }
            }
            ACTION_SNOOZE -> {
                if (snoozeEnabled) {
                    val snoozed = Reminder(
                        id = "snooze-${System.currentTimeMillis()}",
                        title = title,
                        triggerAt = System.currentTimeMillis() + snoozeMinutes * 60 * 1000L,
                        repeatDaily = false,
                        snoozeEnabled = true,
                        snoozeMinutes = snoozeMinutes
                    )
                    ReminderStore.upsert(context, snoozed)
                    runCatching { AlarmScheduler.schedule(context, snoozed) }
                }
            }
            ACTION_REJECT -> {
                AlarmScheduler.cancel(context, id)
                ReminderStore.remove(context, id)
            }
            ACTION_DISMISS -> {
                // Stop the current alert only. A daily reminder remains scheduled.
            }
        }
        (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(id.hashCode())
    }

    companion object {
        const val ACTION_COMPLETE = "com.snote.daybell.action.COMPLETE"
        const val ACTION_SNOOZE = "com.snote.daybell.action.SNOOZE"
        const val ACTION_REJECT = "com.snote.daybell.action.REJECT"
        const val ACTION_DISMISS = "com.snote.daybell.action.DISMISS"
    }
}
