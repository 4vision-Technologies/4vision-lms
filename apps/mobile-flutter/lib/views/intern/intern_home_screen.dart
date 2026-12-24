import 'dart:async';

import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/constants/app_brand.dart';
import '../../core/constants/app_colors.dart';
import '../../core/constants/app_motion.dart';
import '../../core/responsive.dart';
import '../../models/task.dart';
import '../../providers/attendance_provider.dart';
import '../../providers/auth_provider.dart';
import '../../providers/notification_provider.dart';
import '../../providers/project_provider.dart';
import '../../providers/task_provider.dart';
import '../../providers/ui_provider.dart';
import '../../widgets/app_loader.dart';
import '../../widgets/brand_logo.dart';
import '../notifications/notifications_screen.dart';
import '../tasks/task_detail_screen.dart';
import 'intern_projects_screen.dart';

/// Intern dashboard — assigned projects, progress, office hours and tasks.
class InternHomeScreen extends StatefulWidget {
  const InternHomeScreen({super.key});

  @override
  State<InternHomeScreen> createState() => _InternHomeScreenState();
}

class _InternHomeScreenState extends State<InternHomeScreen>
    with WidgetsBindingObserver {
  bool _refreshing = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) => _refresh());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      unawaited(_refresh(silent: true));
    }
  }

  Future<void> _refresh({bool silent = false}) async {
    if (!mounted || _refreshing) return;
    _refreshing = true;
    if (!silent && mounted) setState(() {});
    try {
      await Future.wait([
        context.read<ProjectProvider>().load(silent: true),
        context.read<TaskProvider>().load(silent: true),
        context.read<AttendanceProvider>().loadMine(silent: true),
        context.read<NotificationProvider>().load(),
      ]);
    } catch (_) {
      // Keep last good state; errors surface in the individual sections.
    } finally {
      _refreshing = false;
      if (mounted) setState(() {});
    }
  }

  String _fmtDay(DateTime? d) {
    if (d == null) return '';
    final local = d.toLocal();
    const months = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    return '${local.day} ${months[local.month - 1]} ${local.year}';
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final projects = context.watch<ProjectProvider>();
    final tasks = context.watch<TaskProvider>();
    final attendance = context.watch<AttendanceProvider>();
    final notes = context.watch<NotificationProvider>();
    final uid = auth.user?.id ?? '';
    final pad = AppResponsive.pagePad(context);
    final bottom = AppResponsive.shellBottom(context);

    final projectList = projects.projects;
    final current = projects.current;
    final myTasks = tasks.tasksForUser(uid);
    final previewTasks = myTasks.take(3).toList();
    final todayHours = uid.isEmpty
        ? '0m'
        : AttendanceProvider.formatHours(attendance.todayMinutesFor(uid));
    final totalHours = uid.isEmpty
        ? '0m'
        : AttendanceProvider.formatHours(attendance.totalMinutesFor(uid));
    final displayName = auth.user?.name.trim().isNotEmpty == true
        ? auth.user!.name.trim()
        : 'Intern';
    final track = (auth.user?.track?.trim().isNotEmpty ?? false)
        ? auth.user!.track!.trim()
        : 'Internship';
    final avatar = auth.avatarImage;
    final unread = notes.unreadCount;

    if (projects.loading && projectList.isEmpty && myTasks.isEmpty) {
      return const Scaffold(
        backgroundColor: AppColors.bg,
        body: Center(child: AppLoader()),
      );
    }

    return Scaffold(
      backgroundColor: AppColors.bg,
      body: SafeArea(
        child: RefreshIndicator(
          color: AppColors.blue,
          onRefresh: () => _refresh(),
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(
              parent: BouncingScrollPhysics(),
            ),
            padding: EdgeInsets.fromLTRB(pad, 10, pad, bottom + 12),
            children: [
              Row(
                children: [
                  const BrandMark(size: 36),
                  const SizedBox(width: 10),
                  const Expanded(
                    child: Text(
                      AppBrand.shortName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                        color: AppColors.ink,
                        letterSpacing: -0.2,
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: 'Messages',
                    onPressed: () {
                      Navigator.of(context).push(
                        AppMotion.fadeSlide(const NotificationsScreen()),
                      );
                    },
                    icon: Badge(
                      isLabelVisible: unread > 0,
                      label: Text(
                        unread > 9 ? '9+' : '$unread',
                        style: const TextStyle(fontSize: 10),
                      ),
                      backgroundColor: AppColors.danger,
                      child: const Icon(
                        Icons.notifications_none_rounded,
                        color: AppColors.ink,
                        size: 24,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  CircleAvatar(
                    radius: 22,
                    backgroundColor: const Color(0xFFEEF1F6),
                    backgroundImage: avatar,
                    child: avatar == null
                        ? Text(
                            displayName.isNotEmpty
                                ? displayName[0].toUpperCase()
                                : 'I',
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              color: AppColors.ink,
                            ),
                          )
                        : null,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          displayName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 22,
                            fontWeight: FontWeight.w800,
                            color: AppColors.ink,
                            letterSpacing: -0.5,
                            height: 1.1,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Intern · $track',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: AppColors.muted,
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 5,
                    ),
                    decoration: BoxDecoration(
                      color: const Color(0xFFEEF1F6),
                      borderRadius: BorderRadius.circular(100),
                    ),
                    child: const Text(
                      'INTERN',
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w800,
                        color: AppColors.muted,
                        letterSpacing: 0.5,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              _currentProjectCard(context, current),
              const SizedBox(height: 14),
              Row(
                children: [
                  Expanded(
                    child: _statTile(
                      icon: CupertinoIcons.briefcase_fill,
                      label: 'Projects',
                      value: '${projectList.length}',
                      onTap: () => context.read<UiProvider>().setNavIndex(1),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: _statTile(
                      icon: CupertinoIcons.chart_bar_fill,
                      label: 'Avg progress',
                      value: '${projects.averageProgress}%',
                      onTap: () => context.read<UiProvider>().setNavIndex(1),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: _statTile(
                      icon: CupertinoIcons.clock_fill,
                      label: 'Hours today',
                      value: todayHours,
                      onTap: () => context.read<UiProvider>().setNavIndex(2),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: _statTile(
                      icon: Icons.fingerprint,
                      label: 'Total hours',
                      value: totalHours,
                      onTap: () => context.read<UiProvider>().setNavIndex(2),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 4),
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text(
                  'Office hours today $todayHours · Total $totalHours',
                  style: const TextStyle(
                    color: AppColors.muted,
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              const SizedBox(height: 16),
              Row(
                children: [
                  const Expanded(
                    child: Text(
                      'YOUR PROJECTS',
                      style: TextStyle(
                        color: AppColors.ink,
                        fontSize: 13,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 0.6,
                      ),
                    ),
                  ),
                  if (projectList.isNotEmpty)
                    GestureDetector(
                      onTap: () => context.read<UiProvider>().setNavIndex(1),
                      child: Text(
                        'View all (${projectList.length})',
                        style: const TextStyle(
                          color: AppColors.blueDark,
                          fontWeight: FontWeight.w700,
                          fontSize: 13,
                        ),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 10),
              if (projectList.isEmpty)
                _noProjectsCard()
              else
                ...projectList.take(3).map((p) => Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: _miniProjectCard(context, p),
                    )),
              if (previewTasks.isNotEmpty) ...[
                const SizedBox(height: 16),
                Row(
                  children: [
                    const Expanded(
                      child: Text(
                        'ACTIVE WORK',
                        style: TextStyle(
                          color: AppColors.ink,
                          fontSize: 13,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 0.6,
                        ),
                      ),
                    ),
                    if (myTasks.length > 3)
                      GestureDetector(
                        onTap: () => context.read<UiProvider>().setNavIndex(1),
                        child: const Text(
                          'See all',
                          style: TextStyle(
                            color: AppColors.blueDark,
                            fontWeight: FontWeight.w700,
                            fontSize: 13,
                          ),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 10),
                ...previewTasks.map(
                  (t) => Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: _taskTile(context, t),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _currentProjectCard(BuildContext context, InternProject? current) {
    if (current == null) {
      return const SizedBox.shrink();
    }
    final color = internProjectStatusColor(current.status);
    final status = internProjectStatusLabel(current.status);
    return Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: () => context.read<UiProvider>().setNavIndex(1),
        child: Ink(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: AppColors.line),
            gradient: const LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [
                Color(0xFFEFF6FF),
                Color(0xFFDBEAFE),
                Color(0xFFBFDBFE),
              ],
            ),
          ),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Text(
                      'CURRENT PROJECT',
                      style: TextStyle(
                        color: AppColors.blueDark,
                        fontSize: 10,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 0.7,
                      ),
                    ),
                    const Spacer(),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 3,
                      ),
                      decoration: BoxDecoration(
                        color: color.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(100),
                      ),
                      child: Text(
                        status,
                        style: TextStyle(
                          color: color,
                          fontSize: 10,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  current.title,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: AppColors.ink,
                    fontSize: 16,
                    fontWeight: FontWeight.w800,
                    height: 1.2,
                    letterSpacing: -0.2,
                  ),
                ),
                const SizedBox(height: 8),
                ClipRRect(
                  borderRadius: BorderRadius.circular(100),
                  child: LinearProgressIndicator(
                    value: (current.progressPercent / 100).clamp(0.0, 1.0),
                    minHeight: 6,
                    backgroundColor: Colors.white.withValues(alpha: 0.7),
                    color: AppColors.blueDark,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  [
                    '${current.progressPercent}% complete',
                    if (current.deadline != null)
                      'Due ${_fmtDay(current.deadline)}',
                  ].join(' · '),
                  style: const TextStyle(
                    color: AppColors.blueDark,
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _statTile({
    required IconData icon,
    required String label,
    required String value,
    VoidCallback? onTap,
  }) {
    return Material(
      color: Colors.transparent,
      borderRadius: BorderRadius.circular(14),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: Ink(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: AppColors.line),
            gradient: const LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [Color(0xFFEFF6FF), Color(0xFFDBEAFE)],
            ),
          ),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
            child: Row(
              children: [
                Icon(icon, size: 19, color: AppColors.blueDark),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        value,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          color: AppColors.ink,
                          fontWeight: FontWeight.w800,
                          fontSize: 16,
                          height: 1.1,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: AppColors.blueDark.withValues(alpha: 0.9),
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _noProjectsCard() {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 22),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.line),
      ),
      child: const Column(
        children: [
          Icon(CupertinoIcons.briefcase, color: AppColors.muted, size: 28),
          SizedBox(height: 8),
          Text(
            'No projects assigned yet',
            style: TextStyle(
              fontWeight: FontWeight.w700,
              fontSize: 14.5,
              color: AppColors.ink,
            ),
          ),
          SizedBox(height: 4),
          Text(
            'Your mentor will assign a project here.',
            style: TextStyle(color: AppColors.muted, fontSize: 12.5),
          ),
        ],
      ),
    );
  }

  Widget _miniProjectCard(BuildContext context, InternProject p) {
    final color = internProjectStatusColor(p.status);
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () {
          Navigator.of(context).push(
            AppMotion.fadeSlide(const InternProjectsScreen()),
          );
        },
        child: Container(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: AppColors.line),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      p.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontWeight: FontWeight.w700,
                        fontSize: 14.5,
                        color: AppColors.ink,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: color.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(100),
                    ),
                    child: Text(
                      internProjectStatusLabel(p.status),
                      style: TextStyle(
                        color: color,
                        fontSize: 10,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              ClipRRect(
                borderRadius: BorderRadius.circular(100),
                child: LinearProgressIndicator(
                  value: (p.progressPercent / 100).clamp(0.0, 1.0),
                  minHeight: 5,
                  backgroundColor: AppColors.line,
                  color: AppColors.blue,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                [
                  '${p.progressPercent}% complete',
                  if (p.deadline != null) 'Due ${_fmtDay(p.deadline)}',
                ].join(' · '),
                style: const TextStyle(
                  color: AppColors.muted,
                  fontSize: 11.5,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _taskTile(BuildContext context, AssignedTask task) {
    final done = task.status == 'DONE' || task.status == 'REVIEWED';
    final late = !done &&
        task.status != 'SUBMITTED' &&
        task.dueAt.isBefore(DateTime.now());
    final color = done
        ? const Color(0xFF059669)
        : late
            ? AppColors.danger
            : AppColors.blueDark;
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () {
          Navigator.of(context).push(
            AppMotion.fadeSlide(TaskDetailScreen(taskId: task.id)),
          );
        },
        child: Container(
          padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: AppColors.line),
          ),
          child: Row(
            children: [
              Icon(
                done
                    ? CupertinoIcons.checkmark_seal_fill
                    : CupertinoIcons.checkmark_seal,
                color: color,
                size: 22,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      task.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontWeight: FontWeight.w700,
                        fontSize: 14.5,
                        color: AppColors.ink,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${late ? 'Late · ' : ''}Due ${_fmtDay(task.dueAt)}',
                      style: TextStyle(
                        color: late ? color : AppColors.muted,
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
              const Icon(
                CupertinoIcons.chevron_right,
                size: 18,
                color: AppColors.muted,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
