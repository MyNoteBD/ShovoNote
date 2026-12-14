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
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("id", id); putExtra("title", title); putExtra("repeatDaily", repeatDaily)
        }
        val fullScreen = PendingIntent.getActivity(context, id.hashCode(), alarmScreen,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        // New channel ID is intentional: Android does not let an app change sound
        // behavior of a channel that was already created by an earlier app version.
        val selectedTone = ReminderStore.ringtoneUri(context)?.let(Uri::parse)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
        val channelId = "daybell_alarm_" + (selectedTone?.toString() ?: "default").hashCode()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val alarmSound = selectedTone
            val audio = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
            val channel = NotificationChannel(channelId, "Alarms", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Audible reminder alarms"
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                setSound(alarmSound, audio)
                enableVibration(true)
            }
            manager.createNotificationChannel(channel)
        }
        val notification = Notification.Builder(context, channelId)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title).setContentText("Your reminder is due")
            .setCategory(Notification.CATEGORY_ALARM)
            .setPriority(Notification.PRIORITY_MAX)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(true).setAutoCancel(false)
            .setContentIntent(fullScreen)
            .setFullScreenIntent(fullScreen, true)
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
