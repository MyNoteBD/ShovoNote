package com.snote.daybell

import android.Manifest
import android.app.DatePickerDialog
import android.app.DownloadManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.IntentFilter
import android.os.Environment
import android.app.TimePickerDialog
import android.content.Intent
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Alarm
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.UUID

// Email account authentication and private cloud sync are wired through DayBellCloud.
class MainActivity : ComponentActivity() {
    private val notificationPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted -> if (granted) requestAlarmPermissions() }
    private var chosenRingtoneUri by mutableStateOf<String?>(null)
    private var checkingUpdates by mutableStateOf(false)
    private var updateMessage by mutableStateOf("")
    private var updateDownloadUrl by mutableStateOf<String?>(null)
    private var pendingUpdateDownloadId by mutableStateOf<Long?>(null)
    private val updateDownloadReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action != DownloadManager.ACTION_DOWNLOAD_COMPLETE) return
            val id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L)
            if (id == pendingUpdateDownloadId) installDownloadedUpdate(id)
        }
    }
    private val ringtonePicker = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        if (result.resultCode == RESULT_OK) {
            @Suppress("DEPRECATION")
            val picked = result.data?.getParcelableExtra<Uri>(RingtoneManager.EXTRA_RINGTONE_PICKED_URI)
            chosenRingtoneUri = picked?.toString()
            ReminderStore.setRingtoneUri(this, chosenRingtoneUri)
        }
    }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        chosenRingtoneUri = ReminderStore.ringtoneUri(this)
        val downloadFilter = IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE)
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(updateDownloadReceiver, downloadFilter, Context.RECEIVER_NOT_EXPORTED) else @Suppress("DEPRECATION") registerReceiver(updateDownloadReceiver, downloadFilter)
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            requestAlarmPermissions()
        }
        setContent {
            val reminders = remember { mutableStateListOf<Reminder>() }
            var session by remember { mutableStateOf<DayBellSession?>(null) }
            var authBusy by remember { mutableStateOf(false) }
            var authMessage by remember { mutableStateOf("") }
            var authLoading by remember { mutableStateOf(true) }

            LaunchedEffect(Unit) {
                val restored = withContext(Dispatchers.IO) { DayBellCloud.restoreSession(this@MainActivity) }
                session = restored
                if (restored != null) {
                    try {
                        val loaded = withContext(Dispatchers.IO) {
                            val cloudItems = DayBellCloud.loadReminders(restored)
                            if (cloudItems.isEmpty()) {
                                val legacyItems = ReminderStore.all(this@MainActivity)
                                legacyItems.forEach { DayBellCloud.saveReminder(restored, it) }
                                legacyItems
                            } else cloudItems
                        }
                        ReminderStore.save(this@MainActivity, loaded)
                        loaded.forEach { runCatching { AlarmScheduler.schedule(this@MainActivity, it) } }
                        reminders.clear()
                        reminders.addAll(loaded)
                    } catch (error: Exception) {
                        authMessage = error.message ?: "Could not sync your reminders."
                    }
                }
                authLoading = false
            }

            if (authLoading) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator()
                }
            } else if (session == null) {
                DayBellAuthScreen(
                    busy = authBusy,
                    message = authMessage,
                    onSignIn = { email, password ->
                        authBusy = true
                        authMessage = ""
                        lifecycleScope.launch {
                            try {
                                val signedIn = withContext(Dispatchers.IO) { DayBellCloud.signIn(this@MainActivity, email, password) }
                                val loaded = withContext(Dispatchers.IO) {
                                    val cloudItems = DayBellCloud.loadReminders(signedIn)
                                    if (cloudItems.isEmpty()) {
                                        val legacyItems = ReminderStore.all(this@MainActivity)
                                        legacyItems.forEach { DayBellCloud.saveReminder(signedIn, it) }
                                        legacyItems
                                    } else cloudItems
                                }
                                ReminderStore.save(this@MainActivity, loaded)
                                loaded.forEach { runCatching { AlarmScheduler.schedule(this@MainActivity, it) } }
                                reminders.clear()
                                reminders.addAll(loaded)
                                session = signedIn
                            } catch (error: Exception) {
                                authMessage = error.message ?: "Sign in failed. Please try again."
                            } finally { authBusy = false }
                        }
                    },
                    onSignUp = { email, password ->
                        authBusy = true
                        authMessage = ""
                        lifecycleScope.launch {
                            try {
                                val result = withContext(Dispatchers.IO) { DayBellCloud.signUp(this@MainActivity, email, password) }
                                if (result.first == null) {
                                    authMessage = result.second
                                } else {
                                    val signedIn = result.first!!
                                    val loaded = withContext(Dispatchers.IO) {
                                        val cloudItems = DayBellCloud.loadReminders(signedIn)
                                        if (cloudItems.isEmpty()) {
                                            val legacyItems = ReminderStore.all(this@MainActivity)
                                            legacyItems.forEach { DayBellCloud.saveReminder(signedIn, it) }
                                            legacyItems
                                        } else cloudItems
                                    }
                                    ReminderStore.save(this@MainActivity, loaded)
                                    loaded.forEach { runCatching { AlarmScheduler.schedule(this@MainActivity, it) } }
                                    reminders.clear()
                                    reminders.addAll(loaded)
                                    session = signedIn
                                }
                            } catch (error: Exception) {
                                authMessage = error.message ?: "Account creation failed. Please try again."
                            } finally { authBusy = false }
                        }
                    }
                )
            } else {
                DayBellScreen(
                    reminders = reminders,
                    accountEmail = session!!.email,
                    onSignOut = {
                        DayBellCloud.signOut(this@MainActivity)
                        reminders.forEach { AlarmScheduler.cancel(this@MainActivity, it.id) }
                        reminders.clear()
                        ReminderStore.save(this@MainActivity, emptyList())
                        session = null
                        authMessage = ""
                    },
                    onSave = { title, at, daily, snoozeEnabled, snoozeMinutes ->
                        val reminder = Reminder(UUID.randomUUID().toString(), title, at, daily, snoozeEnabled, snoozeMinutes)
                        try {
                            AlarmScheduler.schedule(this@MainActivity, reminder)
                            ReminderStore.upsert(this@MainActivity, reminder)
                            reminders.add(reminder)
                            val activeSession = session
                            if (activeSession != null) lifecycleScope.launch(Dispatchers.IO) {
                                try { DayBellCloud.saveReminder(activeSession, reminder) } catch (_: Exception) { }
                            }
                            true
                        } catch (_: SecurityException) {
                            requestAlarmPermissions()
                            false
                        }
                    },
                    onDelete = { reminder ->
                        AlarmScheduler.cancel(this@MainActivity, reminder.id)
                        ReminderStore.remove(this@MainActivity, reminder.id)
                        reminders.removeAll { it.id == reminder.id }
                        val activeSession = session
                        if (activeSession != null) lifecycleScope.launch(Dispatchers.IO) {
                            try { DayBellCloud.deleteReminder(activeSession, reminder.id) } catch (_: Exception) { }
                        }
                    },
                    onPermissionHelp = { requestAlarmPermissions() },
                    ringtoneLabel = if (chosenRingtoneUri == null) "Device default" else "Custom alarm tone selected",
                    onPickRingtone = { openRingtonePicker() },
                    checkingUpdates = checkingUpdates,
                    updateMessage = updateMessage,
                    updateAvailable = updateDownloadUrl != null,
                    onDownloadUpdate = { updateDownloadUrl?.let { downloadAndInstallUpdate(it) } },
                    onCheckUpdates = { checkForUpdates() }
                )
            }
        }
    }

    override fun onDestroy() {
        try { unregisterReceiver(updateDownloadReceiver) } catch (_: Exception) { }
        super.onDestroy()
    }

    private fun downloadAndInstallUpdate(url: String) {
        try {
            val request = DownloadManager.Request(Uri.parse(url))
                .setTitle("DayBell update")
                .setDescription("Downloading the latest DayBell version")
                .setMimeType("application/vnd.android.package-archive")
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, "DayBell-update.apk")
            pendingUpdateDownloadId = (getSystemService(DOWNLOAD_SERVICE) as DownloadManager).enqueue(request)
            updateMessage = "Downloading update. Android will ask you to install it when ready."
        } catch (_: Exception) {
            updateMessage = "Could not start the update download. Please try again."
        }
    }

    private fun installDownloadedUpdate(downloadId: Long) {
        val manager = getSystemService(DOWNLOAD_SERVICE) as DownloadManager
        val apkUri = manager.getUriForDownloadedFile(downloadId) ?: run {
            updateMessage = "Update download failed. Please try again."
            return
        }
        if (Build.VERSION.SDK_INT >= 26 && !packageManager.canRequestPackageInstalls()) {
            pendingUpdateDownloadId = downloadId
            startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
            updateMessage = "Allow DayBell to install updates, then return here."
            return
        }
        pendingUpdateDownloadId = null
        try {
            val install = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(apkUri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(install)
            updateMessage = "Opening Android installer…"
        } catch (_: Exception) {
            updateMessage = "Could not open the Android installer."
        }
    }

    override fun onResume() {
        super.onResume()
        pendingUpdateDownloadId?.let { id ->
            val manager = getSystemService(DOWNLOAD_SERVICE) as DownloadManager
            val query = DownloadManager.Query().setFilterById(id)
            manager.query(query).use { cursor ->
                if (cursor.moveToFirst() && cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS)) == DownloadManager.STATUS_SUCCESSFUL && (Build.VERSION.SDK_INT < 26 || packageManager.canRequestPackageInstalls())) {
                    installDownloadedUpdate(id)
                }
            }
        }
    }

    private fun checkForUpdates() {
        if (checkingUpdates) return
        checkingUpdates = true
        updateMessage = "Checking for updates…"
        lifecycleScope.launch {
            try {
                val result = withContext(Dispatchers.IO) {
                    val connection = (URL("https://api.github.com/repos/MyNoteBD/ShovoNote/releases/latest").openConnection() as HttpURLConnection).apply {
                        requestMethod = "GET"
                        connectTimeout = 12000
                        readTimeout = 12000
                        setRequestProperty("Accept", "application/vnd.github+json")
                        setRequestProperty("User-Agent", "DayBell-Android")
                    }
                    try {
                        val json = JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
                        val latestVersion = json.optString("tag_name").removePrefix("daybell-v").removePrefix("v")
                        val currentVersion = packageManager.getPackageInfo(packageName, 0).versionName.orEmpty()
                        val latestParts = latestVersion.split(".").map { it.toIntOrNull() ?: 0 }
                        val currentParts = currentVersion.split(".").map { it.toIntOrNull() ?: 0 }
                        var comparison = 0
                        for (index in 0 until maxOf(latestParts.size, currentParts.size)) {
                            val latestPart = latestParts.getOrElse(index) { 0 }
                            val currentPart = currentParts.getOrElse(index) { 0 }
                            if (latestPart != currentPart) {
                                comparison = latestPart.compareTo(currentPart)
                                break
                            }
                        }
                        val assets = json.optJSONArray("assets")
                        var apkUrl: String? = null
                        if (assets != null) {
                            for (index in 0 until assets.length()) {
                                val asset = assets.getJSONObject(index)
                                if (asset.optString("name") == "app-release.apk") {
                                    apkUrl = asset.optString("browser_download_url")
                                    break
                                }
                            }
                        }
                        if (comparison > 0 && !apkUrl.isNullOrBlank()) {
                            Pair("Update available: v" + latestVersion, apkUrl)
                        } else {
                            Pair("You’re using the latest version (v" + currentVersion + ").", null)
                        }
                    } finally {
                        connection.disconnect()
                    }
                }
                updateMessage = result.first
                updateDownloadUrl = result.second
            } catch (_: Exception) {
                updateMessage = "Could not check for updates. Check your internet connection and try again."
                updateDownloadUrl = null
            } finally {
                checkingUpdates = false
            }
        }
    }

    private fun openRingtonePicker() {
        val current = chosenRingtoneUri?.let(Uri::parse)
        val intent = Intent(RingtoneManager.ACTION_RINGTONE_PICKER).apply {
            putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_ALARM)
            putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, "Choose DayBell alarm sound")
            putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true)
            putExtra(RingtoneManager.EXTRA_RINGTONE_DEFAULT_URI, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM))
            putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false)
            putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, current ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM))
        }
        ringtonePicker.launch(intent)
    }

    private fun requestAlarmPermissions() {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
            return
        }
        if (Build.VERSION.SDK_INT >= 31) {
            val alarm = getSystemService(ALARM_SERVICE) as android.app.AlarmManager
            if (!alarm.canScheduleExactAlarms()) {
                startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:$packageName")))
                return
            }
        }
        if (Build.VERSION.SDK_INT >= 34 && !getSystemService(android.app.NotificationManager::class.java).canUseFullScreenIntent()) {
            startActivity(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:$packageName")))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DayBellScreen(
    reminders: List<Reminder>,
    accountEmail: String,
    onSignOut: () -> Unit,
    onSave: (String, Long, Boolean, Boolean, Int) -> Boolean,
    onDelete: (Reminder) -> Unit,
    onPermissionHelp: () -> Unit,
    ringtoneLabel: String,
    onPickRingtone: () -> Unit,
    checkingUpdates: Boolean,
    updateMessage: String,
    updateAvailable: Boolean,
    onDownloadUpdate: () -> Unit,
    onCheckUpdates: () -> Unit
) {
    val context = LocalContext.current
    var title by remember { mutableStateOf("") }
    var daily by remember { mutableStateOf(false) }
    var snoozeEnabled by remember { mutableStateOf(true) }
    var snoozeMinutes by remember { mutableIntStateOf(5) }
    var showForm by remember { mutableStateOf(false) }
    var selectedTime by remember { mutableLongStateOf(System.currentTimeMillis() + 60 * 60 * 1000L) }
    val formatter = remember { SimpleDateFormat("EEE, dd MMM · hh:mm a", Locale.getDefault()) }
    val navy = Color(0xFF10233F)
    val teal = Color(0xFF16A58A)
    MaterialTheme(colorScheme = lightColorScheme(primary = teal, secondary = navy, background = Color(0xFFF4F7FB))) {
        Scaffold(containerColor = Color(0xFFF4F7FB), topBar = {
            CenterAlignedTopAppBar(title = {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("DAYBELL", fontWeight = FontWeight.ExtraBold, letterSpacing = 2.sp, color = navy)
                    Text("Your time. Never missed.", fontSize = 11.sp, color = Color.Gray)
                }
            }, colors = TopAppBarDefaults.centerAlignedTopAppBarColors(containerColor = Color.White))
        }, floatingActionButton = {
            ExtendedFloatingActionButton(onClick = { showForm = true }, icon = { Icon(Icons.Default.Add, null) }, text = { Text("New reminder") }, containerColor = teal, contentColor = Color.White)
        }) { padding ->
            Column(Modifier.fillMaxSize().padding(padding).padding(horizontal = 18.dp)) {
                Spacer(Modifier.height(12.dp))
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(accountEmail, color = Color.Gray, fontSize = 11.sp, modifier = Modifier.weight(1f))
                    TextButton(onClick = onSignOut) { Text("Sign out", fontSize = 12.sp) }
                }
                Spacer(Modifier.height(8.dp))
                Card(shape = RoundedCornerShape(24.dp), colors = CardDefaults.cardColors(containerColor = navy), modifier = Modifier.fillMaxWidth()) {
                    Row(Modifier.padding(22.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("STAY ON TRACK", color = Color(0xFF9DE6D6), fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.5.sp)
                            Spacer(Modifier.height(8.dp))
                            Text("A reminder that\ngets your attention.", color = Color.White, fontSize = 23.sp, fontWeight = FontWeight.Bold, lineHeight = 29.sp)
                            Spacer(Modifier.height(8.dp))
                            Text("Full-screen alarm • Choose your alarm sound", color = Color(0xFFD3DCE8), fontSize = 12.sp)
                        }
                        Icon(Icons.Default.Alarm, null, tint = Color(0xFF9DE6D6), modifier = Modifier.size(54.dp))
                    }
                }
                Spacer(Modifier.height(14.dp))
                Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("ALARM SOUND", color = navy, fontWeight = FontWeight.Bold, fontSize = 12.sp, letterSpacing = 1.sp)
                            Text(ringtoneLabel, color = Color.Gray, fontSize = 12.sp)
                        }
                        TextButton(onClick = onPickRingtone) { Text("Choose & preview") }
                    }
                }
                Spacer(Modifier.height(18.dp))
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text("YOUR REMINDERS", color = navy, fontWeight = FontWeight.Bold, letterSpacing = 1.sp, modifier = Modifier.weight(1f))
                    Text("${reminders.size} scheduled", color = Color.Gray, fontSize = 12.sp)
                }
                Spacer(Modifier.height(10.dp))
                if (reminders.isEmpty()) {
                    Card(Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(18.dp)) {
                        Column(Modifier.fillMaxWidth().padding(26.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                            Icon(Icons.Default.Alarm, null, tint = teal, modifier = Modifier.size(34.dp))
                            Spacer(Modifier.height(10.dp))
                            Text("No reminders yet", color = navy, fontWeight = FontWeight.Bold)
                            Text("Create your first reminder to get started.", color = Color.Gray, fontSize = 13.sp)
                        }
                    }
                } else {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(bottom = 90.dp)) {
                        items(reminders.sortedBy { it.triggerAt }, key = { it.id }) { reminder ->
                            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Box(Modifier.size(42.dp).background(Color(0xFFE6F7F2), RoundedCornerShape(13.dp)), contentAlignment = Alignment.Center) {
                                        Icon(Icons.Default.Alarm, null, tint = teal)
                                    }
                                    Spacer(Modifier.width(12.dp))
                                    Column(Modifier.weight(1f)) {
                                        Text(reminder.title, color = navy, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
                                        Text(if (reminder.repeatDaily) "Every day · ${formatter.format(Date(reminder.triggerAt))}" else formatter.format(Date(reminder.triggerAt)), color = Color.Gray, fontSize = 12.sp)
                                        Text(if (reminder.snoozeEnabled) "Snooze · ${reminder.snoozeMinutes} min" else "Snooze off", color = teal, fontSize = 11.sp)
                                    }
                                    IconButton(onClick = { onDelete(reminder) }) { Icon(Icons.Default.Delete, null, tint = Color(0xFF9B6670)) }
                                }
                            }
                        }
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    TextButton(onClick = onCheckUpdates, enabled = !checkingUpdates) {
                        if (checkingUpdates) CircularProgressIndicator(Modifier.size(15.dp), strokeWidth = 2.dp)
                        else Text("Check for updates", fontSize = 12.sp)
                    }
                    if (updateAvailable) {
                        TextButton(onClick = onDownloadUpdate) { Text("Download update", fontSize = 12.sp) }
                    }
                }
                if (updateMessage.isNotBlank()) {
                    Text(updateMessage, color = Color.Gray, fontSize = 11.sp, modifier = Modifier.align(Alignment.CenterHorizontally))
                }
                TextButton(onClick = onPermissionHelp, modifier = Modifier.align(Alignment.CenterHorizontally)) {
                    Text("Alarm permissions & full-screen access", fontSize = 12.sp)
                }
            }
        }
        if (showForm) {
            AlertDialog(
                onDismissRequest = { showForm = false },
                title = { Text("Create reminder", color = navy, fontWeight = FontWeight.Bold) },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("What should we remind you?") }, singleLine = true)
                        OutlinedButton(onClick = {
                            val current = Calendar.getInstance().apply { timeInMillis = selectedTime }
                            DatePickerDialog(context, { _, year, month, day ->
                                val updated = Calendar.getInstance().apply { timeInMillis = selectedTime; set(year, month, day) }
                                selectedTime = updated.timeInMillis
                            }, current.get(Calendar.YEAR), current.get(Calendar.MONTH), current.get(Calendar.DAY_OF_MONTH)).show()
                        }, modifier = Modifier.fillMaxWidth()) { Text("Date: ${SimpleDateFormat("dd MMM yyyy", Locale.getDefault()).format(Date(selectedTime))}") }
                        OutlinedButton(onClick = {
                            val current = Calendar.getInstance().apply { timeInMillis = selectedTime }
                            TimePickerDialog(context, { _, hour, minute ->
                                val updated = Calendar.getInstance().apply { timeInMillis = selectedTime; set(Calendar.HOUR_OF_DAY, hour); set(Calendar.MINUTE, minute); set(Calendar.SECOND, 0) }
                                selectedTime = updated.timeInMillis
                            }, current.get(Calendar.HOUR_OF_DAY), current.get(Calendar.MINUTE), false).show()
                        }, modifier = Modifier.fillMaxWidth()) { Text("Time: ${SimpleDateFormat("hh:mm a", Locale.getDefault()).format(Date(selectedTime))}") }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("Repeat every day", modifier = Modifier.weight(1f), color = navy)
                            Switch(checked = daily, onCheckedChange = { daily = it })
                        }
                        Divider(color = Color(0xFFE8EDF3))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text("Enable snooze", color = navy, fontWeight = FontWeight.SemiBold)
                                Text("Allow this alarm to be snoozed", color = Color.Gray, fontSize = 11.sp)
                            }
                            Switch(checked = snoozeEnabled, onCheckedChange = { snoozeEnabled = it })
                        }
                        if (snoozeEnabled) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center, modifier = Modifier.fillMaxWidth()) {
                                Text("Snooze duration", color = navy, modifier = Modifier.weight(1f))
                                OutlinedButton(onClick = { snoozeMinutes = (snoozeMinutes - 1).coerceAtLeast(1) }, enabled = snoozeMinutes > 1, contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp)) { Text("−") }
                                Text("$snoozeMinutes min", color = navy, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 14.dp))
                                OutlinedButton(onClick = { snoozeMinutes = (snoozeMinutes + 1).coerceAtMost(60) }, enabled = snoozeMinutes < 60, contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp)) { Text("+") }
                            }
                            Text("Choose from 1 to 60 minutes", color = Color.Gray, fontSize = 11.sp)
                        }
                    }
                },
                confirmButton = {
                    TextButton(onClick = {
                        if (title.isNotBlank() && selectedTime > System.currentTimeMillis()) {
                            if (onSave(title.trim(), selectedTime, daily, snoozeEnabled, snoozeMinutes)) {
                                title = ""; daily = false; snoozeEnabled = true; snoozeMinutes = 5
                                selectedTime = System.currentTimeMillis() + 60 * 60 * 1000L
                                showForm = false
                            }
                        }
                    }, enabled = title.isNotBlank() && selectedTime > System.currentTimeMillis()) { Text("Save reminder") }
                },
                dismissButton = { TextButton(onClick = { showForm = false }) { Text("Cancel") } }
            )
        }
    }
}
