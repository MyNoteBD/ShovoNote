package com.snote.daybell

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import java.util.Calendar

object AlarmScheduler {
    fun schedule(context: Context, reminder: Reminder) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(context, AlarmReceiver::class.java).apply {
            putExtra("id", reminder.id)
            putExtra("title", reminder.title)
            putExtra("repeatDaily", reminder.repeatDaily)
            putExtra("snoozeEnabled", reminder.snoozeEnabled)
            putExtra("snoozeMinutes", reminder.snoozeMinutes.coerceIn(1, 60))
        }
        val pending = PendingIntent.getBroadcast(
            context, reminder.id.hashCode(), intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarmManager.canScheduleExactAlarms()) {
            throw SecurityException("Exact alarm permission is not enabled")
        }
        // The stored timestamp is the next actual occurrence. Do not advance it here:
        // doing so skipped the first day for reminders created later today.
        alarmManager.setAlarmClock(AlarmManager.AlarmClockInfo(reminder.triggerAt, pending), pending)
    }

    fun cancel(context: Context, id: String) {
        val intent = Intent(context, AlarmReceiver::class.java)
        val pending = PendingIntent.getBroadcast(context, id.hashCode(), intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        (context.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(pending)
    }

    fun nextDaily(previous: Long): Long {
        val calendar = Calendar.getInstance().apply { timeInMillis = previous }
        val now = Calendar.getInstance()
        while (calendar.timeInMillis <= now.timeInMillis) calendar.add(Calendar.DAY_OF_YEAR, 1)
        return calendar.timeInMillis
    }
}
