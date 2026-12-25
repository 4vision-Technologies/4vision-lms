import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;

import '../core/constants/api_config.dart';
import '../core/notification_router.dart';
import '../providers/attendance_provider.dart';
import '../providers/auth_provider.dart';
import '../providers/course_provider.dart';
import '../providers/fee_provider.dart';
import '../providers/leave_provider.dart';
import '../providers/notification_provider.dart';
import '../providers/project_provider.dart';
import '../providers/support_provider.dart';
import '../providers/task_provider.dart';
import '../providers/teaching_provider.dart';
import '../providers/ui_provider.dart';
import 'api_client.dart';
import 'notify_tone.dart';

typedef RealtimeOpenHandler = void Function(String type, {String? taskId});

/// Socket.IO client for live `notification` events from the Nest API (`/realtime`).
class RealtimeService {
  RealtimeService._();
  static final RealtimeService instance = RealtimeService._();

  io.Socket? _socket;
  String? _userId;

  UiProvider? _ui;
  AuthProvider? _auth;
  AttendanceProvider? _attendance;
  NotificationProvider? _notes;
  SupportProvider? _support;
  TaskProvider? _tasks;
  TeachingProvider? _teaching;
  CourseProvider? _courses;
  FeeProvider? _fees;
  LeaveProvider? _leave;
  ProjectProvider? _projects;
  RealtimeOpenHandler? _onOpen;

  void bind({
    required UiProvider ui,
    AuthProvider? auth,
    AttendanceProvider? attendance,
    required NotificationProvider notes,
    required SupportProvider support,
    required TaskProvider tasks,
    required TeachingProvider teaching,
    required CourseProvider courses,
    FeeProvider? fees,
    LeaveProvider? leave,
    ProjectProvider? projects,
    required RealtimeOpenHandler onOpen,
  }) {
    _ui = ui;
    _auth = auth;
    _attendance = attendance;
    _notes = notes;
    _support = support;
    _tasks = tasks;
    _teaching = teaching;
    _courses = courses;
    _fees = fees;
    _leave = leave;
    _projects = projects;
    _onOpen = onOpen;
  }

  bool get isConnected => _socket?.connected == true;

  void connect(String userId, {String? accessToken}) {
    final id = userId.trim();
    if (id.isEmpty) return;
    final token = (accessToken ?? ApiClient.instance.token ?? '').trim();
    if (token.isEmpty) {
      debugPrint('Realtime skipped: missing access token');
      return;
    }
    if (_socket != null && _userId == id && _socket!.connected) return;

    disconnect();
    _userId = id;

    final origin = ApiConfig.baseUrl.replaceAll(RegExp(r'/$'), '');
    _socket = io.io(
      origin,
      io.OptionBuilder()
          .setPath('/realtime')
          .setTransports(['websocket', 'polling'])
          .setAuth({'token': token})
          .enableForceNew()
          .enableAutoConnect()
          .enableReconnection()
          .setReconnectionAttempts(30)
          .setReconnectionDelay(1200)
          .build(),
    );

    _socket!
      ..onConnect((_) {
        debugPrint('Realtime connected');
        // Server ignores client userId and joins JWT sub; emit for compatibility.
        _socket?.emit('join', {'userId': id});
      })
      ..onDisconnect((_) => debugPrint('Realtime disconnected'))
      ..onConnectError((e) => debugPrint('Realtime connect error: $e'))
      ..on('notification', _handleNotification)
      ..on('course_updated', _handleCourseUpdated)
      ..on('course:updated', _handleCourseUpdated)
      ..on('enrollment:updated', _handleEnrollmentUpdated)
      ..on('fees:updated', _handleFeesUpdated)
      ..on('teaching:updated', _handleTeachingUpdated)
      ..on('attendance:updated', _handleAttendanceUpdated)
      ..on('user:updated', _handleUserUpdated)
      ..on('profile:updated', _handleUserUpdated)
      ..on('chat:message', _handleChatMessage)
      ..on('chat:receipt', _handleChatReceipt)
      ..on('chat:typing', _handleChatTyping);
  }

  void _refreshCourses() {
    final courses = _courses;
    if (courses == null) return;
    // Teachers/staff use TeachingProvider, not the student catalog endpoints.
    if (_auth?.user?.isStaff == true) return;
    unawaited(courses.fetchEnrolledCourses());
    unawaited(courses.fetchReportStats());
  }

  void _handleCourseUpdated(dynamic data) {
    _refreshCourses();
    final teaching = _teaching;
    if (teaching != null) unawaited(teaching.load(silent: true));
  }

  void _handleEnrollmentUpdated(dynamic data) {
    _refreshCourses();
    final fees = _fees;
    if (fees != null) unawaited(fees.load());
    final teaching = _teaching;
    if (teaching != null) unawaited(teaching.load(silent: true));
    unawaited(_auth?.refreshProfile() ?? Future.value());
  }

  void _handleFeesUpdated(dynamic data) {
    final fees = _fees;
    if (fees != null) unawaited(fees.load());
    _refreshCourses();
  }

  void _handleTeachingUpdated(dynamic data) {
    final teaching = _teaching;
    if (teaching != null) unawaited(teaching.load(silent: true));
    final tasks = _tasks;
    if (tasks != null) unawaited(tasks.load(silent: true));
  }

  void _handleAttendanceUpdated(dynamic data) {
    unawaited(_attendance?.loadMine(silent: true) ?? Future.value());
  }

