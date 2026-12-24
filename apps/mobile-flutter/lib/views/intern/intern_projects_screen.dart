import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api_errors.dart';
import '../../core/constants/app_colors.dart';
import '../../core/constants/app_motion.dart';
import '../../core/responsive.dart';
import '../../models/task.dart';
import '../../providers/auth_provider.dart';
import '../../providers/project_provider.dart';
import '../../providers/task_provider.dart';
import '../../providers/ui_provider.dart';
import '../../widgets/app_loader.dart';
import '../tasks/task_detail_screen.dart';

const _projectStatuses = <String>[
  'ASSIGNED',
  'IN_PROGRESS',
  'BLOCKED',
  'SUBMITTED',
  'DONE',
];

String internProjectStatusLabel(String status) {
  switch (status) {
    case 'IN_PROGRESS':
      return 'In progress';
    case 'BLOCKED':
      return 'Blocked';
    case 'SUBMITTED':
      return 'Submitted';
    case 'REVIEWED':
      return 'Reviewed';
    case 'DONE':
      return 'Completed';
    case 'ASSIGNED':
    default:
      return 'Assigned';
  }
}

Color internProjectStatusColor(String status) {
  switch (status) {
    case 'DONE':
    case 'REVIEWED':
      return const Color(0xFF059669);
    case 'SUBMITTED':
      return AppColors.blueDark;
    case 'BLOCKED':
      return AppColors.danger;
    case 'IN_PROGRESS':
      return const Color(0xFFD97706);
    case 'ASSIGNED':
    default:
      return AppColors.muted;
  }
}

String _fmtDay(DateTime? d) {
  if (d == null) return '';
  final local = d.toLocal();
  return '${local.year}-${local.month.toString().padLeft(2, '0')}-${local.day.toString().padLeft(2, '0')}';
}

/// Intern-facing projects hub: assigned projects, progress updates, tasks.
class InternProjectsScreen extends StatefulWidget {
  const InternProjectsScreen({super.key});

  @override
  State<InternProjectsScreen> createState() => _InternProjectsScreenState();
}

