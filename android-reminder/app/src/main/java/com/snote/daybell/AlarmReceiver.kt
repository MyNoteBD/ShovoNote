package com.snote.daybell

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getStringExtra("id") ?: return
        val title = intent.getStringExtra("title") ?: "Reminder"
        val repeatDaily = intent.getBooleanExtra("repeatDaily", false)
        val alarmScreen = Intent(context, AlarmActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("id", id); putExtra("title", title); putExtra("repeatDaily", repeatDaily)
        }
        val fullScreen = PendingIntent.getActivity(context, id.hashCode(), alarmScreen,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channelId = "daybell_alarms"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(channelId, "Alarms", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Full-screen reminder alarms"
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                setSound(null, null)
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