  void _handleUserUpdated(dynamic data) {
    final map = data is Map ? Map<String, dynamic>.from(data) : null;
    final targetId = (map?['userId'] ?? map?['id'])?.toString();
    final me = _auth?.user?.id;
    if (targetId != null &&
        targetId.isNotEmpty &&
        me != null &&
        targetId != me) {
      return;
    }
    unawaited(_auth?.refreshProfile() ?? Future.value());
    final teaching = _teaching;
    if (teaching != null) unawaited(teaching.load(silent: true));
    final notes = _notes;
    if (notes != null) unawaited(notes.load());
  }

  void _handleChatMessage(dynamic data) {
    if (data is! Map) return;
    final map = Map<String, dynamic>.from(data);
    final threadId = map['threadId']?.toString();
    final support = _support;
    if (support == null) return;
    if (threadId != null &&
        support.threadId != null &&
        threadId != support.threadId) {
      return;
    }
    final msg = map['message'];
    if (msg is Map) {
      support.upsertLiveMessage(Map<String, dynamic>.from(msg));
    } else {
      unawaited(support.loadAdminChat(silent: true));
    }
  }

  void _handleChatReceipt(dynamic data) {
    if (data is! Map) return;
    final map = Map<String, dynamic>.from(data);
    final status = (map['status'] ?? '').toString();
    _support?.applyReceipt(status);
  }

  void _handleChatTyping(dynamic data) {
    if (data is! Map) return;
    final map = Map<String, dynamic>.from(data);
    final isAdmin = map['isAdmin'] == true;
    if (!isAdmin) return;
    final typing = map['typing'] == true;
    _support?.setAdminTyping(typing);
  }

  void disconnect() {
    final s = _socket;
    _socket = null;
    _userId = null;
    if (s == null) return;
    try {
      s.dispose();
    } catch (e) {
      debugPrint('Realtime disconnect: $e');
    }
  }

  void _handleNotification(dynamic data) {
    if (data is! Map) return;
    final map = Map<String, dynamic>.from(data);
    final title = (map['title'] ?? 'Notification').toString();
    final body = (map['body'] ?? '').toString();
    final type = (map['type'] ?? 'GENERAL').toString().toUpperCase();
    final payload = map['data'];
    final dataMap = payload is Map
        ? Map<String, dynamic>.from(payload)
        : <String, dynamic>{};
    final taskId = dataMap['taskId']?.toString();
    final feeCaseId =
        dataMap['feeCaseId']?.toString() ?? dataMap['caseId']?.toString();
    final leaveId = dataMap['leaveId']?.toString();
    final notificationId = map['id']?.toString();

    final notes = _notes;
    if (notes != null) {
      notes.upsertLive({
        'id': notificationId ?? 'live-${DateTime.now().millisecondsSinceEpoch}',
        'title': title,
        'body': body,
        'type': type,
        'read': false,
        'createdAt': map['createdAt']?.toString() ??
            DateTime.now().toUtc().toIso8601String(),
        'data': dataMap,
      });
      unawaited(notes.load());
    }
    if (type == 'CHAT') {
      final support = _support;
      if (support != null) unawaited(support.loadAdminChat(silent: true));
    }
    if (type == 'TASK') {
      final tasks = _tasks;
      final teaching = _teaching;
      if (tasks != null) unawaited(tasks.load(silent: true));
      if (teaching != null) unawaited(teaching.load(silent: true));
    }
    if (type == 'FEE' || type == 'PAYMENT' || feeCaseId != null) {
      final fees = _fees;
      if (fees != null) unawaited(fees.load());
      unawaited(_courses?.fetchReportStats() ?? Future.value());
    }
    if (type == 'LEAVE') {
      final leave = _leave;
      if (leave != null) unawaited(leave.load(silent: true));
    }
    final event = (dataMap['event'] ?? '').toString().toLowerCase();
    if (event == 'course_updated') {
      _refreshCourses();
    }
    if (event == 'project_assigned' || event == 'project_updated') {
      final projects = _projects;
      if (projects != null) unawaited(projects.load(silent: true));
    }
    if (event == 'enrollment_approved' ||
        event == 'enrollment_rejected' ||
        event == 'enrollment_assigned' ||
        event == 'course_removed' ||
        event == 'enrollment_status' ||
        event == 'teacher_assigned' ||
        event == 'course_assigned') {
      _handleEnrollmentUpdated(dataMap);
    }
    if (event == 'student_assigned' || event == 'student_unassigned') {
      _handleTeachingUpdated(dataMap);
    }
    if (event == 'fee_updated' ||
        event == 'fee_configured' ||
        event == 'payment_approved' ||
        event == 'payment_rejected') {
      _handleFeesUpdated(dataMap);
    }

    final text = body.trim().isEmpty ? title : body.trim();
    final displayTitle = type == 'CHAT'
        ? title
        : (title.trim().isEmpty
            ? NotificationRouter.labelForType(type)
            : title);
    final tipKey =
        notificationId ?? '$type:${leaveId ?? event}:${text.hashCode}';
    if (!NotificationRouter.shouldShowTip(tipKey)) return;
    unawaited(NotifyTone.instance.play());
    _ui?.showTip(
      text,
      title: displayTitle,
      duration: const Duration(seconds: 5),
      onTap: () {
        NotificationRouter.setPending(
          type: type,
          taskId: taskId,
          feeCaseId: feeCaseId,
          courseId: dataMap['courseId']?.toString(),
          leaveId: leaveId,
          event: dataMap['event']?.toString(),
          notificationId: notificationId,
        );
        _onOpen?.call(type, taskId: taskId);
      },
    );
  }
}
