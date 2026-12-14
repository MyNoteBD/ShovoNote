package com.snote.daybell

data class Reminder(
    val id: String,
    val title: String,
    val triggerAt: Long,
    val repeatDaily: Boolean = false
)
