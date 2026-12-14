package com.snote.daybell

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getStringExtra("id") ?: return
        val title = intent.getStringExtra("title") ?: "Reminder"
        val repeatDaily = intent.getBooleanExtra("repeatDaily", false)
        val snoozeEnabled = intent.getBooleanExtra("snoozeEnabled", true)
        val snoozeMinutes = intent.getIntExtra("snoozeMinutes", 5).coerceIn(1, 60)
        val alarmScreen = Intent(context, AlarmActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra("id", id)
            putExtra("title", title)
            putExtra("repeatDaily", repeatDaily)
            putExtra("snoozeEnabled", snoozeEnabled)
            putExtra("snoozeMinutes", snoozeMinutes)
        }
        val fullScreen = PendingIntent.getActivity(
            context, id.hashCode(), alarmScreen,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        fun actionPending(action: String): PendingIntent {
            val actionIntent = Intent(context, AlarmActionReceiver::class.java).apply {
                this.action = action
                putExtra("id", id)
                putExtra("title", title)
                putExtra("repeatDaily", repeatDaily)
                putExtra("snoozeEnabled", snoozeEnabled)
                putExtra("snoozeMinutes", snoozeMinutes)
            }
            return PendingIntent.getBroadcast(
                context, id.hashCode() + action.hashCode(), actionIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        val selectedTone = ReminderStore.ringtoneUri(context)?.let(Uri::parse)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)

        // Version the channel ID: Android keeps the importance of an existing channel.
        // A prior low-importance channel would otherwise block full-screen/heads-up alerts.
        val channelId = "daybell_alarm_v2_" + (selectedTone?.toString() ?: "default").hashCode()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val audio = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
            val channel = NotificationChannel(
                channelId, "DayBell alarms", NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Full-screen audible reminder alarms"
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                setSound(selectedTone, audio)
                enableVibration(true)
                setBypassDnd(true)
            }
            manager.createNotificationChannel(channel)
        }

        val notification = Notification.Builder(context, channelId)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentText("Your reminder is due")
            .setCategory(Notification.CATEGORY_ALARM)
            .setPriority(Notification.PRIORITY_MAX)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(fullScreen)
            .setFullScreenIntent(fullScreen, true)
            .addAction(
                android.R.drawable.checkbox_on_background, "Complete",
                actionPending(AlarmActionReceiver.ACTION_COMPLETE)
            )
            .addAction(
                android.R.drawable.ic_media_pause,
                if (snoozeEnabled) "Snooze" else "Dismiss",
                actionPending(if (snoozeEnabled) AlarmActionReceiver.ACTION_SNOOZE else AlarmActionReceiver.ACTION_DISMISS)
            )
            .addAction(
                android.R.drawable.ic_delete, "Reject",
                actionPending(AlarmActionReceiver.ACTION_REJECT)
            )
            .addAction(
                android.R.drawable.ic_menu_close_clear_cancel, "Dismiss",
                actionPending(AlarmActionReceiver.ACTION_DISMISS)
            )
            .build()
        manager.notify(id.hashCode(), notification)

        if (repeatDaily) {
            val existing = ReminderStore.all(context).firstOrNull { it.id == id }
            if (existing != null) {
                val next = existing.copy(triggerAt = AlarmScheduler.nextDaily(existing.triggerAt))
                ReminderStore.upsert(context, next)
                AlarmScheduler.schedule(context, next)
            }
        } else {
            ReminderStore.remove(context, id)
        }
    }
}
