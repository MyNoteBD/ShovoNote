package com.snote.daybell

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Alarm
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
fun DayBellAuthScreen(busy: Boolean, message: String, onSignIn: (String, String) -> Unit, onSignUp: (String, String) -> Unit) {
    var createAccount by remember { mutableStateOf(false) }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirmPassword by remember { mutableStateOf("") }
    val navy = Color(0xFF10233F)
    val teal = Color(0xFF16A58A)
    MaterialTheme(colorScheme = lightColorScheme(primary = teal, secondary = navy, background = Color(0xFFF4F7FB))) {
        Box(Modifier.fillMaxSize().background(Color(0xFFF4F7FB)), contentAlignment = Alignment.Center) {
            Card(Modifier.fillMaxWidth().padding(22.dp), shape = RoundedCornerShape(26.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
                Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Box(Modifier.size(62.dp).background(Color(0xFFE6F7F2), RoundedCornerShape(20.dp)), contentAlignment = Alignment.Center) {
                        Icon(Icons.Default.Alarm, null, tint = teal, modifier = Modifier.size(34.dp))
                    }
                    Text("DAYBELL", color = navy, fontWeight = FontWeight.ExtraBold, letterSpacing = 2.sp, fontSize = 22.sp)
                    Text(if (createAccount) "Create your account" else "Welcome back", color = navy, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                    Text(if (createAccount) "Create an account to keep your reminders synced." else "Sign in to access your personal reminders.", color = Color.Gray, fontSize = 13.sp)
                    OutlinedTextField(email, { email = it.trim() }, label = { Text("Email address") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(password, { password = it }, label = { Text("Password") }, singleLine = true, visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth())
                    if (createAccount) OutlinedTextField(confirmPassword, { confirmPassword = it }, label = { Text("Confirm password") }, singleLine = true, visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth())
                    if (message.isNotBlank()) Text(message, color = if (message.contains("created", true) || message.contains("verify", true) || message.contains("check your email", true)) teal else Color(0xFFB54747), fontSize = 12.sp)
                    Button(onClick = {
                        if (createAccount) onSignUp(email, password) else onSignIn(email, password)
                    }, enabled = !busy && email.contains("@") && password.isNotBlank() && (!createAccount || (password.length >= 8 && password == confirmPassword)),
                        modifier = Modifier.fillMaxWidth().height(50.dp), shape = RoundedCornerShape(14.dp)) {
                        if (busy) CircularProgressIndicator(Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp)
                        else Text(if (createAccount) "Create account" else "Sign in", fontWeight = FontWeight.Bold)
                    }
                    TextButton(onClick = { createAccount = !createAccount; password = ""; confirmPassword = "" }, enabled = !busy) {
                        Text(if (createAccount) "Already have an account? Sign in" else "New here? Create an account")
                    }
                    if (createAccount && password.isNotEmpty() && password.length < 8) Text("Use at least 8 characters for your password.", color = Color.Gray, fontSize = 11.sp)
                    if (createAccount && confirmPassword.isNotEmpty() && password != confirmPassword) Text("Passwords do not match.", color = Color(0xFFB54747), fontSize = 11.sp)
                    Text("Your reminders are private to your account.", color = Color.Gray, fontSize = 11.sp)
                }
            }
        }
    }
}
