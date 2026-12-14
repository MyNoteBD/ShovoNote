package com.snote.daybell

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
        ReminderStore.all(context).forEach { reminder ->
            when {
                reminder.repeatDaily -> {
                    val next = if (reminder.triggerAt > System.currentTimeMillis()) reminder
                    else reminder.copy(triggerAt = AlarmScheduler.nextDaily(reminder.triggerAt))
                    ReminderStore.upsert(context, next)
                    runCatching { AlarmScheduler.schedule(context, next) }
                }
                reminder.triggerAt > System.currentTimeMillis() ->
                    runCatching { AlarmScheduler.schedule(context, reminder) }
                else -> ReminderStore.remove(context, reminder.id)
            }
        }
    }
}
