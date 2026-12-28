import 'dart:async';
import 'dart:io';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:path_drawing/path_drawing.dart';
import '../../app/theme.dart';
import '../../domain/content/providers.dart';
import '../../domain/quran/mask_schema.dart';
import '../../domain/quran/types.dart';
import '../shared/shatibi_shimmer.dart';

enum ExamAyahMaskStatus { concealed, concealedNext, revealed }

class ExamAyahRule {
  final AyahPortion portion;
  final ExamAyahMaskStatus status;

  const ExamAyahRule({
    required this.portion,
    required this.status,
  });
}

class MushafPageCanvas extends StatefulWidget {
  final ResolvedPageVisual visual;
  final bool isExamination;
  final bool gooeyMasks;
  final String fitMode; // 'fill_screen' | 'floating'
  final Map<String, ExamAyahRule>? examinationMaskMap;
  final Set<String> bookmarkedAyahKeys;
  final String? selectedAyahKey;
  final String? activeRecitingAyahKey;
  final void Function(CanonicalAyahMask ayah, AyahPortion portion)? onAyahTap;
  final void Function(CanonicalAyahMask ayah, AyahPortion portion)? onAyahHold;
  final Duration holdDuration;

  const MushafPageCanvas({
    super.key,
    required this.visual,
    this.isExamination = false,
    this.gooeyMasks = true,
    this.fitMode = 'fill_screen',
    this.examinationMaskMap,
    this.bookmarkedAyahKeys = const {},
    this.selectedAyahKey,
    this.activeRecitingAyahKey,
    this.onAyahTap,
    this.onAyahHold,
    this.holdDuration = const Duration(milliseconds: 700),
  });

  @override
  State<MushafPageCanvas> createState() => _MushafPageCanvasState();
}

