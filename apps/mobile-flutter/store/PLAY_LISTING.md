# Play listing — 4VISION TECHNOLOGIES LMS (new listing)

> Fresh Play Console account + fresh app. Fill in the `TBD`s as you create them.

| Item | Value |
|---|---|
| Play Console app ID | TBD (new Play Console account) |
| Package (applicationId) | `com.fourvisiontechnologies.lms` |
| iOS bundle ID | `com.fourvisiontechnologies.lms` |
| Current version | `2.0.0 (1)` |
| API health (must be online for review) | https://api.4visiontechnologies.com/health |
| Privacy policy | TBD — point to the new admin dashboard `/privacy` page |
| Store contact | TBD |

## Before first upload

1. **New Firebase project** (push notifications): add Android app with package
   `com.fourvisiontechnologies.lms` and iOS app with bundle `com.fourvisiontechnologies.lms`.
   - Android: put the new `google-services.json` in `apps/mobile-flutter/android/app/`.
   - Build with the new project's values:
     ```
     flutter build appbundle --release \
       --dart-define=API_BASE=https://api.4visiontechnologies.com \
       --dart-define=FIREBASE_API_KEY=... \
       --dart-define=FIREBASE_ANDROID_APP_ID=1:...:android:... \
       --dart-define=FIREBASE_IOS_APP_ID=1:...:ios:... \
       --dart-define=FIREBASE_MESSAGING_SENDER_ID=... \
       --dart-define=FIREBASE_PROJECT_ID=... \
       --dart-define=FIREBASE_STORAGE_BUCKET=...
     ```
   - API: paste a new service account JSON into `FIREBASE_SERVICE_ACCOUNT_JSON`.
   - Without these, the app runs fine with in-app notifications only (FCM disabled).
2. **New upload keystore** (never commit it):
   ```
   keytool -genkeypair -v -keystore apps/mobile-flutter/android/keystore/fourvision-technologies-upload.jks \
     -alias upload -keyalg RSA -keysize 2048 -validity 10000
   ```
   Put the passwords/paths in `apps/mobile-flutter/android/key.properties` (gitignored),
   enroll in Play App Signing on first upload.
3. **Create real accounts** in the new database (Admin → Users) and use those for
   Play Console → App content → App access (do not hardcode credentials here).

## Console
TBD — new Play Console link after the app is created.

## Short description (≤80 chars)
Learn, attend, pay fees, and track tasks with 4VISION TECHNOLOGIES LMS.

## Full description
4VISION TECHNOLOGIES LMS is the official mobile app for 4VISION TECHNOLOGIES students, interns, and staff.

- Sign in with your institute account
- View courses, batches, tasks, and progress
- Mark attendance and office check-in (staff)
- Track fees and send payment proofs
- Get notifications for tasks, leave, and messages
- Upload a profile photo used across the app and admin portal

Requires an active 4VISION TECHNOLOGIES LMS account. Not for public self-signup.

## Store assets
- Icon: `store/play_store_512.png`
- Feature graphic: `store/feature_graphic.png`
- Screenshots: `store/screenshots/` (re-capture after release if UI changed)
