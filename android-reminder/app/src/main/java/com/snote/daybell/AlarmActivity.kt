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
import androidx.compose.runtime.*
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
    private var snoozeEnabled: Boolean = true
    private var defaultSnoozeMinutes: Int = 5

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
            android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
            android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
        reminderId = intent.getStringExtra("id") ?: ""
        reminderTitle = intent.getStringExtra("title") ?: "Reminder"
        repeatDaily = intent.getBooleanExtra("repeatDaily", false)
        snoozeEnabled = intent.getBooleanExtra("snoozeEnabled", true)
        defaultSnoozeMinutes = intent.getIntExtra("snoozeMinutes", 5).coerceIn(1, 60)
        startAlarmSound()
        setContent {
            var selectedSnoozeMinutes by remember { mutableIntStateOf(defaultSnoozeMinutes) }
            AlarmScreen(
                title = reminderTitle,
                snoozeEnabled = snoozeEnabled,
                snoozeMinutes = selectedSnoozeMinutes,
                onAdjustSnooze = { selectedSnoozeMinutes = (selectedSnoozeMinutes + it).coerceIn(1, 60) },
                onSnooze = { snooze(selectedSnoozeMinutes) },
                onComplete = { completeAlarm() },
                onReject = { rejectAlarm() },
                onDismiss = { dismissAlarm() }
            )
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

    private fun snooze(minutes: Int) {
        if (!snoozeEnabled) return
        val duration = minutes.coerceIn(1, 60)
        val snoozed = Reminder(
            id = "snooze-${System.currentTimeMillis()}",
            title = reminderTitle,
            triggerAt = System.currentTimeMillis() + duration * 60 * 1000L,
            repeatDaily = false,
            snoozeEnabled = true,
            snoozeMinutes = duration
        )
        ReminderStore.upsert(this, snoozed)
        runCatching { AlarmScheduler.schedule(this, snoozed) }
        stopAndClose()
    }

    // Completing a daily reminder acknowledges today's occurrence but keeps tomorrow's alarm.
    private fun completeAlarm() {
        if (!repeatDaily && reminderId.isNotBlank()) {
            AlarmScheduler.cancel(this, reminderId)
            ReminderStore.remove(this, reminderId)
        }
        stopAndClose()
    }

    // Reject permanently cancels this reminder, including any daily repeats.
    private fun rejectAlarm() {
        if (reminderId.isNotBlank()) {
            AlarmScheduler.cancel(this, reminderId)
            ReminderStore.remove(this, reminderId)
        }
        stopAndClose()
    }

    // Dismiss only silences this alert; a daily reminder remains scheduled.
    private fun dismissAlarm() {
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
private fun AlarmScreen(
    title: String,
    snoozeEnabled: Boolean,
    snoozeMinutes: Int,
    onAdjustSnooze: (Int) -> Unit,
    onSnooze: () -> Unit,
    onComplete: () -> Unit,
    onReject: () -> Unit,
    onDismiss: () -> Unit
) {
    val midnight = Color(0xFF0B1730)
    MaterialTheme(colorScheme = darkColorScheme(primary = Color(0xFF59D9B8), background = midnight)) {
        Column(
            Modifier.fillMaxSize().background(midnight).padding(horizontal = 24.dp, vertical = 28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            Text("DAYBELL ALARM", color = Color(0xFF8FE8D1), letterSpacing = 3.sp, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(30.dp))
            Text("It's time", color = Color.White.copy(alpha = .7f), fontSize = 18.sp)
            Spacer(Modifier.height(12.dp))
            Text(title, color = Color.White, fontSize = 32.sp, fontWeight = FontWeight.Bold, lineHeight = 38.sp)
            Spacer(Modifier.height(36.dp))
            Button(
                onClick = onComplete,
                modifier = Modifier.fillMaxWidth().height(58.dp),
                shape = RoundedCornerShape(18.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF16834A))
            ) { Text("COMPLETE", fontSize = 17.sp, fontWeight = FontWeight.Bold) }
            if (snoozeEnabled) {
                Spacer(Modifier.height(14.dp))
                Text("SNOOZE DURATION", color = Color(0xFF9DB0C8), fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.5.sp)
                Spacer(Modifier.height(8.dp))
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center) {
                    OutlinedButton(onClick = { onAdjustSnooze(-1) }, enabled = snoozeMinutes > 1,
                        contentPadding = PaddingValues(horizontal = 22.dp, vertical = 10.dp)) { Text("−", fontSize = 23.sp) }
                    Text("$snoozeMinutes min", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 22.dp))
                    OutlinedButton(onClick = { onAdjustSnooze(1) }, enabled = snoozeMinutes < 60,
                        contentPadding = PaddingValues(horizontal = 22.dp, vertical = 10.dp)) { Text("+", fontSize = 23.sp) }
                }
                Spacer(Modifier.height(8.dp))
                OutlinedButton(
                    onClick = onSnooze,
                    modifier = Modifier.fillMaxWidth().height(56.dp),
                    shape = RoundedCornerShape(18.dp),
                    colors = ButtonDefaults.outlinedButtonColors(contentColor = Color.White)
                ) { Text("SNOOZE · $snoozeMinutes MINUTES", fontSize = 15.sp, fontWeight = FontWeight.Bold) }
            }
            Spacer(Modifier.height(14.dp))
            OutlinedButton(
                onClick = onReject,
                modifier = Modifier.fillMaxWidth().height(54.dp),
                shape = RoundedCornerShape(18.dp),
                colors = ButtonDefaults.outlinedButtonColors(contentColor = Color(0xFFFF8A8A))
            ) { Text("REJECT REMINDER", fontSize = 15.sp, fontWeight = FontWeight.Bold) }
            Spacer(Modifier.height(4.dp))
            TextButton(onClick = onDismiss) {
                Text("DISMISS FOR NOW", color = Color(0xFFB9C6D8), fontSize = 13.sp)
            }
        }
    }
}