class _MushafPageCanvasState extends State<MushafPageCanvas>
    with TickerProviderStateMixin {
  final Map<String, Path> _pathCache = {};
  bool _imageReady = false;

  Timer? _holdTimer;
  Offset? _holdDownPos;
  Offset? _holdProgressPos;
  late final AnimationController _holdAnimController = AnimationController(
    vsync: this,
    duration: widget.holdDuration,
  );

  // Smooth fadeout for newly revealed Ayahs (400ms ease-out)
  late final AnimationController _revealFadeController = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 400),
  )..addStatusListener((status) {
      if (status == AnimationStatus.completed && mounted) {
        setState(() => _fadingRevealKeys.clear());
      }
    });
  final Map<String, ExamAyahMaskStatus> _prevExamStatuses = {};
  final Set<String> _fadingRevealKeys = {};

  @override
  void initState() {
    super.initState();
    _markReadyIfSyncAsset();
    _syncPreviousStatuses();
  }

  void _syncPreviousStatuses() {
    _prevExamStatuses.clear();
    final map = widget.examinationMaskMap;
    if (map != null) {
      for (final e in map.entries) {
        _prevExamStatuses[e.key] = e.value.status;
      }
    }
  }

  @override
  void didUpdateWidget(covariant MushafPageCanvas oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.visual.mushafId != widget.visual.mushafId ||
        oldWidget.visual.canonicalPage != widget.visual.canonicalPage ||
        oldWidget.visual.remoteUrl != widget.visual.remoteUrl) {
      _pathCache.clear();
      _imageReady = false;
      _fadingRevealKeys.clear();
      _revealFadeController.reset();
      _markReadyIfSyncAsset();
      _syncPreviousStatuses();
      return;
    }

    if (widget.isExamination && widget.examinationMaskMap != null) {
      final newlyRevealed = <String>[];
      for (final entry in widget.examinationMaskMap!.entries) {
        final prev = _prevExamStatuses[entry.key];
        final curr = entry.value.status;
        if ((prev == ExamAyahMaskStatus.concealed ||
                prev == ExamAyahMaskStatus.concealedNext) &&
            curr == ExamAyahMaskStatus.revealed) {
          newlyRevealed.add(entry.key);
        }
      }
      _syncPreviousStatuses();
      if (newlyRevealed.isNotEmpty) {
        _fadingRevealKeys
          ..clear()
          ..addAll(newlyRevealed);
        _revealFadeController.forward(from: 0.0);
      }
    }
  }

  void _markReadyIfSyncAsset() {
    if (widget.visual.cachedBytes != null ||
        widget.visual.localFilePath != null) {
      _imageReady = true;
    }
  }

  @override
  void dispose() {
    _holdTimer?.cancel();
    _holdAnimController.dispose();
    _revealFadeController.dispose();
    super.dispose();
  }

  /// Builds one seamless polygon slab across line rectangles so multi-line Ayahs
  /// do NOT show interior horizontal divider seams between consecutive lines.
  Path? _buildSlabPath(
    String cacheKey,
    List<AyahLineSegment> segments,
    String fallbackSvgD,
  ) {
    final cached = _pathCache[cacheKey];
    if (cached != null) return cached;

    Path? combined;
    final validRects = <Rect>[];
    for (final s in segments) {
      if (s.pixelRect.length >= 4) {
        final l = s.pixelRect[0];
        final t = s.pixelRect[1];
        final r = s.pixelRect[2];
        final b = s.pixelRect[3];
        if (r > l && b > t) {
          validRects.add(Rect.fromLTRB(l, t, r, b));
        }
      }
    }

    if (validRects.isNotEmpty) {
      validRects.sort((a, b) => a.top.compareTo(b.top));
      for (int i = 0; i < validRects.length; i++) {
        final curr = validRects[i];
        final topPad = i == 0 ? 0.0 : 2.0;
        final botPad = i == validRects.length - 1 ? 0.0 : 2.0;
        final rRect = RRect.fromRectAndRadius(
          Rect.fromLTRB(
            curr.left,
            curr.top - topPad,
            curr.right,
            curr.bottom + botPad,
          ),
          const Radius.circular(6),
        );
        final rectPath = Path()..addRRect(rRect);
        combined = combined == null
            ? rectPath
            : Path.combine(PathOperation.union, combined, rectPath);
      }
    } else if (fallbackSvgD.trim().isNotEmpty) {
      try {
        combined = parseSvgPathData(fallbackSvgD);
      } catch (_) {
        combined = null;
      }
    }

    if (combined != null) {
      _pathCache[cacheKey] = combined;
    }
    return combined;
  }

  List<_RenderedAyahShape> _buildShapes() {
    final mask = widget.visual.mask;
    final shapes = <_RenderedAyahShape>[];

    for (final ayah in mask.ayahs) {
      final rule = (widget.isExamination && widget.examinationMaskMap != null)
          ? widget.examinationMaskMap![ayah.ayahKey]
          : null;

      if (rule != null &&
          rule.portion != AyahPortion.full &&
          ayah.thumunSplitPortions != null) {
        final targetKey = rule.portion.wire;
        final otherPortion = rule.portion == AyahPortion.firstPart
            ? AyahPortion.secondPart
            : AyahPortion.firstPart;
        final targetGeom = ayah.thumunSplitPortions![targetKey];
        final otherGeom = ayah.thumunSplitPortions![otherPortion.wire];

        if (otherGeom != null) {
          final pOther = _buildSlabPath(
            '${ayah.ayahKey}:${otherPortion.wire}',
            otherGeom.segments,
            otherGeom.svgPath,
          );
          if (pOther != null) {
            shapes.add(_RenderedAyahShape(
              ayah: ayah,
              portion: otherPortion,
              path: pOther,
              examStatus: null,
            ));
          }
        }
        if (targetGeom != null) {
          final pTarget = _buildSlabPath(
            '${ayah.ayahKey}:$targetKey',
            targetGeom.segments,
            targetGeom.svgPath,
          );
          if (pTarget != null) {
            shapes.add(_RenderedAyahShape(
              ayah: ayah,
              portion: rule.portion,
              path: pTarget,
              examStatus: rule.status,
            ));
          }
        }
        continue;
      }

      final fullPath = _buildSlabPath(
        '${ayah.ayahKey}:full',
        ayah.segments,
        ayah.svgPath,
      );
      if (fullPath != null) {
        shapes.add(_RenderedAyahShape(
          ayah: ayah,
          portion: AyahPortion.full,
          path: fullPath,
          examStatus: rule?.status,
        ));
      }
    }
    return shapes;
  }

  _RenderedAyahShape? _hitTest(
    List<_RenderedAyahShape> shapes,
    Offset localPos,
    double scaleX,
    double scaleY,
  ) {
    final pt = Offset(localPos.dx / scaleX, localPos.dy / scaleY);
    for (int i = shapes.length - 1; i >= 0; i--) {
      if (shapes[i].path.contains(pt)) return shapes[i];
    }
    return null;
  }

  void _cancelHold() {
    _holdTimer?.cancel();
    _holdTimer = null;
    _holdDownPos = null;
    if (_holdAnimController.isAnimating || _holdAnimController.value > 0) {
      _holdAnimController.reset();
    }
    if (_holdProgressPos != null && mounted) {
      setState(() => _holdProgressPos = null);
    }
  }

  Widget _buildBasePageVisual() {
    final v = widget.visual;
    final isSvg = v.contentType == 'image/svg+xml';
    final fit = widget.fitMode == 'fill_screen' ? BoxFit.fill : BoxFit.contain;

    if (v.cachedBytes != null) {
      return isSvg
          ? SvgPicture.memory(v.cachedBytes!, fit: fit)
          : Image.memory(v.cachedBytes!, fit: fit);
    }

    if (v.localFilePath != null) {
      final f = File(v.localFilePath!);
      return isSvg ? SvgPicture.file(f, fit: fit) : Image.file(f, fit: fit);
    }

    if (v.remoteUrl != null && v.remoteUrl!.isNotEmpty) {
      if (isSvg) {
        return SvgPicture.network(
          v.remoteUrl!,
          fit: fit,
          placeholderBuilder: (_) => const MushafPageShimmer(),
        );
      }
      return Image.network(
        v.remoteUrl!,
        fit: fit,
        frameBuilder: (_, child, frame, wasSyncLoaded) {
          if (wasSyncLoaded || frame != null) {
            if (!_imageReady) {
              WidgetsBinding.instance.addPostFrameCallback((_) {
                if (mounted && !_imageReady) {
                  setState(() => _imageReady = true);
                }
              });
            }
            return AnimatedOpacity(
              opacity: 1,
              duration: const Duration(milliseconds: 220),
              child: child,
            );
          }
          return const SizedBox.shrink();
        },
        errorBuilder: (ctx, __, ___) {
          final errColors = ctx.shatibiColors;
          return Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(LucideIcons.cloudOff, size: 34, color: errColors.muted),
                const SizedBox(height: 8),
                Text(
                  'تعذّر تحميل صورة الصفحة.\nتحقّق من الاتصال بالإنترنت.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: errColors.muted, fontSize: 13),
                ),
              ],
            ),
          );
        },
      );
    }

    return const SizedBox.shrink();
  }

  static const List<double> _darkMushafPageMatrix = <double>[
    -0.80,
    0,
    0,
    0,
    218,
    0,
    -0.81,
    0,
    0,
    223,
    0,
    0,
    -0.82,
    0,
    221,
    0,
    0,
    0,
    1,
    0,
  ];

  Widget _buildLeafSurface(
    ShatibiThemePalette colors,
    PageDimensions dims,
    List<_RenderedAyahShape> shapes,
  ) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final isFillScreen = widget.fitMode == 'fill_screen';
    final core = Container(
      decoration: BoxDecoration(
        color: colors.mushafPaper,
        borderRadius:
            isFillScreen ? BorderRadius.zero : BorderRadius.circular(10),
        border: isFillScreen ? null : Border.all(color: colors.border),
        boxShadow: isFillScreen
            ? null
            : [
                BoxShadow(
                  color: isDark
                      ? const Color(0x66000000)
                      : const Color(0x16123325),
                  blurRadius: 16,
                  offset: const Offset(0, 6),
                ),
              ],
      ),
      clipBehavior: Clip.antiAlias,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final scaleX = constraints.maxWidth / dims.width;
          final scaleY = constraints.maxHeight / dims.height;

          return Listener(
            behavior: HitTestBehavior.opaque,
            onPointerDown: widget.onAyahHold == null
                ? null
                : (event) {
                    _cancelHold();
                    final hit =
                        _hitTest(shapes, event.localPosition, scaleX, scaleY);
                    if (hit == null) return;
                    _holdDownPos = event.localPosition;
                    setState(() => _holdProgressPos = event.localPosition);
                    _holdAnimController.forward(from: 0.0);
                    _holdTimer = Timer(widget.holdDuration, () {
                      if (!mounted) return;
                      HapticFeedback.mediumImpact();
                      _cancelHold();
                      widget.onAyahHold!(hit.ayah, hit.portion);
                    });
                  },
            onPointerMove: (event) {
              if (_holdDownPos != null &&
                  (event.localPosition - _holdDownPos!).distance > 14.0) {
                _cancelHold();
              }
            },
            onPointerUp: (_) => _cancelHold(),
            onPointerCancel: (_) => _cancelHold(),
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTapUp: widget.onAyahTap == null
                  ? null
                  : (details) {
                      final hit = _hitTest(
                          shapes, details.localPosition, scaleX, scaleY);
                      if (hit != null) {
                        widget.onAyahTap!(hit.ayah, hit.portion);
                      }
                    },
              child: Stack(
                fit: StackFit.expand,
                children: [
                  if (!_imageReady &&
                      widget.visual.cachedBytes == null &&
                      widget.visual.localFilePath == null &&
                      widget.visual.contentType != 'image/svg+xml')
                    const MushafPageShimmer(),
                  if (isDark)
                    ColorFiltered(
                      colorFilter:
                          const ColorFilter.matrix(_darkMushafPageMatrix),
                      child: _buildBasePageVisual(),
                    )
                  else
                    _buildBasePageVisual(),
                  AnimatedBuilder(
                    animation: _revealFadeController,
                    builder: (_, __) {
                      final fadeAlpha = _fadingRevealKeys.isEmpty
                          ? 0.0
                          : (1.0 -
                              Curves.easeOut
                                  .transform(_revealFadeController.value));
                      return CustomPaint(
                        painter: _AyahMaskPainter(
                          colors: colors,
                          dims: dims,
                          shapes: shapes,
                          isExamination: widget.isExamination,
                          gooeyMasks: widget.gooeyMasks,
                          bookmarkedAyahKeys: widget.bookmarkedAyahKeys,
                          selectedAyahKey: widget.selectedAyahKey,
                          activeRecitingAyahKey: widget.activeRecitingAyahKey,
                          fadingRevealKeys: _fadingRevealKeys,
                          fadingRevealOpacity: fadeAlpha,
                        ),
                      );
                    },
                  ),
                  if (_holdProgressPos != null)
                    AnimatedBuilder(
                      animation: _holdAnimController,
                      builder: (_, __) => CustomPaint(
                        painter: _HoldRingPainter(
                          color: colors.primary,
                          center: _holdProgressPos!,
                          progress: _holdAnimController.value,
                        ),
                      ),
                    ),
                ],
              ),
            ),
          );
        },
      ),
    );

    if (isFillScreen) {
      return SizedBox.expand(child: core);
    }

    return AspectRatio(
      aspectRatio: dims.width / dims.height,
      child: core,
    );
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    final dims = widget.visual.mask.dimensions;
    final shapes = _buildShapes();

    if (widget.fitMode == 'floating') {
      return Center(
        child: _buildLeafSurface(colors, dims, shapes),
      );
    }
    return _buildLeafSurface(colors, dims, shapes);
  }
}

