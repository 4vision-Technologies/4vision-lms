import 'package:flutter/foundation.dart'
    show TargetPlatform, defaultTargetPlatform, kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker_android/image_picker_android.dart';
import 'package:image_picker_platform_interface/image_picker_platform_interface.dart';
import 'package:provider/provider.dart';
import 'core/constants/app_colors.dart';
import 'core/notification_router.dart';
import 'providers/attendance_provider.dart';
import 'providers/auth_provider.dart';
import 'providers/course_provider.dart';
import 'providers/fee_provider.dart';
import 'providers/leave_provider.dart';
import 'providers/notification_provider.dart';
import 'providers/progress_provider.dart';
import 'providers/support_provider.dart';
import 'providers/project_provider.dart';
import 'providers/task_provider.dart';
import 'providers/teaching_provider.dart';
import 'providers/ui_provider.dart';
import 'providers/quiz_provider.dart';
import 'providers/version_provider.dart';
import 'services/push_notification_service.dart';
import 'views/splash/splash_screen.dart';
import 'widgets/app_loader.dart';
import 'widgets/app_snackbar.dart';
import 'widgets/force_update_sheet.dart';
import 'widgets/realtime_bootstrap.dart';

final GlobalKey<NavigatorState> appNavigatorKey = GlobalKey<NavigatorState>();

void _enableAndroidPhotoPicker() {
  if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return;
  final impl = ImagePickerPlatform.instance;
  if (impl is ImagePickerAndroid) {
    impl.useAndroidPhotoPicker = true;
  }
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  _enableAndroidPhotoPicker();
  await SystemChrome.setPreferredOrientations([
    DeviceOrientation.portraitUp,
  ]);
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      statusBarIconBrightness: Brightness.dark,
    ),
  );
  try {
    await PushNotificationService.instance.init();
  } catch (e) {
    debugPrint('Push init skipped: $e');
  }
  runApp(const FourVisionApp());
}

class FourVisionApp extends StatefulWidget {
  const FourVisionApp({super.key});

  @override
  State<FourVisionApp> createState() => _FourVisionAppState();
}

class _FourVisionAppState extends State<FourVisionApp> {
  late final UiProvider _ui;
  late final AuthProvider _auth;

  @override
  void initState() {
    super.initState();
    _ui = UiProvider();
    _auth = AuthProvider();
    PushNotificationService.instance.bind(
      ui: _ui,
      currentUserId: () => _auth.user?.id,
      onOpenInApp: _openFromNotification,
      onForegroundRefresh: () {
        // Soft refresh inbox badge while user is in the app.
      },
    );
  }

