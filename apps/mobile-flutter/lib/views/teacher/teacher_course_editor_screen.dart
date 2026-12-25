import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/api_errors.dart';
import '../../core/constants/app_colors.dart';
import '../../providers/teaching_provider.dart';
import '../../providers/ui_provider.dart';
import '../../services/api_client.dart';
import '../../widgets/app_loader.dart';

class _CategoryOption {
  final String name;
  const _CategoryOption(this.name);
}

class _BatchOption {
  final String code;
  final String name;
  const _BatchOption(this.code, this.name);
}

class _TopicDraft {
  String? id;
  final TextEditingController title;
  final TextEditingController minutes;

  _TopicDraft({this.id, String title = '', int minutes = 45})
      : title = TextEditingController(text: title),
        minutes = TextEditingController(text: '$minutes');

  void dispose() {
    title.dispose();
    minutes.dispose();
  }
}

class _SectionDraft {
  String? id;
  final TextEditingController title;
  final List<_TopicDraft> topics;

  _SectionDraft({this.id, String title = ''})
      : title = TextEditingController(text: title),
        topics = [];

  void dispose() {
    title.dispose();
    for (final t in topics) {
      t.dispose();
    }
  }
}

String? _idOrNull(dynamic raw) {
  final s = raw?.toString().trim() ?? '';
  return s.isEmpty ? null : s;
}

/// Teacher: create or edit a course with full details + roadmap.
/// Local state only — no global providers are watched here, so typing does not
/// rebuild other screens.
class TeacherCourseEditorScreen extends StatefulWidget {
  final String? courseId;

  const TeacherCourseEditorScreen({super.key, this.courseId});

  bool get isEdit => (courseId ?? '').trim().isNotEmpty;

  @override
  State<TeacherCourseEditorScreen> createState() =>
      _TeacherCourseEditorScreenState();
}

class _TeacherCourseEditorScreenState extends State<TeacherCourseEditorScreen> {
  final _titleCtrl = TextEditingController();
  final _descCtrl = TextEditingController();
  final _thumbCtrl = TextEditingController();
  final _durationCtrl = TextEditingController(text: '3');
  final _monthlyCtrl = TextEditingController(text: '0');
  final _totalCtrl = TextEditingController(text: '0');
  final _sections = <_SectionDraft>[];

  List<_CategoryOption> _categories = [];
  List<_BatchOption> _batches = [];
  String _category = '';
  String _batchCode = '';
  bool _published = false;
  bool _allowRequests = false;
  bool _totalAuto = true;

  bool _loading = true;
  bool _saving = false;
  String? _loadError;

