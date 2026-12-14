# DayBell — Android Reminder & Alarm

DayBell is a standalone Android alarm app. It does not depend on the Snote attendance website.

## Features
- One-time reminders and daily repeating reminders
- Exact alarm scheduling with Android's alarm manager
- Full-screen alarm screen with the device's default alarm ringtone
- Five-minute snooze and dismiss controls
- Reminder restoration after device reboot
- On-device storage; no account or network connection required

## Permissions required
On first use, allow notifications and enable:
- Alarms & reminders / exact alarms
- Full-screen notifications (Android 14+)

For reliable delivery, also allow DayBell to run in the background and exclude it from battery optimization if the device manufacturer applies aggressive background restrictions.

## Build
From the repository root:
`gradle :app:assembleDebug`

APK output:
`android-reminder/app/build/outputs/apk/debug/app-debug.apk`

Package: `com.snote.daybell`