  /// Soft open — never wipes AppShell (fixes loading + wrong screen on tap).
  void _openFromNotification(String type) {
    if (!_auth.isAuthenticated) {
      // Splash / login will consume pending deep-link after session ready.
      return;
    }

    final tab = NotificationRouter.tabForType(
      type,
      event: NotificationRouter.pendingEvent,
      isStudent: _auth.isStudent,
    );
    _ui.setNavIndex(tab);

    final handler = NotificationRouter.shellHandler;
    if (handler != null) {
      handler(type);
      return;
    }

    // Shell not mounted yet — keep pending for AppShell.consumePending().
  }

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: _ui),
        ChangeNotifierProvider.value(value: _auth),
        ChangeNotifierProvider(create: (_) => CourseProvider()),
        ChangeNotifierProvider(create: (_) => ProgressProvider()),
        ChangeNotifierProvider(create: (_) => TaskProvider()),
        ChangeNotifierProvider(create: (_) => ProjectProvider()),
        ChangeNotifierProvider(create: (_) => AttendanceProvider()),
        ChangeNotifierProvider(create: (_) => FeeProvider()),
        ChangeNotifierProvider(create: (_) => LeaveProvider()),
        ChangeNotifierProvider(create: (_) => SupportProvider()),
        ChangeNotifierProvider(create: (_) => TeachingProvider()),
        ChangeNotifierProvider(create: (_) => NotificationProvider()),
        ChangeNotifierProvider(create: (_) => QuizProvider()),
        ChangeNotifierProvider(create: (_) => VersionProvider()),
      ],
      child: RealtimeBootstrap(
        onOpen: (type, {taskId}) => _openFromNotification(type),
        child: MaterialApp(
          navigatorKey: appNavigatorKey,
          title: "4VISION TECHNOLOGIES LMS",
          debugShowCheckedModeBanner: false,
          theme: ThemeData(
          brightness: Brightness.light,
          scaffoldBackgroundColor: AppColors.bg,
          fontFamily: null,
          colorScheme: const ColorScheme.light(
            primary: AppColors.blue,
            secondary: AppColors.blueDark,
            tertiary: AppColors.blue,
            surface: AppColors.card,
            onSurface: AppColors.ink,
          ),
          textTheme: const TextTheme(
            headlineMedium: TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: AppColors.ink),
            titleLarge: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: AppColors.ink),
            titleMedium: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: AppColors.ink),
            bodyLarge: TextStyle(fontSize: 15, fontWeight: FontWeight.w400, color: AppColors.ink),
            bodyMedium: TextStyle(fontSize: 14, fontWeight: FontWeight.w400, color: AppColors.ink),
            bodySmall: TextStyle(fontSize: 12, fontWeight: FontWeight.w400, color: AppColors.muted),
          ),
          progressIndicatorTheme: const ProgressIndicatorThemeData(
            color: AppColors.blue,
          ),
          appBarTheme: const AppBarTheme(
            backgroundColor: Colors.transparent,
            foregroundColor: AppColors.ink,
            elevation: 0,
            scrolledUnderElevation: 0,
            surfaceTintColor: Colors.transparent,
            titleTextStyle: TextStyle(
              fontSize: 17,
              fontWeight: FontWeight.w600,
              color: AppColors.ink,
            ),
          ),
          cardTheme: const CardThemeData(
            elevation: 0,
            shadowColor: Colors.transparent,
            surfaceTintColor: Colors.transparent,
            color: AppColors.card,
            margin: EdgeInsets.zero,
          ),
          dialogTheme: const DialogThemeData(
            elevation: 0,
            shadowColor: Colors.transparent,
            surfaceTintColor: Colors.transparent,
          ),
          bottomSheetTheme: const BottomSheetThemeData(
            elevation: 0,
            shadowColor: Colors.transparent,
            surfaceTintColor: Colors.transparent,
            backgroundColor: Colors.white,
          ),
          pageTransitionsTheme: const PageTransitionsTheme(
            builders: {
              TargetPlatform.android: FadeUpwardsPageTransitionsBuilder(),
              TargetPlatform.iOS: ZoomPageTransitionsBuilder(),
              TargetPlatform.macOS: FadeUpwardsPageTransitionsBuilder(),
            },
          ),
          elevatedButtonTheme: ElevatedButtonThemeData(
            style: ElevatedButton.styleFrom(
              backgroundColor: AppColors.blue,
              foregroundColor: Colors.white,
              elevation: 0,
              shadowColor: Colors.transparent,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(100),
              ),
            ),
          ),
          outlinedButtonTheme: OutlinedButtonThemeData(
            style: OutlinedButton.styleFrom(
              foregroundColor: AppColors.ink,
              side: const BorderSide(color: AppColors.line),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(100),
              ),
            ),
          ),
          splashFactory: InkRipple.splashFactory,
          useMaterial3: true,
        ),
        builder: (context, child) {
          final ui = context.watch<UiProvider>();
          return ForceUpdateGate(
            child: AppSnackHost(
              child: AppLoadingOverlay(
                loading: ui.globalLoading,
                message: ui.loadingMessage,
                child: child ?? const SizedBox.shrink(),
              ),
            ),
          );
        },
        home: const SplashScreen(),
      ),
      ),
    );
  }
}