  @override
  void initState() {
    super.initState();
    if (!widget.isEdit) {
      _sections.add(_SectionDraft(title: 'Month 1'));
    }
    unawaited(_load());
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _descCtrl.dispose();
    _thumbCtrl.dispose();
    _durationCtrl.dispose();
    _monthlyCtrl.dispose();
    _totalCtrl.dispose();
    for (final s in _sections) {
      s.dispose();
    }
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final results = await Future.wait<dynamic>([
        ApiClient.instance.get('/courses/categories'),
        ApiClient.instance.get('/batches'),
        if (widget.isEdit)
          ApiClient.instance.get('/courses/${widget.courseId}')
        else
          Future<dynamic>.value(null),
      ]);
      final categories = <_CategoryOption>[];
      final seenCategories = <String>{};
      for (final raw in (results[0] as List? ?? const [])) {
        final name = raw is Map
            ? (raw['name'] ?? '').toString().trim()
            : raw.toString().trim();
        if (name.isNotEmpty && seenCategories.add(name.toLowerCase())) {
          categories.add(_CategoryOption(name));
        }
      }
      final batches = <_BatchOption>[];
      for (final raw in (results[1] as List? ?? const [])) {
        if (raw is Map) {
          final code = (raw['code'] ?? '').toString().trim();
          final name = (raw['name'] ?? '').toString().trim();
          if (code.isNotEmpty) {
            batches.add(_BatchOption(code, name.isEmpty ? code : name));
          }
        }
      }
      final courseRaw = results[2];
      if (widget.isEdit && courseRaw is Map) {
        _applyCourse(Map<String, dynamic>.from(courseRaw));
      } else if (!widget.isEdit) {
        _category = categories.isEmpty ? 'General' : categories.first.name;
      }
      if (!mounted) return;
      setState(() {
        _categories = categories;
        _batches = batches;
        if (_category.isEmpty) {
          _category = _categories.isEmpty ? 'General' : _categories.first.name;
        }
        _loading = false;
        _loadError = null;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _loadError = ApiErrors.friendly(e);
      });
    }
  }

  void _applyCourse(Map<String, dynamic> map) {
    _titleCtrl.text = (map['title'] ?? '').toString();
    _descCtrl.text = (map['description'] ?? '').toString();
    _thumbCtrl.text = (map['thumbnailUrl'] ?? '').toString();
    final months = (map['durationMonths'] as num?)?.toInt() ?? 3;
    final monthly = (map['monthlyFee'] as num?)?.toInt() ?? 0;
    final total = (map['totalFee'] as num?)?.toInt() ?? 0;
    _durationCtrl.text = '${months < 1 ? 1 : months}';
    _monthlyCtrl.text = '$monthly';
    final computed = monthly * (months < 1 ? 1 : months);
    _totalCtrl.text = '${total > 0 ? total : computed}';
    _totalAuto = total <= 0 || total == computed;
    _category = (map['category'] ?? '').toString().trim();
    _batchCode = (map['batch'] ?? '').toString().trim();
    _published = map['published'] == true;
    _allowRequests = map['allowEnrollmentRequests'] == true;

    for (final s in _sections) {
      s.dispose();
    }
    _sections.clear();
    final outline = map['outline'];
    if (outline is List) {
      for (final rawSection in outline) {
        if (rawSection is! Map) continue;
        final sm = Map<String, dynamic>.from(rawSection);
        final section = _SectionDraft(
          id: _idOrNull(sm['id']),
          title: (sm['title'] ?? '').toString(),
        );
        final topics = sm['topics'];
        if (topics is List) {
          for (final rawTopic in topics) {
            if (rawTopic is! Map) continue;
            final tm = Map<String, dynamic>.from(rawTopic);
            section.topics.add(
              _TopicDraft(
                id: _idOrNull(tm['id']),
                title: (tm['title'] ?? '').toString(),
                minutes: (tm['minutes'] as num?)?.toInt() ?? 45,
              ),
            );
          }
        }
        _sections.add(section);
      }
    }
    if (_sections.isEmpty) {
      _sections.add(_SectionDraft(title: 'Month 1'));
    }
  }

  int _parseInt(TextEditingController c, {int fallback = 0}) {
    final v = int.tryParse(c.text.trim());
    return v ?? fallback;
  }

  int get _months {
    final m = _parseInt(_durationCtrl, fallback: 3);
    return m < 1 ? 1 : m;
  }

  int get _monthlyFee {
    final f = _parseInt(_monthlyCtrl, fallback: 0);
    return f < 0 ? 0 : f;
  }

  int get _totalFee {
    final t = _parseInt(_totalCtrl, fallback: 0);
    if (_totalAuto || t <= 0) return _monthlyFee * _months;
    return t;
  }

  void _onAutoPriceChanged() {
    if (!_totalAuto) return;
    _totalCtrl.text = '${_monthlyFee * _months}';
  }

  void _addSection() {
    setState(() {
      _sections.add(_SectionDraft(title: 'Month ${_sections.length + 1}'));
    });
  }

  void _removeSection(int index) {
    setState(() {
      _sections.removeAt(index).dispose();
    });
  }

  void _addTopic(int sectionIndex) {
    setState(() {
      _sections[sectionIndex].topics.add(_TopicDraft());
    });
  }

  void _removeTopic(int sectionIndex, int topicIndex) {
    setState(() {
      _sections[sectionIndex].topics.removeAt(topicIndex).dispose();
    });
  }

  Map<String, dynamic> _buildPayload() {
    final months = _months;
    final monthly = _monthlyFee;
    final total = _totalFee;
    final installment = (total / months).round();

    final outline = <Map<String, dynamic>>[];
    for (final s in _sections) {
      final sectionTitle = s.title.text.trim();
      final topics = <Map<String, dynamic>>[];
      for (final t in s.topics) {
        final topicTitle = t.title.text.trim();
        if (topicTitle.isEmpty) continue;
        final mins = int.tryParse(t.minutes.text.trim()) ?? 45;
        topics.add({
          if (t.id != null) 'id': t.id,
          'title': topicTitle,
          'minutes': mins < 5 ? 5 : mins,
          'order': topics.length,
        });
      }
      if (sectionTitle.isEmpty && topics.isEmpty) continue;
      outline.add({
        if (s.id != null) 'id': s.id,
        'title': sectionTitle.isEmpty
            ? 'Module ${outline.length + 1}'
            : sectionTitle,
        'order': outline.length,
        'topics': topics,
      });
    }

    return {
      'title': _titleCtrl.text.trim(),
      'category': _category.trim().isEmpty ? 'General' : _category.trim(),
      'batchLabel': _batchCode.trim().isEmpty ? null : _batchCode.trim(),
      'description':
          _descCtrl.text.trim().isEmpty ? null : _descCtrl.text.trim(),
      'thumbnailUrl':
          _thumbCtrl.text.trim().isEmpty ? null : _thumbCtrl.text.trim(),
      'durationMonths': months,
      'monthlyFee': monthly,
      'totalFee': total,
      'installmentCount': months,
      'installmentFee': installment,
      'published': _published,
      'allowEnrollmentRequests': _allowRequests,
      'outline': outline,
    };
  }

  Future<void> _save() async {
    if (_saving) return;
    final ui = context.read<UiProvider>();
    final teaching = context.read<TeachingProvider>();
    final navigator = Navigator.of(context);

    if (_titleCtrl.text.trim().isEmpty) {
      ui.showSnack('Course title is required', tone: AppSnackTone.error);
      return;
    }

    setState(() => _saving = true);
    try {
      final body = _buildPayload();
      final dynamic saved = widget.isEdit
          ? await ApiClient.instance
              .patch('/courses/${widget.courseId}', body: body)
          : await ApiClient.instance.post('/courses', body: body);
      final savedId = saved is Map ? saved['id']?.toString() : null;

      // Refresh only the teacher roster once after save.
      await teaching.load(silent: true);
      if (savedId != null && savedId.isNotEmpty) {
        teaching.selectCourse(savedId);
      }
      if (!mounted) return;
      ui.showSnack(
        widget.isEdit ? 'Course updated' : 'Course created',
        tone: AppSnackTone.success,
      );
      navigator.pop(true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      ui.showSnack(ApiErrors.friendly(e), tone: AppSnackTone.error);
    }
  }

  InputDecoration _fieldDec(String hint, {String? prefixText}) =>
      InputDecoration(
        hintText: hint,
        prefixText: prefixText,
        isDense: true,
        filled: true,
        fillColor: AppColors.bg,
        contentPadding:
            const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide.none,
        ),
      );

  Widget _label(String text) => Padding(
        padding: const EdgeInsets.only(bottom: 6, top: 12),
        child: Text(
          text,
          style: const TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w700,
            color: AppColors.muted,
          ),
        ),
      );

  Widget _card({
    required String title,
    String? subtitle,
    Widget? trailing,
    required List<Widget> children,
  }) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 15,
                        color: AppColors.ink,
                      ),
                    ),
                    if (subtitle != null) ...[
                      const SizedBox(height: 2),
                      Text(
                        subtitle,
                        style: const TextStyle(
                          color: AppColors.muted,
                          fontSize: 12,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              if (trailing != null) trailing,
            ],
          ),
          ...children,
        ],
      ),
    );
  }

  Widget _dropdown({
    required String value,
    required List<DropdownMenuItem<String>> items,
    required ValueChanged<String?> onChanged,
  }) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12),
      decoration: BoxDecoration(
        color: AppColors.bg,
        borderRadius: BorderRadius.circular(12),
      ),
      child: DropdownButtonHideUnderline(
        child: DropdownButton<String>(
          value: value,
          isExpanded: true,
          dropdownColor: Colors.white,
          borderRadius: BorderRadius.circular(12),
          icon: const Icon(Icons.keyboard_arrow_down_rounded),
          items: items,
          onChanged: onChanged,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        title: Text(widget.isEdit ? 'Edit course' : 'New course'),
        backgroundColor: AppColors.bg,
        elevation: 0,
      ),
      bottomNavigationBar: _loading || _loadError != null
          ? null
          : SafeArea(
              top: false,
              child: Container(
                padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
                decoration: const BoxDecoration(
                  color: Colors.white,
                  border: Border(top: BorderSide(color: AppColors.line)),
                ),
                child: SizedBox(
                  height: 50,
                  child: ElevatedButton.icon(
                    onPressed: _saving ? null : _save,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppColors.blueDark,
                      foregroundColor: Colors.white,
                      disabledBackgroundColor: AppColors.blueDark,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                    icon: _saving
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : const Icon(Icons.check_rounded, size: 20),
                    label: Text(
                      _saving
                          ? 'Saving…'
                          : (widget.isEdit ? 'Save changes' : 'Create course'),
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                  ),
                ),
              ),
            ),
      body: _loading
          ? const Center(child: AppLoader())
          : _loadError != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          _loadError!,
                          textAlign: TextAlign.center,
                          style: const TextStyle(color: AppColors.muted),
                        ),
                        const SizedBox(height: 12),
                        OutlinedButton(
                          onPressed: () {
                            setState(() {
                              _loading = true;
                              _loadError = null;
                            });
                            unawaited(_load());
                          },
                          child: const Text('Try again'),
                        ),
                      ],
                    ),
                  ),
                )
              : _formBody(),
    );
  }

  Widget _formBody() {
    final categoryNames = <String>[
      for (final c in _categories) c.name,
      if (_category.isNotEmpty && !_categories.any((c) => c.name == _category))
        _category,
    ];
    if (categoryNames.isEmpty) categoryNames.add('General');
    final selectedCategory =
        categoryNames.contains(_category) ? _category : categoryNames.first;

    final batchCodes = <String>[
      '',
      for (final b in _batches) b.code,
      if (_batchCode.isNotEmpty && !_batches.any((b) => b.code == _batchCode))
        _batchCode,
    ];
    final selectedBatch = batchCodes.contains(_batchCode) ? _batchCode : '';

    return Form(
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        children: [
          _card(
            title: 'Course details',
            subtitle: 'What students see in the app',
            children: [
              _label('Course title *'),
              TextField(
                controller: _titleCtrl,
                textCapitalization: TextCapitalization.words,
                decoration: _fieldDec('e.g. Flutter App Development'),
              ),
              _label('Category'),
              _dropdown(
                value: selectedCategory,
                items: [
                  for (final name in categoryNames)
                    DropdownMenuItem(value: name, child: Text(name)),
                ],
                onChanged: (v) => setState(() => _category = v ?? 'General'),
              ),
              _label('Batch'),
              _dropdown(
                value: selectedBatch,
                items: [
                  const DropdownMenuItem(
                    value: '',
                    child: Text('No batch (general course)'),
                  ),
                  for (final b in _batches)
                    DropdownMenuItem(
                      value: b.code,
                      child: Text(
                        '${b.code} — ${b.name}',
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  if (selectedBatch.isNotEmpty &&
                      !_batches.any((b) => b.code == selectedBatch))
                    DropdownMenuItem(
                      value: selectedBatch,
                      child: Text(selectedBatch),
                    ),
                ],
                onChanged: (v) => setState(() => _batchCode = v ?? ''),
              ),
              _label('Description / details'),
              TextField(
                controller: _descCtrl,
                maxLines: 5,
                minLines: 3,
                textCapitalization: TextCapitalization.sentences,
                decoration: _fieldDec(
                  'Outcomes, tools, projects, requirements…',
                ),
              ),
              _label('Cover image URL (optional)'),
              TextField(
                controller: _thumbCtrl,
                keyboardType: TextInputType.url,
                decoration: _fieldDec('https://…'),
              ),
            ],
          ),
          _card(
            title: 'Duration & fee',
            subtitle: 'Total fee and installment are calculated automatically',
            children: [
              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        _label('Duration (months)'),
                        TextField(
                          controller: _durationCtrl,
                          keyboardType: TextInputType.number,
                          onChanged: (_) => _onAutoPriceChanged(),
                          decoration: _fieldDec('3'),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        _label('Monthly fee'),
                        TextField(
                          controller: _monthlyCtrl,
                          keyboardType: TextInputType.number,
                          onChanged: (_) => _onAutoPriceChanged(),
                          decoration: _fieldDec('0', prefixText: 'PKR '),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              _label('Total fee'),
              TextField(
                controller: _totalCtrl,
                keyboardType: TextInputType.number,
                onChanged: (_) => _totalAuto = false,
                decoration: _fieldDec(
                  '${_monthlyFee * _months}',
                  prefixText: 'PKR ',
                ),
              ),
              const SizedBox(height: 10),
              AnimatedBuilder(
                animation: Listenable.merge([
                  _durationCtrl,
                  _monthlyCtrl,
                  _totalCtrl,
                ]),
                builder: (_, __) {
                  final total = _totalFee;
                  final months = _months;
                  return Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 10,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.softBlue,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(
                      'Total PKR $total · $months installment${months == 1 ? '' : 's'} of PKR ${(total / months).round()}',
                      style: const TextStyle(
                        fontWeight: FontWeight.w700,
                        fontSize: 12.5,
                        color: AppColors.blueDark,
                      ),
                    ),
                  );
                },
              ),
            ],
          ),
          _card(
            title: 'Publishing',
            children: [
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text(
                  'Publish to students',
                  style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                ),
                subtitle: const Text(
                  'Off = visible only to you and admin. On = shows in the student app.',
                  style: TextStyle(fontSize: 12),
                ),
                value: _published,
                activeThumbColor: AppColors.blueDark,
                onChanged: (v) => setState(() => _published = v),
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text(
                  'Allow enrollment requests',
                  style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                ),
                subtitle: const Text(
                  'Students can request to join this course from the app.',
                  style: TextStyle(fontSize: 12),
                ),
                value: _allowRequests,
                activeThumbColor: AppColors.blueDark,
                onChanged: (v) => setState(() => _allowRequests = v),
              ),
            ],
          ),
          _card(
            title: 'Roadmap',
            subtitle:
                'Modules and lectures — shown as the course roadmap in the app',
            trailing: TextButton.icon(
              onPressed: _addSection,
              icon: const Icon(Icons.add_rounded, size: 18),
              label: const Text('Module'),
            ),
            children: [
              if (_sections.isEmpty)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 10),
                  child: Text(
                    'No modules yet. Tap "Module" to add the first one.',
                    style: TextStyle(color: AppColors.muted, fontSize: 13),
                  ),
                ),
              for (var i = 0; i < _sections.length; i++)
                _sectionCard(i, _sections[i]),
            ],
          ),
        ],
      ),
    );
  }

  Widget _sectionCard(int index, _SectionDraft section) {
    return Container(
      margin: const EdgeInsets.only(top: 12),
      padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
      decoration: BoxDecoration(
        color: AppColors.bg,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: section.title,
                  textCapitalization: TextCapitalization.sentences,
                  decoration: _fieldDec('Module ${index + 1} title'),
                ),
              ),
              const SizedBox(width: 6),
              IconButton(
                tooltip: 'Remove module',
                onPressed: () => _removeSection(index),
                icon: const Icon(
                  Icons.delete_outline_rounded,
                  color: AppColors.danger,
                ),
              ),
            ],
          ),
          if (section.topics.isNotEmpty) const SizedBox(height: 6),
          for (var j = 0; j < section.topics.length; j++)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Row(
                children: [
                  Expanded(
                    flex: 5,
                    child: TextField(
                      controller: section.topics[j].title,
                      textCapitalization: TextCapitalization.sentences,
                      decoration: _fieldDec('Lecture ${j + 1} title'),
                    ),
                  ),
                  const SizedBox(width: 6),
                  SizedBox(
                    width: 72,
                    child: TextField(
                      controller: section.topics[j].minutes,
                      keyboardType: TextInputType.number,
                      decoration: _fieldDec('Min'),
                    ),
                  ),
                  IconButton(
                    tooltip: 'Remove lecture',
                    onPressed: () => _removeTopic(index, j),
                    icon: const Icon(
                      Icons.close_rounded,
                      size: 20,
                      color: AppColors.muted,
                    ),
                  ),
                ],
              ),
            ),
          const SizedBox(height: 6),
          TextButton.icon(
            onPressed: () => _addTopic(index),
            icon: const Icon(Icons.playlist_add_rounded, size: 18),
            label: const Text('Add lecture'),
          ),
        ],
      ),
    );
  }
}
