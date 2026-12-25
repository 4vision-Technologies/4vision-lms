import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import '../core/constants/app_colors.dart';
import 'app_loader.dart';

class CourseCover extends StatefulWidget {
  final String url;
  final double height;
  final double? width;
  final BorderRadius? borderRadius;
  final String? title;

  const CourseCover({
    super.key,
    required this.url,
    this.height = 170,
    this.width,
    this.borderRadius,
    this.title,
  });

  @override
  State<CourseCover> createState() => _CourseCoverState();
}

class _CourseCoverState extends State<CourseCover> {
  // Decoding base64 on every build produced a fresh MemoryImage each time,
  // which reset the image stream and made the cover blink. Cache by URL.
  static final Map<String, Uint8List> _bytesCache = <String, Uint8List>{};
  static final Set<String> _failedKeys = <String>{};
  static const int _maxCacheEntries = 24;

  String get _dataKey => '${widget.url.length}:${widget.url.hashCode}';

  Uint8List? _decodeDataUrl() {
    final key = _dataKey;
    final cached = _bytesCache.remove(key);
    if (cached != null) {
      _bytesCache[key] = cached;
      return cached;
    }
    if (_failedKeys.contains(key)) return null;
    try {
      final b64 =
          widget.url.contains(',') ? widget.url.split(',').last : widget.url;
      final bytes = base64Decode(b64);
      if (_bytesCache.length >= _maxCacheEntries) {
        _bytesCache.remove(_bytesCache.keys.first);
      }
      _bytesCache[key] = bytes;
      return bytes;
    } catch (_) {
      if (_failedKeys.length >= _maxCacheEntries) _failedKeys.clear();
      _failedKeys.add(key);
      return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    final radius = widget.borderRadius ?? BorderRadius.circular(20);
    final w = widget.width ?? double.infinity;
    final url = widget.url.trim();
    Widget image;
    if (url.startsWith('data:image')) {
      final bytes = _decodeDataUrl();
      image = bytes == null
          ? _docFallback()
          : Image.memory(
              bytes,
              key: ValueKey<String>('data:$_dataKey'),
              height: widget.height,
              width: w,
              fit: BoxFit.cover,
              gaplessPlayback: true,
              filterQuality: FilterQuality.medium,
              errorBuilder: (_, __, ___) => _docFallback(),
            );
    } else if (url.isNotEmpty) {
      image = SizedBox(
        height: widget.height,
        width: w,
        child: Stack(
          fit: StackFit.expand,
          children: [
            _docFallback(),
            Image.network(
              url,
              key: ValueKey<String>('net:$url'),
              height: widget.height,
              width: w,
              fit: BoxFit.cover,
              gaplessPlayback: true,
              filterQuality: FilterQuality.medium,
              // Placeholder stays underneath until the first frame paints;
              // no spinner swap on rebuilds so the cover never blinks.
              frameBuilder: (context, child, frame, wasSynchronouslyLoaded) {
                if (wasSynchronouslyLoaded || frame != null) return child;
                return const SizedBox.shrink();
              },
              errorBuilder: (_, __, ___) => _docFallback(),
            ),
          ],
        ),
      );
    } else {
      image = _docFallback();
    }

    return ClipRRect(borderRadius: radius, child: image);
  }

  /// PDF / document style cover when no course image is set.
  Widget _docFallback({bool loading = false}) {
    final w = widget.width ?? double.infinity;
    final height = widget.height;
    final title = widget.title;
    if (loading) {
      return Container(
        height: height,
        width: w,
        color: const Color(0xFFEEF2FF),
        child: const Center(child: AppLoader(size: 28)),
      );
    }

    return Container(
      height: height,
      width: w,
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFFF1F5F9), Color(0xFFE2E8F0), Color(0xFFDBEAFE)],
        ),
      ),
      child: Stack(
        alignment: Alignment.center,
        children: [
          Positioned(
            left: 18,
            right: 18,
            top: height > 80 ? 14 : 8,
            child: Container(
              height: 4,
              decoration: BoxDecoration(
                color: const Color(0xFFE11D48).withValues(alpha: 0.85),
                borderRadius: BorderRadius.circular(99),
              ),
            ),
          ),
          Container(
            margin: const EdgeInsets.symmetric(horizontal: 20),
            padding: EdgeInsets.symmetric(
              horizontal: height > 80 ? 16 : 10,
              vertical: height > 80 ? 12 : 8,
            ),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: const Color(0xFFE2E8F0)),
              boxShadow: const [
                BoxShadow(
                  color: Color(0x14000000),
                  blurRadius: 8,
                  offset: Offset(0, 2),
                ),
              ],
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  Icons.picture_as_pdf_rounded,
                  color: const Color(0xFFE11D48),
                  size: height > 80 ? 32 : 22,
                ),
                SizedBox(height: height > 80 ? 6 : 2),
                Text(
                  'PDF DOCUMENT',
                  style: TextStyle(
                    fontSize: height > 80 ? 10 : 8,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.6,
                    color: AppColors.muted,
                  ),
                ),
                if (title != null &&
                    title.trim().isNotEmpty &&
                    height > 70) ...[
                  const SizedBox(height: 4),
                  Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: height > 80 ? 11 : 9,
                      fontWeight: FontWeight.w600,
                      color: const Color(0xFF0F172A),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}
