package com.snote.daybell

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

object ReminderStore {
    private const val PREFS = "daybell_reminders"
    private const val KEY = "items"
    private const val RINGTONE_KEY = "alarm_ringtone_uri"

    fun ringtoneUri(context: Context): String? = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(RINGTONE_KEY, null)

    fun setRingtoneUri(context: Context, uri: String?) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(RINGTONE_KEY, uri).apply()
    }

    fun all(context: Context): List<Reminder> {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]") ?: "[]"
        return try {
            val array = JSONArray(raw)
            (0 until array.length()).map { i ->
                val item = array.getJSONObject(i)
                Reminder(item.getString("id"), item.getString("title"), item.getLong("triggerAt"), item.optBoolean("repeatDaily"), item.optBoolean("snoozeEnabled", true), item.optInt("snoozeMinutes", 5).coerceIn(1, 60))
            }
        } catch (_: Exception) { emptyList() }
    }

    fun save(context: Context, reminders: List<Reminder>) {
        val array = JSONArray()
        reminders.forEach { reminder ->
            array.put(JSONObject().put("id", reminder.id).put("title", reminder.title)
                .put("triggerAt", reminder.triggerAt).put("repeatDaily", reminder.repeatDaily)
                .put("snoozeEnabled", reminder.snoozeEnabled).put("snoozeMinutes", reminder.snoozeMinutes.coerceIn(1, 60)))
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, array.toString()).apply()
    }

    fun upsert(context: Context, reminder: Reminder) {
        save(context, all(context).filterNot { it.id == reminder.id } + reminder)
    }

    fun remove(context: Context, id: String) {
        save(context, all(context).filterNot { it.id == id })
    }
}
