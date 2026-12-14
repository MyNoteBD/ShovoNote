package com.snote.daybell

import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.media.Ringtone
import android.media.RingtoneManager
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

class AlarmActivity : ComponentActivity() {
    private var ringtone: Ringtone? = null
    private var reminderId: String = ""
    private var reminderTitle: String = "Reminder"
    private var repeatDaily: Boolean = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
            android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
            android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
        reminderId = intent.getStringExtra("id") ?: ""
        reminderTitle = intent.getStringExtra("title") ?: "Reminder"
        repeatDaily = intent.getBooleanExtra("repeatDaily", false)
        startAlarmSound()
        setContent {
            AlarmScreen(reminderTitle,
                onSnooze = { snooze() },
                onDismiss = { dismissAlarm() })
        }
    }

    private fun startAlarmSound() {
        val uri = ReminderStore.ringtoneUri(this)?.let(Uri::parse)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
        if (uri != null) {
            ringtone = RingtoneManager.getRingtone(this, uri)?.apply {
                audioAttributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
                if (android.os.Build.VERSION.SDK_INT >= 28) isLooping = true
                play()
            }
        }
    }

    private fun snooze() {
        val snooze = Reminder("snooze-${System.currentTimeMillis()}", reminderTitle, System.currentTimeMillis() + 5 * 60 * 1000L)
        ReminderStore.upsert(this, snooze)
        runCatching { AlarmScheduler.schedule(this, snooze) }
        stopAndClose()
    }

    private fun dismissAlarm() {
        if (!repeatDaily && reminderId.isNotBlank()) ReminderStore.remove(this, reminderId)
        stopAndClose()
    }

    private fun stopAndClose() {
        ringtone?.stop()
        (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(reminderId.hashCode())
        finish()
    }

    override fun onDestroy() {
        ringtone?.stop()
        super.onDestroy()
    }
}

@Composable
private fun AlarmScreen(title: String, onSnooze: () -> Unit, onDismiss: () -> Unit) {
    val midnight = Color(0xFF0B1730)
    MaterialTheme(colorScheme = darkColorScheme(primary = Color(0xFF59D9B8), background = midnight)) {
        Column(Modifier.fillMaxSize().background(midnight).padding(28.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            Text("DAYBELL ALARM", color = Color(0xFF8FE8D1), letterSpacing = 3.sp, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(36.dp))
            Text("It's time", color = Color.White.copy(alpha = .7f), fontSize = 18.sp)
            Spacer(Modifier.height(12.dp))
            Text(title, color = Color.White, fontSize = 32.sp, fontWeight = FontWeight.Bold, lineHeight = 38.sp)
            Spacer(Modifier.height(54.dp))
            Button(onClick = onDismiss, modifier = Modifier.fillMaxWidth().height(58.dp), shape = RoundedCornerShape(18.dp)) { Text("Dismiss alarm", fontSize = 17.sp) }
            Spacer(Modifier.height(12.dp))
            OutlinedButton(onClick = onSnooze, modifier = Modifier.fillMaxWidth().height(56.dp), shape = RoundedCornerShape(18.dp), colors = ButtonDefaults.outlinedButtonColors(contentColor = Color.White)) { Text("Snooze · 5 minutes", fontSize = 15.sp) }
        }
    }
}
