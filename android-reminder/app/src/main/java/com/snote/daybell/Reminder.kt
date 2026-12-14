package com.snote.daybell

data class Reminder(
    val id: String,
    val title: String,
    val triggerAt: Long,
    val repeatDaily: Boolean = false,
    val snoozeEnabled: Boolean = true,
    val snoozeMinutes: Int = 5
)