class _RenderedAyahShape {
  final CanonicalAyahMask ayah;
  final AyahPortion portion;
  final Path path;
  final ExamAyahMaskStatus? examStatus;

  const _RenderedAyahShape({
    required this.ayah,
    required this.portion,
    required this.path,
    required this.examStatus,
  });
}

class _HoldRingPainter extends CustomPainter {
  final Color color;
  final Offset center;
  final double progress;

  const _HoldRingPainter({
    required this.color,
    required this.center,
    required this.progress,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final bgPaint = Paint()
      ..color = color.withOpacity(0.16)
      ..style = PaintingStyle.fill;
    canvas.drawCircle(center, 22, bgPaint);

    final ringPaint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3.2
      ..strokeCap = StrokeCap.round;
    canvas.drawArc(
      Rect.fromCircle(center: center, radius: 22),
      -1.5707963,
      progress * 6.2831853,
      false,
      ringPaint,
    );
  }

  @override
  bool shouldRepaint(covariant _HoldRingPainter old) =>
      old.color != color || old.center != center || old.progress != progress;
}

class _AyahMaskPainter extends CustomPainter {
  final ShatibiThemePalette colors;
  final PageDimensions dims;
  final List<_RenderedAyahShape> shapes;
  final bool isExamination;
  final bool gooeyMasks;
  final Set<String> bookmarkedAyahKeys;
  final String? selectedAyahKey;
  final String? activeRecitingAyahKey;
  final Set<String> fadingRevealKeys;
  final double fadingRevealOpacity;

