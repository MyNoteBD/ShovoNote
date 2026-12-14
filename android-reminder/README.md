# DayBell — Android Reminder & Alarm

DayBell is an Android reminder and alarm app with individual email accounts and private cloud-synced reminders.

## Features
- Create an account with email, password, and password confirmation
- Sign in with an existing email and password
- Email verification when required by the Supabase Auth project settings
- Each account can access only its own reminders
- Reminders sync to Supabase and restore after reinstall when the same account signs in
- One-time reminders and daily repeating reminders
- Exact alarm scheduling with Android's alarm manager
- Full-screen alarm screen, selectable alarm tone, snooze, and reboot restoration
- Google Sign-In is not included yet; it can be added later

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
