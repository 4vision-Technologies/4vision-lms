import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart'
    show TargetPlatform, defaultTargetPlatform;

/// Firebase configuration supplied at build time — no old project baked in.
///
/// Push notifications stay disabled until a new Firebase project is created
/// and the app is built with:
///
///   flutter build apk --release \
///     --dart-define=FIREBASE_API_KEY=... \
///     --dart-define=FIREBASE_ANDROID_APP_ID=1:...:android:... \
///     --dart-define=FIREBASE_IOS_APP_ID=1:...:ios:... \
///     --dart-define=FIREBASE_MESSAGING_SENDER_ID=... \
///     --dart-define=FIREBASE_PROJECT_ID=... \
///     --dart-define=FIREBASE_STORAGE_BUCKET=...
///
/// (or put the same keys in a json file and use --dart-define-from-file)
class FirebaseConfig {
  static const String _apiKey = String.fromEnvironment('FIREBASE_API_KEY');
  static const String _androidAppId =
      String.fromEnvironment('FIREBASE_ANDROID_APP_ID');
  static const String _iosAppId = String.fromEnvironment('FIREBASE_IOS_APP_ID');
  static const String _senderId =
      String.fromEnvironment('FIREBASE_MESSAGING_SENDER_ID');
  static const String _projectId =
      String.fromEnvironment('FIREBASE_PROJECT_ID');
  static const String _storageBucket =
      String.fromEnvironment('FIREBASE_STORAGE_BUCKET');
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