  const _AyahMaskPainter({
    required this.colors,
    required this.dims,
    required this.shapes,
    required this.isExamination,
    required this.gooeyMasks,
    required this.bookmarkedAyahKeys,
    this.selectedAyahKey,
    this.activeRecitingAyahKey,
    this.fadingRevealKeys = const {},
    this.fadingRevealOpacity = 0.0,
  });

  static const List<double> _gooeyMatrix = <double>[
    1,
    0,
    0,
    0,
    0,
    0,
    1,
    0,
    0,
    0,
    0,
    0,
    1,
    0,
    0,
    0,
    0,
    0,
    24,
    -2400,
  ];

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / dims.width, size.height / dims.height);

    final concealedColor = colors.maskConcealedFill;
    final concealedNextColor = colors.maskActiveNextFill;

    // Layer 1: Revealed / Interactive / Selected / Bookmarked / Reciting highlights
    for (final shape in shapes) {
      final key = shape.ayah.ayahKey;
      final isFadingOut =
          fadingRevealOpacity > 0.01 && fadingRevealKeys.contains(key);
      final isConcealed = shape.examStatus == ExamAyahMaskStatus.concealed ||
          shape.examStatus == ExamAyahMaskStatus.concealedNext;

      if (isExamination && gooeyMasks && isConcealed) {
        continue;
      }

      final isSelected = selectedAyahKey == key && !isConcealed;
      final isReciting = activeRecitingAyahKey == key && !isConcealed;
      final isBookmarked = !isExamination && bookmarkedAyahKeys.contains(key);

      Color? fillColor;
      Color? strokeColor;
      double strokeWidth = 2.0;

      if (shape.examStatus == ExamAyahMaskStatus.concealed) {
        fillColor = concealedColor;
      } else if (shape.examStatus == ExamAyahMaskStatus.concealedNext) {
        fillColor = concealedNextColor;
      } else if (shape.examStatus == ExamAyahMaskStatus.revealed) {
        fillColor = colors.secondary.withOpacity(0.14);
        strokeColor = colors.primary.withOpacity(0.55);
        strokeWidth = 1.8;
      }

      if (isReciting) {
        fillColor = colors.accent.withOpacity(0.24);
        strokeColor = colors.accent;
        strokeWidth = 3.2;
      } else if (isSelected) {
        fillColor = colors.primary.withOpacity(0.20);
        strokeColor = colors.primary;
        strokeWidth = 3.2;
      } else if (isBookmarked) {
        fillColor = colors.accent.withOpacity(0.16);
        strokeColor = colors.accent;
        strokeWidth = 2.5;
      }

      if (fillColor != null) {
        canvas.drawPath(
          shape.path,
          Paint()
            ..color = fillColor
            ..style = PaintingStyle.fill,
        );
      }
      if (strokeColor != null) {
        canvas.drawPath(
          shape.path,
          Paint()
            ..color = strokeColor
            ..style = PaintingStyle.stroke
            ..strokeWidth = strokeWidth
            ..strokeJoin = StrokeJoin.round,
        );
      }

      if (isFadingOut) {
        canvas.drawPath(
          shape.path,
          Paint()
            ..color = concealedNextColor.withOpacity(fadingRevealOpacity)
            ..style = PaintingStyle.fill,
        );
      }
    }

