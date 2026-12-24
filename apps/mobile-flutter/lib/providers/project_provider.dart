import 'package:flutter/foundation.dart';
import '../services/api_client.dart';

class InternProject {
  final String id;
  final String title;
  final String? description;
  final String status;
  final int progressPercent;
  final String? techStack;
  final String? repoUrl;
  final DateTime? deadline;
  final DateTime? startDate;
  final DateTime? updatedAt;

  const InternProject({
    required this.id,
    required this.title,
    this.description,
    required this.status,
    required this.progressPercent,
    this.techStack,
    this.repoUrl,
    this.deadline,
    this.startDate,
    this.updatedAt,
  });

  factory InternProject.fromJson(Map<String, dynamic> j) {
    return InternProject(
      id: j['id']?.toString() ?? '',
      title: j['title']?.toString() ?? '',
      description: j['description']?.toString(),
      status: j['status']?.toString() ?? 'ASSIGNED',
      progressPercent: (j['progressPercent'] as num?)?.toInt() ?? 0,
      techStack: j['techStack']?.toString(),
      repoUrl: j['repoUrl']?.toString(),
      deadline: DateTime.tryParse(j['deadline']?.toString() ?? ''),
      startDate: DateTime.tryParse(
          j['startDate']?.toString() ?? j['createdAt']?.toString() ?? ''),
      updatedAt: DateTime.tryParse(j['updatedAt']?.toString() ?? '')?.toLocal(),
    );
  }
}

/// Intern projects from GET /projects/me (separate from staff-assigned tasks).
class ProjectProvider extends ChangeNotifier {
  bool _loading = false;
  List<InternProject> _projects = [];

  bool get loading => _loading;
  List<InternProject> get projects => List.unmodifiable(_projects);

  /// Active project to highlight on the intern home screen.
  InternProject? get current {
    if (_projects.isEmpty) return null;
    for (final p in _projects) {
      if (p.status != 'DONE' && p.status != 'REVIEWED') return p;
    }
    return _projects.first;
  }

  int get averageProgress {
    if (_projects.isEmpty) return 0;
    final sum = _projects.fold<int>(0, (a, p) => a + p.progressPercent);
    return (sum / _projects.length).round();
  }

  Future<void> load({bool silent = false}) async {
    if (!silent) {
      _loading = true;
      notifyListeners();
    }
    try {
      final data = await ApiClient.instance.get('/projects/me');
      final list = data is List ? data : (data is Map ? data['items'] : null);
      _projects = ((list as List?) ?? const [])
          .whereType<Map>()
          .map((e) => InternProject.fromJson(Map<String, dynamic>.from(e)))
          .toList();
    } catch (e) {
      debugPrint('Projects load failed: $e');
      if (!silent) _projects = [];
    }
    _loading = false;
    notifyListeners();
  }

  /// Intern updates their own project progress / status (PATCH /projects/:id).
  Future<InternProject> update(
    String id, {
    String? status,
    int? progressPercent,
  }) async {
    final body = <String, dynamic>{
      if (status != null) 'status': status,
      if (progressPercent != null && progressPercent >= 0)
        'progressPercent': progressPercent > 100 ? 100 : progressPercent,
    };
    final data = await ApiClient.instance.patch('/projects/$id', body: body);
    if (data is! Map) {
      await load(silent: true);
      return _projects.firstWhere((p) => p.id == id);
    }
    final updated = InternProject.fromJson(Map<String, dynamic>.from(data));
    final idx = _projects.indexWhere((p) => p.id == id);
    if (idx >= 0) {
      _projects = [..._projects]..[idx] = updated;
    } else {
      _projects = [updated, ..._projects];
    }
    notifyListeners();
    return updated;
  }

  void clear() {
    _projects = [];
    notifyListeners();
  }
}
