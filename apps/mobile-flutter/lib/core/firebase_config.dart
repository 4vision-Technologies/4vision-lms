import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart'
    show TargetPlatform, defaultTargetPlatform;

/// Firebase configuration for the 4VISION LMS push project
/// (`lms-notifications-28617`).
///
/// The defaults are the public Android client identifiers from
/// `android/app/google-services.json`. Every value can still be overridden
/// at build time, e.g. after registering an iOS app:
///
///   flutter build ipa --release \
///     --dart-define=FIREBASE_IOS_APP_ID=1:...:ios:...
///
/// (or put the same keys in a json file and use --dart-define-from-file)
class FirebaseConfig {
  static const String _apiKey = String.fromEnvironment(
    'FIREBASE_API_KEY',
    defaultValue: 'AIzaSyAJKJSf4T3xU-wOGFgVQ5m9_fBc8SZEyzc',
  );
  static const String _androidAppId = String.fromEnvironment(
    'FIREBASE_ANDROID_APP_ID',
    defaultValue: '1:30136558465:android:56b6ca73750f6d566ffe80',
  );
  static const String _iosAppId = String.fromEnvironment('FIREBASE_IOS_APP_ID');
  static const String _senderId = String.fromEnvironment(
    'FIREBASE_MESSAGING_SENDER_ID',
    defaultValue: '30136558465',
  );
  static const String _projectId = String.fromEnvironment(
    'FIREBASE_PROJECT_ID',
    defaultValue: 'lms-notifications-28617',
  );
  static const String _storageBucket = String.fromEnvironment(
    'FIREBASE_STORAGE_BUCKET',
    defaultValue: 'lms-notifications-28617.firebasestorage.app',
  );
  static const String iosBundleId = 'com.fourvisiontechnologies.lms';

  static bool get isConfigured => currentPlatformOptions != null;

  static FirebaseOptions? get currentPlatformOptions =>
      optionsFor(defaultTargetPlatform);

  static FirebaseOptions? optionsFor(TargetPlatform platform) {
    final appId = platform == TargetPlatform.iOS ? _iosAppId : _androidAppId;
    if (_apiKey.isEmpty ||
        appId.isEmpty ||
        _senderId.isEmpty ||
        _projectId.isEmpty) {
      return null;
    }
    return FirebaseOptions(
      apiKey: _apiKey,
      appId: appId,
      messagingSenderId: _senderId,
      projectId: _projectId,
      storageBucket: _storageBucket.isEmpty ? null : _storageBucket,
      iosBundleId: platform == TargetPlatform.iOS ? iosBundleId : null,
    );
  }
}