class _InternProjectsScreenState extends State<InternProjectsScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      context.read<ProjectProvider>().load(silent: true);
    });
  }

  Future<void> _refresh() async {
    await Future.wait([
      context.read<ProjectProvider>().load(silent: true),
      context.read<TaskProvider>().load(silent: true),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final projects = context.watch<ProjectProvider>();
    final tasks = context.watch<TaskProvider>();
    final userId = auth.user?.id ?? '';
    final mine = tasks.tasksForUser(userId);
    final pad = AppResponsive.pagePad(context);
    final pushed = ModalRoute.of(context)?.canPop ?? false;
    final bottom = pushed
        ? AppResponsive.pageBottom(context)
        : AppResponsive.shellBottom(context);
    final list = projects.projects;
    final activeCount =
        list.where((p) => p.status != 'DONE' && p.status != 'REVIEWED').length;

    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        title: const Text('My Projects'),
        backgroundColor: AppColors.bg,
        foregroundColor: AppColors.ink,
        centerTitle: true,
      ),
      body: projects.loading && list.isEmpty && mine.isEmpty
          ? const Center(child: AppLoader())
          : RefreshIndicator(
              color: AppColors.blue,
              onRefresh: _refresh,
              child: ListView(
                padding: EdgeInsets.fromLTRB(pad, 8, pad, bottom),
                physics: const AlwaysScrollableScrollPhysics(),
                children: [
                  _overviewCard(
                    total: list.length,
                    active: activeCount,
                    avg: projects.averageProgress,
                  ),
                  const SizedBox(height: 16),
                  const Text(
                    'ASSIGNED PROJECTS',
                    style: TextStyle(
                      color: AppColors.muted,
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 0.5,
                    ),
                  ),
                  const SizedBox(height: 8),
                  if (list.isEmpty)
                    _emptyProjects()
                  else
                    ...list.map(
                      (p) => Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: _ProjectCard(
                          project: p,
                          onTap: () => _openUpdateSheet(context, p),
                        ),
                      ),
                    ),
                  if (mine.isNotEmpty) ...[
                    const SizedBox(height: 16),
                    const Text(
                      'ASSIGNED TASKS',
                      style: TextStyle(
                        color: AppColors.muted,
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 0.5,
                      ),
                    ),
                    const SizedBox(height: 8),
                    ...mine.map(
                      (task) => Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: _taskTile(context, task),
                      ),
                    ),
                  ],
                ],
              ),
            ),
    );
  }

  Widget _overviewCard({
    required int total,
    required int active,
    required int avg,
  }) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'PROJECT OVERVIEW',
            style: TextStyle(
              color: AppColors.ink,
              fontSize: 12,
              fontWeight: FontWeight.w800,
              letterSpacing: 0.5,
            ),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              _metric('Total', '$total'),
              _metric('Active', '$active'),
              _metric('Avg progress', '$avg%'),
            ],
          ),
          const SizedBox(height: 12),
          ClipRRect(
            borderRadius: BorderRadius.circular(100),
            child: LinearProgressIndicator(
              value: (avg / 100).clamp(0.0, 1.0),
              minHeight: 8,
              backgroundColor: AppColors.line,
              color: AppColors.blue,
            ),
          ),
        ],
      ),
    );
  }

  Widget _metric(String label, String value) {
    return Expanded(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            value,
            style: const TextStyle(
              fontWeight: FontWeight.w800,
              fontSize: 18,
              color: AppColors.ink,
            ),
          ),
          Text(
            label,
            style: const TextStyle(
              color: AppColors.muted,
              fontSize: 11,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }

  Widget _emptyProjects() {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 28),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.line),
      ),
      child: const Column(
        children: [
          Icon(
            CupertinoIcons.briefcase,
            size: 34,
            color: AppColors.muted,
          ),
          SizedBox(height: 10),
          Text(
            'No projects assigned yet',
            style: TextStyle(
              fontWeight: FontWeight.w700,
              fontSize: 15,
              color: AppColors.ink,
            ),
          ),
          SizedBox(height: 4),
          Text(
            'Your mentor will assign a project here. Pull down to refresh.',
            textAlign: TextAlign.center,
            style: TextStyle(color: AppColors.muted, fontSize: 12.5),
          ),
        ],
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
                      '${late ? 'Late · ' : ''}Due ${_fmtDay(task.dueAt)}'
                      '${task.assignedBy.isNotEmpty ? ' · by ${task.assignedBy}' : ''}',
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

class _ProjectCard extends StatelessWidget {
  final InternProject project;
  final VoidCallback onTap;

  const _ProjectCard({required this.project, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final color = internProjectStatusColor(project.status);
    final status = internProjectStatusLabel(project.status);
    final due = project.deadline;
    final late = due != null &&
        project.status != 'DONE' &&
        project.status != 'REVIEWED' &&
        due.isBefore(DateTime.now());
    final repo = (project.repoUrl ?? '').trim();

    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: AppColors.line),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Text(
                      project.title,
                      style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 15.5,
                        color: AppColors.ink,
                        height: 1.25,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: color.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(100),
                    ),
                    child: Text(
                      status,
                      style: TextStyle(
                        color: color,
                        fontSize: 10.5,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                ],
              ),
              if ((project.description ?? '').trim().isNotEmpty) ...[
                const SizedBox(height: 6),
                Text(
                  project.description!.trim(),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: AppColors.muted,
                    fontSize: 12.5,
                    height: 1.35,
                  ),
                ),
              ],
              const SizedBox(height: 10),
              ClipRRect(
                borderRadius: BorderRadius.circular(100),
                child: LinearProgressIndicator(
                  value: (project.progressPercent / 100).clamp(0.0, 1.0),
                  minHeight: 7,
                  backgroundColor: AppColors.line,
                  color: AppColors.blue,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                [
                  '${project.progressPercent}% complete',
                  if (due != null)
                    '${late ? 'Overdue' : 'Due'} ${_fmtDay(due)}',
                  if ((project.techStack ?? '').trim().isNotEmpty)
                    project.techStack!.trim(),
                ].join(' · '),
                style: TextStyle(
                  color: late ? AppColors.danger : AppColors.muted,
                  fontSize: 11.5,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: onTap,
                      icon: const Icon(CupertinoIcons.pencil, size: 15),
                      label: const Text('Update progress'),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: AppColors.blueDark,
                        side: const BorderSide(color: AppColors.line),
                        padding: const EdgeInsets.symmetric(vertical: 10),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                    ),
                  ),
                  if (repo.isNotEmpty) ...[
                    const SizedBox(width: 8),
                    IconButton(
                      tooltip: 'Open repository',
                      onPressed: () async {
                        final uri = Uri.tryParse(repo);
                        if (uri == null) return;
                        await launchUrl(
                          uri,
                          mode: LaunchMode.externalApplication,
                        );
                      },
                      icon: const Icon(
                        CupertinoIcons.link,
                        color: AppColors.blueDark,
                      ),
                    ),
                  ],
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

Future<void> _openUpdateSheet(
  BuildContext context,
  InternProject project,
) async {
  var status = project.status;
  var progress = project.progressPercent.clamp(0, 100).toDouble();
  var saving = false;

  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.white,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
    ),
    builder: (sheetContext) {
      return StatefulBuilder(
        builder: (sheetContext, setSheetState) {
          return Padding(
            padding: EdgeInsets.fromLTRB(
              18,
              14,
              18,
              MediaQuery.of(sheetContext).viewInsets.bottom + 20,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: AppColors.line,
                      borderRadius: BorderRadius.circular(100),
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                const Text(
                  'Update project',
                  style: TextStyle(
                    fontWeight: FontWeight.w800,
                    fontSize: 17,
                    color: AppColors.ink,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  project.title,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: AppColors.muted,
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: 16),
                const Text(
                  'STATUS',
                  style: TextStyle(
                    color: AppColors.muted,
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.5,
                  ),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: _projectStatuses.map((s) {
                    final selected = status == s;
                    return GestureDetector(
                      onTap: () => setSheetState(() => status = s),
                      child: AnimatedContainer(
                        duration: AppMotion.fast,
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 8,
                        ),
                        decoration: BoxDecoration(
                          color:
                              selected ? const Color(0xFF1A1C2E) : Colors.white,
                          borderRadius: BorderRadius.circular(100),
                          border: Border.all(
                            color: selected
                                ? const Color(0xFF1A1C2E)
                                : AppColors.line,
                          ),
                        ),
                        child: Text(
                          internProjectStatusLabel(s),
                          style: TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
                            color: selected ? Colors.white : AppColors.ink,
                          ),
                        ),
                      ),
                    );
                  }).toList(),
                ),
                const SizedBox(height: 18),
                Row(
                  children: [
                    const Text(
                      'PROGRESS',
                      style: TextStyle(
                        color: AppColors.muted,
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 0.5,
                      ),
                    ),
                    const Spacer(),
                    Text(
                      '${progress.round()}%',
                      style: const TextStyle(
                        color: AppColors.blueDark,
                        fontWeight: FontWeight.w800,
                        fontSize: 15,
                      ),
                    ),
                  ],
                ),
                Slider(
                  value: progress,
                  min: 0,
                  max: 100,
                  divisions: 20,
                  activeColor: AppColors.blue,
                  inactiveColor: AppColors.line,
                  label: '${progress.round()}%',
                  onChanged: (v) => setSheetState(() => progress = v),
                ),
                const SizedBox(height: 8),
                SizedBox(
                  width: double.infinity,
                  height: 48,
                  child: FilledButton(
                    style: FilledButton.styleFrom(
                      backgroundColor: const Color(0xFF2563EB),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                    onPressed: saving
                        ? null
                        : () async {
                            if (status == 'DONE' && progress < 100) {
                              progress = 100;
                              setSheetState(() {});
                            }
                            setSheetState(() => saving = true);
                            final navigator = Navigator.of(sheetContext);
                            final ui = context.read<UiProvider>();
                            try {
                              await context.read<ProjectProvider>().update(
                                    project.id,
                                    status: status,
                                    progressPercent: progress.round(),
                                  );
                              if (navigator.canPop()) navigator.pop();
                              ui.showSnack('Project updated');
                            } catch (e) {
                              setSheetState(() => saving = false);
                              ui.showSnack(
                                ApiErrors.friendly(e),
                                tone: AppSnackTone.error,
                              );
                            }
                          },
                    child: saving
                        ? const SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : const Text(
                            'Save update',
                            style: TextStyle(fontWeight: FontWeight.w700),
                          ),
                  ),
                ),
              ],
            ),
          );
        },
      );
    },
  );
}
