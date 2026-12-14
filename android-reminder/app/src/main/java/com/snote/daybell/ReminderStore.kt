package com.snote.daybell

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

object ReminderStore {
    private const val PREFS = "daybell_reminders"
    private const val KEY = "items"

    fun all(context: Context): List<Reminder> {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]") ?: "[]"
        return try {
            val array = JSONArray(raw)
            (0 until array.length()).map { i ->
                val item = array.getJSONObject(i)
                Reminder(item.getString("id"), item.getString("title"), item.getLong("triggerAt"), item.optBoolean("repeatDaily"))
            }
        } catch (_: Exception) { emptyList() }
    }

    fun save(context: Context, reminders: List<Reminder>) {
        val array = JSONArray()
        reminders.forEach { reminder ->
            array.put(JSONObject().put("id", reminder.id).put("title", reminder.title)
                .put("triggerAt", reminder.triggerAt).put("repeatDaily", reminder.repeatDaily))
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
