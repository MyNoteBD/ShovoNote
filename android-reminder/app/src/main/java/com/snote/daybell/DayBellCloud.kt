package com.snote.daybell

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

data class DayBellSession(val accessToken: String, val refreshToken: String, val userId: String, val email: String)

object DayBellCloud {
    private const val BASE_URL = "https://jvkkksiqihoddvheysak.supabase.co"
    private const val API_KEY = "sb_publishable_rB2hJHIZRRc0adXxAuLQZA_r1BiaikC"
    private const val PREFS = "daybell_account"
    private const val ACCESS = "access_token"
    private const val REFRESH = "refresh_token"
    private const val USER_ID = "user_id"
    private const val EMAIL = "email"
    private const val KEY_ALIAS = "daybell_session_key"
    private data class HttpResult(val code: Int, val body: String)

    private fun request(path: String, method: String, token: String? = null, body: JSONObject? = null, prefer: String? = null): HttpResult {
        val connection = (URL(BASE_URL + path).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 15000
            readTimeout = 20000
            setRequestProperty("apikey", API_KEY)
            setRequestProperty("Accept", "application/json")
            if (token != null) setRequestProperty("Authorization", "Bearer $token")
            if (body != null) { doOutput = true; setRequestProperty("Content-Type", "application/json") }
            if (prefer != null) setRequestProperty("Prefer", prefer)
        }
        try {
            if (body != null) connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            return HttpResult(code, stream?.bufferedReader()?.use { it.readText() }.orEmpty())
        } finally { connection.disconnect() }
    }

    private fun errorMessage(result: HttpResult): String = try {
        val json = JSONObject(result.body)
        json.optString("msg").ifBlank { json.optString("message").ifBlank { json.optString("error_description").ifBlank { json.optString("error").ifBlank { "Request failed (" + result.code + ")." } } } }
    } catch (_: Exception) { "Request failed (" + result.code + "). Please try again." }

    private fun parseSession(json: JSONObject): DayBellSession? {
        val access = json.optString("access_token")
        val refresh = json.optString("refresh_token")
        val user = json.optJSONObject("user") ?: return null
        val id = user.optString("id")
        if (access.isBlank() || refresh.isBlank() || id.isBlank()) return null
        return DayBellSession(access, refresh, id, user.optString("email"))
    }

    private fun sessionKey(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(KeyGenParameterSpec.Builder(
            KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        ).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true).build())
        return generator.generateKey()
    }

    private fun encrypt(value: String): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, sessionKey())
        val encrypted = cipher.doFinal(value.toByteArray(Charsets.UTF_8))
        return Base64.encodeToString(cipher.iv + encrypted, Base64.NO_WRAP)
    }

    private fun decrypt(value: String): String {
        val bytes = Base64.decode(value, Base64.NO_WRAP)
        val iv = bytes.copyOfRange(0, 12)
        val payload = bytes.copyOfRange(12, bytes.size)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, sessionKey(), GCMParameterSpec(128, iv))
        return String(cipher.doFinal(payload), Charsets.UTF_8)
    }

    private fun saveSession(context: Context, session: DayBellSession) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString(ACCESS, encrypt(session.accessToken)).putString(REFRESH, encrypt(session.refreshToken))
            .putString(USER_ID, session.userId).putString(EMAIL, session.email).apply()
    }

    fun signUp(context: Context, email: String, password: String): Pair<DayBellSession?, String> {
        val result = request("/auth/v1/signup", "POST", body = JSONObject().put("email", email).put("password", password))
        if (result.code !in 200..299) throw IllegalStateException(errorMessage(result))
        val session = parseSession(JSONObject(result.body.ifBlank { "{}" }))
        if (session != null) saveSession(context, session)
        return Pair(session, if (session == null) "Account created. Check your email, verify it, then sign in." else "Account created successfully.")
    }

    fun signIn(context: Context, email: String, password: String): DayBellSession {
        val result = request("/auth/v1/token?grant_type=password", "POST", body = JSONObject().put("email", email).put("password", password))
        if (result.code !in 200..299) throw IllegalStateException(errorMessage(result))
        val session = parseSession(JSONObject(result.body)) ?: throw IllegalStateException("Could not create a sign-in session.")
        saveSession(context, session)
        return session
    }

    fun restoreSession(context: Context): DayBellSession? {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val storedRefresh = prefs.getString(REFRESH, null) ?: return null
        return try {
            val refresh = decrypt(storedRefresh)
            val result = request("/auth/v1/token?grant_type=refresh_token", "POST", body = JSONObject().put("refresh_token", refresh))
            if (result.code !in 200..299) { signOut(context); null }
            else parseSession(JSONObject(result.body))?.also { saveSession(context, it) } ?: run { signOut(context); null }
        } catch (_: Exception) {
            val access = prefs.getString(ACCESS, null)?.let { runCatching { decrypt(it) }.getOrNull() }
            val refreshToken = prefs.getString(REFRESH, null)?.let { runCatching { decrypt(it) }.getOrNull() }
            val userId = prefs.getString(USER_ID, null)
            if (access != null && refreshToken != null && userId != null) DayBellSession(access, refreshToken, userId, prefs.getString(EMAIL, "").orEmpty()) else null
        }
    }

    fun signOut(context: Context) { context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply() }

    fun loadReminders(session: DayBellSession): List<Reminder> {
        val result = request("/rest/v1/daybell_reminders?select=reminder_id,title,trigger_at,repeat_daily,snooze_enabled,snooze_minutes&order=trigger_at.asc", "GET", token = session.accessToken)
        if (result.code !in 200..299) throw IllegalStateException(errorMessage(result))
        val array = JSONArray(result.body)
        return (0 until array.length()).map { i ->
            val item = array.getJSONObject(i)
            Reminder(item.getString("reminder_id"), item.getString("title"), item.getLong("trigger_at"),
                item.optBoolean("repeat_daily"), item.optBoolean("snooze_enabled", true), item.optInt("snooze_minutes", 5).coerceIn(1, 60))
        }
    }

    fun saveReminder(session: DayBellSession, reminder: Reminder) {
        val row = JSONObject().put("user_id", session.userId).put("reminder_id", reminder.id)
            .put("title", reminder.title).put("trigger_at", reminder.triggerAt)
            .put("repeat_daily", reminder.repeatDaily).put("snooze_enabled", reminder.snoozeEnabled)
            .put("snooze_minutes", reminder.snoozeMinutes.coerceIn(1, 60))
        val result = request("/rest/v1/daybell_reminders?on_conflict=user_id,reminder_id", "POST", session.accessToken, row, "resolution=merge-duplicates,return=minimal")
        if (result.code !in 200..299) throw IllegalStateException(errorMessage(result))
    }

    fun deleteReminder(session: DayBellSession, reminderId: String) {
        val id = URLEncoder.encode(reminderId, "UTF-8")
        val user = URLEncoder.encode(session.userId, "UTF-8")
        val result = request("/rest/v1/daybell_reminders?user_id=eq." + user + "&reminder_id=eq." + id, "DELETE", token = session.accessToken, prefer = "return=minimal")
        if (result.code !in 200..299) throw IllegalStateException(errorMessage(result))
    }
}
