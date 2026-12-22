class ApiConfig {
  /// 4VISION TECHNOLOGIES LMS API.
  ///
  /// Override at build time when pointing at a local / staging API:
  ///   flutter run --dart-define=API_BASE=http://192.168.1.24:4000
  ///   flutter build apk --release --dart-define=API_BASE=https://api.4visiontechnologies.com
  static const String baseUrl = String.fromEnvironment(
    'API_BASE',
    defaultValue: 'https://api.4visiontechnologies.com',
  );
}