    // Layer 2: Liquid Gooey Metaball Mask Layer (pure emerald gradient, zero yellow stroke)
    if (isExamination && gooeyMasks) {
      final concealed = shapes
          .where((s) =>
              s.examStatus == ExamAyahMaskStatus.concealed ||
              s.examStatus == ExamAyahMaskStatus.concealedNext ||
              (fadingRevealOpacity > 0.01 &&
                  fadingRevealKeys.contains(s.ayah.ayahKey)))
          .toList();

      if (concealed.isNotEmpty) {
        final fullBounds = Rect.fromLTWH(0, 0, dims.width, dims.height);
        canvas.saveLayer(
          fullBounds,
          Paint()..colorFilter = const ui.ColorFilter.matrix(_gooeyMatrix),
        );
        canvas.saveLayer(
          fullBounds,
          Paint()
            ..imageFilter = ui.ImageFilter.blur(
              sigmaX: 11.0,
              sigmaY: 11.0,
              tileMode: TileMode.decal,
            ),
        );
        for (final shape in concealed) {
          final isNext = shape.examStatus == ExamAyahMaskStatus.concealedNext;
          final isFading = fadingRevealOpacity > 0.01 &&
              fadingRevealKeys.contains(shape.ayah.ayahKey);
          final baseColor = isNext ? concealedNextColor : concealedColor;
          final blobColor = isFading
              ? concealedNextColor.withOpacity(fadingRevealOpacity)
              : baseColor;
          canvas.drawPath(
            shape.path,
            Paint()
              ..color = blobColor
              ..style = PaintingStyle.fill,
          );
          canvas.drawPath(
            shape.path,
            Paint()
              ..color = blobColor
              ..style = PaintingStyle.stroke
              ..strokeWidth = 10.0
              ..strokeJoin = StrokeJoin.round,
          );
        }
        canvas.restore();
        canvas.restore();
      }
    }

    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _AyahMaskPainter oldDelegate) {
    return oldDelegate.colors != colors ||
        oldDelegate.shapes != shapes ||
        oldDelegate.selectedAyahKey != selectedAyahKey ||
        oldDelegate.activeRecitingAyahKey != activeRecitingAyahKey ||
        oldDelegate.bookmarkedAyahKeys != bookmarkedAyahKeys ||
        oldDelegate.isExamination != isExamination ||
        oldDelegate.gooeyMasks != gooeyMasks ||
        oldDelegate.fadingRevealOpacity != fadingRevealOpacity ||
        oldDelegate.fadingRevealKeys.length != fadingRevealKeys.length;
  }
}
