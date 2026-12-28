import 'dart:convert';
import 'dart:math' as math;
import 'dart:typed_data';
import 'package:archive/archive.dart';
import 'package:path/path.dart' as p;
import 'package:uuid/uuid.dart';
import '../../domain/common/errors.dart';
import '../../domain/common/schema_pipeline.dart';
import '../../domain/deck/entities.dart';
import '../../domain/quran/mask_schema.dart';
import '../../domain/quran/types.dart';
import '../../domain/scheduling/types.dart';
import '../../domain/storage/provider.dart';

const _uuid = Uuid();

const _ignoredNames = {'.ds_store', 'thumbs.db', 'desktop.ini'};

bool _isSafeArchivePath(String entryPath) {
  if (entryPath.isEmpty ||
      entryPath.startsWith('/') ||
      entryPath.startsWith('\\')) {
    return false;
  }
  final normalized = entryPath.replaceAll('\\', '/');
  return !normalized.split('/').any((part) => part == '..');
}

bool _shouldIgnoreEntry(String entryPath) {
  final normalized = entryPath.replaceAll('\\', '/');
  if (normalized.startsWith('__MACOSX/')) return true;
  if (normalized.endsWith('/')) return true;
  final base = p.posix.basename(normalized).toLowerCase();
  return base.startsWith('._') || _ignoredNames.contains(base);
}

int _asciiSort(String a, String b) {
  return p.posix.basename(a).compareTo(p.posix.basename(b));
}

String _buildSvgPathFromSegments(List<AyahLineSegment> segments) {
  return segments
      .map((s) {
        final pr = s.pixelRect;
        if (pr.length < 4) return '';
        return 'M ${pr[0]} ${pr[1]} L ${pr[2]} ${pr[1]} L ${pr[2]} ${pr[3]} L ${pr[0]} ${pr[3]} Z';
      })
      .where((s) => s.isNotEmpty)
      .join(' ');
}

String _buildNormalizedSvgPathFromSegments(
  List<AyahLineSegment> segments,
  PageDimensions dims,
) {
  final w = dims.width <= 0 ? 1.0 : dims.width;
  final h = dims.height <= 0 ? 1.0 : dims.height;
  return segments
      .map((s) {
        final pr = s.pixelRect;
        if (pr.length < 4) return '';
        final nx1 = (pr[0] / w).toStringAsFixed(4);
        final ny1 = (pr[1] / h).toStringAsFixed(4);
        final nx2 = (pr[2] / w).toStringAsFixed(4);
        final ny2 = (pr[3] / h).toStringAsFixed(4);
        return 'M $nx1 $ny1 L $nx2 $ny1 L $nx2 $ny2 L $nx1 $ny2 Z';
      })
      .where((s) => s.isNotEmpty)
      .join(' ');
}

Map<String, SplitAyahPortionGeometry>? computeThumunSplitPortions({
  required List<AyahLineSegment> segments,
  required ThumunMarker thumun,
  required PageDimensions dims,
  required ContentBounds bounds,
}) {
  if (segments.isEmpty) return null;

  final firstSegments = <AyahLineSegment>[];
  final secondSegments = <AyahLineSegment>[];
  final lineWidth = math.max(1.0, bounds.xMax - bounds.xMin);
  final edgeSnapPx = 0.05 * lineWidth;

  for (final seg in segments) {
    if (seg.line < thumun.line) {
      firstSegments.add(seg);
    } else if (seg.line > thumun.line) {
      secondSegments.add(seg);
    } else if (seg.pixelRect.length >= 4) {
      final pxLeft = seg.pixelRect[0];
      final pyTop = seg.pixelRect[1];
      final pxRight = seg.pixelRect[2];
      final pyBottom = seg.pixelRect[3];
      final rawMarkerLeft = (thumun.cx - thumun.w / 2).roundToDouble();
      final markerLeftEdge = math.max(pxLeft, math.min(pxRight, rawMarkerLeft));
      final remainingLeftPx = markerLeftEdge - pxLeft;

      if (remainingLeftPx <= edgeSnapPx) {
        firstSegments.add(seg);
      } else {
        final splitPct = math.max(
          0.0,
          math.min(100.0, ((markerLeftEdge - bounds.xMin) / lineWidth) * 100.0),
        );
        final splitPctRounded = (splitPct * 1000).round() / 1000.0;
        final splitNorm =
            ((markerLeftEdge / dims.width) * 10000).round() / 10000.0;

        if (pxRight - markerLeftEdge >= 12) {
          firstSegments.add(AyahLineSegment(
            line: seg.line,
            startPct: seg.startPct,
            endPct: splitPctRounded,
            xRightNorm: seg.xRightNorm,
            xLeftNorm: splitNorm,
            yTopNorm: seg.yTopNorm,
            yBottomNorm: seg.yBottomNorm,
            pixelRect: [markerLeftEdge, pyTop, pxRight, pyBottom],
          ));
        }

        secondSegments.add(AyahLineSegment(
          line: seg.line,
          startPct: splitPctRounded,
          endPct: seg.endPct,
          xRightNorm: splitNorm,
          xLeftNorm: seg.xLeftNorm,
          yTopNorm: seg.yTopNorm,
          yBottomNorm: seg.yBottomNorm,
          pixelRect: [pxLeft, pyTop, markerLeftEdge, pyBottom],
        ));
      }
    }
  }

  if (firstSegments.isEmpty || secondSegments.isEmpty) return null;

  return {
    'first_part': SplitAyahPortionGeometry(
      segments: firstSegments,
      svgPath: _buildSvgPathFromSegments(firstSegments),
      normalizedSvgPath:
          _buildNormalizedSvgPathFromSegments(firstSegments, dims),
      lineLengthUnits: computeLineLengthUnits(firstSegments),
    ),
    'second_part': SplitAyahPortionGeometry(
      segments: secondSegments,
      svgPath: _buildSvgPathFromSegments(secondSegments),
      normalizedSvgPath:
          _buildNormalizedSvgPathFromSegments(secondSegments, dims),
      lineLengthUnits: computeLineLengthUnits(secondSegments),
    ),
  };
}

class MaskValidationIssue {
  final String code;
  final int? canonicalPage;
  final int? ayahIndex;
  final String message;

  const MaskValidationIssue({
    required this.code,
    this.canonicalPage,
    this.ayahIndex,
    required this.message,
  });
}

class MushafMaskValidationReport {
  final bool valid;
  final AyahNumberingScheme numberingScheme;
  final int totalPagesChecked;
  final int totalSurahsDetected;
  final int totalCompletedAyahs;
  final int expectedTotalAyahs;
  final List<MaskValidationIssue> issues;

  const MushafMaskValidationReport({
    required this.valid,
    required this.numberingScheme,
    required this.totalPagesChecked,
    required this.totalSurahsDetected,
    required this.totalCompletedAyahs,
    required this.expectedTotalAyahs,
    required this.issues,
  });
}

class CanonicalMushafMaskValidator {
  final List<SurahMetadata> Function(AyahNumberingScheme scheme)
      _surahCatalogProvider;

  CanonicalMushafMaskValidator(this._surahCatalogProvider);

  ({
    MushafMaskValidationReport report,
    List<CanonicalMushafPageMask> enrichedPages,
  }) validateAndEnrich(
    MushafZipManifest manifest,
    List<Map<String, dynamic>> rawPages,
  ) {
    final issues = <MaskValidationIssue>[];
    final catalog = _surahCatalogProvider(manifest.numberingScheme);
    final expectedTotalAyahs = catalog.fold(0, (acc, s) => acc + s.ayahCount);

    if (rawPages.length != manifest.pageCount) {
      issues.add(MaskValidationIssue(
        code: 'PAGE_COUNT_MISMATCH',
        message:
            'Expected ${manifest.pageCount} mask pages, received ${rawPages.length}.',
      ));
    }

    final detectedCounts = List<int>.filled(115, 0);
    int activeSurah = 0;
    ({int surah, int ayah, int page})? pendingContinuation;
    final enrichedPages = <CanonicalMushafPageMask>[];

    for (int i = 0; i < rawPages.length; i++) {
      final canonicalPage = i + 1;
      final rawPage = rawPages[i];

      final dimsMap = rawPage['dimensions'] as Map?;
      final dims = dimsMap != null
          ? PageDimensions.fromJson(Map<String, dynamic>.from(dimsMap))
          : const PageDimensions(width: 0, height: 0);
      if (dims.width <= 0 || dims.height <= 0) {
        issues.add(MaskValidationIssue(
          code: 'INVALID_DIMENSIONS',
          canonicalPage: canonicalPage,
          message: 'Invalid page dimensions on page $canonicalPage.',
        ));
      }

      final boundsMap = rawPage['content_bounds'] as Map?;
      final bounds = boundsMap != null
          ? ContentBounds.fromJson(Map<String, dynamic>.from(boundsMap))
          : ContentBounds(
              xMin: 0, yMin: 0, xMax: dims.width, yMax: dims.height);

      final rawHeaders = ((rawPage['headers'] as List?) ?? const [])
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList()
        ..sort((a, b) => ((a['start_line'] as num?)?.toInt() ?? 0)
            .compareTo((b['start_line'] as num?)?.toInt() ?? 0));

      final rawAyahs = ((rawPage['ayahs'] as List?) ?? const [])
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();

      final enrichedAyahs = <CanonicalAyahMask>[];

      for (int aIdx = 0; aIdx < rawAyahs.length; aIdx++) {
        final a = rawAyahs[aIdx];
        final ayahIndex = (a['ayah_index'] as num?)?.toInt() ?? aIdx;
        final svgPath = (a['svg_path'] as String?) ?? '';
        if (svgPath.trim().isEmpty) {
          issues.add(MaskValidationIssue(
            code: 'EMPTY_SVG_PATH',
            canonicalPage: canonicalPage,
            ayahIndex: ayahIndex,
            message:
                'Empty svg_path on page $canonicalPage, ayah_index $ayahIndex.',
          ));
        }

        final segments = ((a['segments'] as List?) ?? const [])
            .map((s) =>
                AyahLineSegment.fromJson(Map<String, dynamic>.from(s as Map)))
            .toList();

        for (final seg in segments) {
          if (seg.xLeftNorm < -0.001 ||
              seg.xRightNorm > 1.001 ||
              seg.xLeftNorm >= seg.xRightNorm ||
              seg.yTopNorm < -0.001 ||
              seg.yBottomNorm > 1.001 ||
              seg.yTopNorm >= seg.yBottomNorm) {
            issues.add(MaskValidationIssue(
              code: 'BOUNDS_OUT_OF_RANGE',
              canonicalPage: canonicalPage,
              ayahIndex: ayahIndex,
              message:
                  'Out-of-range segment coordinates on page $canonicalPage, ayah_index $ayahIndex.',
            ));
          }
          if (seg.startPct <= seg.endPct) {
            issues.add(MaskValidationIssue(
              code: 'SEGMENT_RTL_INVERTED',
              canonicalPage: canonicalPage,
              ayahIndex: ayahIndex,
              message:
                  'RTL segment start_pct (${seg.startPct}) <= end_pct (${seg.endPct}) on page $canonicalPage.',
            ));
          }
        }

        final isContinuationToNext = a['is_continuation_to_next_page'] == true;
        final markerMap = a['marker'] as Map?;
        if (!isContinuationToNext && markerMap == null) {
          issues.add(MaskValidationIssue(
            code: 'MARKER_MISSING_ON_COMPLETED_AYAH',
            canonicalPage: canonicalPage,
            ayahIndex: ayahIndex,
            message:
                'Completed ayah missing marker on page $canonicalPage, ayah_index $ayahIndex.',
          ));
        }

        if (isContinuationToNext) {
          if (aIdx != rawAyahs.length - 1 || canonicalPage == rawPages.length) {
            issues.add(MaskValidationIssue(
              code: 'DANGLING_PAGE_CONTINUATION',
              canonicalPage: canonicalPage,
              ayahIndex: ayahIndex,
              message:
                  'Continuation flag set on non-terminal ayah on page $canonicalPage.',
            ));
          }
          if (markerMap != null) {
            issues.add(MaskValidationIssue(
              code: 'MARKER_PRESENT_ON_CONTINUATION',
              canonicalPage: canonicalPage,
              ayahIndex: ayahIndex,
              message:
                  'Continuation segment on page $canonicalPage must have marker: null.',
            ));
          }
        }

        int surahNumber;
        int ayahNumber;
        bool isContinuationFromPrev = false;

        if (pendingContinuation != null && aIdx == 0) {
          surahNumber = pendingContinuation.surah;
          ayahNumber = pendingContinuation.ayah;
          isContinuationFromPrev = true;
          if (!isContinuationToNext) {
            detectedCounts[surahNumber] = ayahNumber;
            pendingContinuation = null;
          }
        } else {
          if (pendingContinuation != null && aIdx > 0) {
            pendingContinuation = null;
          }
          final endLine = (a['end_line'] as num?)?.toInt() ?? 1;
          final markerLine = markerMap != null
              ? (markerMap['line'] as num?)?.toInt() ?? endLine
              : endLine;
          final refLineZeroBased = markerLine - 1;
          int passedHeaders = 0;
          for (final h in rawHeaders) {
            final hEnd = (h['end_line'] as num?)?.toInt() ?? 0;
            if (refLineZeroBased >= hEnd) passedHeaders++;
          }

          final explicitSurah = (a['surah_number'] as num?)?.toInt();
          if (rawHeaders.isNotEmpty || activeSurah > 0) {
            surahNumber = activeSurah + passedHeaders;
          } else if (explicitSurah != null) {
            surahNumber = explicitSurah;
          } else {
            surahNumber = 1;
          }

          if (surahNumber < 1 || surahNumber > 114) {
            issues.add(MaskValidationIssue(
              code: 'SURAH_HEADER_COUNT_MISMATCH',
              canonicalPage: canonicalPage,
              ayahIndex: ayahIndex,
              message:
                  'Computed surah number $surahNumber out of 1..114 range on page $canonicalPage.',
            ));
            surahNumber = surahNumber.clamp(1, 114);
          }

          ayahNumber = detectedCounts[surahNumber] + 1;
          final explicitAyah = (a['ayah_number'] as num?)?.toInt();

          if (explicitSurah != null && explicitSurah != surahNumber) {
            issues.add(MaskValidationIssue(
              code: 'EXPLICIT_TAG_CONFLICT',
              canonicalPage: canonicalPage,
              ayahIndex: ayahIndex,
              message:
                  'Explicit surah_number $explicitSurah conflicts with header-derived $surahNumber.',
            ));
          }
          if (explicitAyah != null && explicitAyah != ayahNumber) {
            issues.add(MaskValidationIssue(
              code: 'EXPLICIT_TAG_CONFLICT',
              canonicalPage: canonicalPage,
              ayahIndex: ayahIndex,
              message:
                  'Explicit ayah_number $explicitAyah conflicts with sequential $ayahNumber in Surah $surahNumber.',
            ));
          }

          if (isContinuationToNext) {
            pendingContinuation = (
              surah: surahNumber,
              ayah: ayahNumber,
              page: canonicalPage,
            );
          } else {
            detectedCounts[surahNumber] = ayahNumber;
          }
        }

        final surahMeta = catalog[surahNumber - 1];
        final lineLengthUnits = computeLineLengthUnits(segments);
        final hasThumun = a['has_thumun'] == true;
        final thumunMarkerMap = a['thumun_marker'] as Map?;
        final splitPortions = hasThumun && thumunMarkerMap != null
            ? computeThumunSplitPortions(
                segments: segments,
                thumun: ThumunMarker.fromJson(
                    Map<String, dynamic>.from(thumunMarkerMap)),
                dims: dims,
                bounds: bounds,
              )
            : null;

        enrichedAyahs.add(CanonicalAyahMask(
          ayahIndex: ayahIndex,
          surahNumber: surahNumber,
          ayahNumber: ayahNumber,
          surahNameAr: surahMeta.nameAr,
          surahNameEn: surahMeta.nameEn,
          ayahKey: '$surahNumber:$ayahNumber',
          startLine: (a['start_line'] as num?)?.toInt() ?? 1,
          endLine: (a['end_line'] as num?)?.toInt() ?? 1,
          isContinuationToNextPage: isContinuationToNext,
          isContinuationFromPrevPage: isContinuationFromPrev,
          hasThumun: hasThumun,
          lineLengthUnits: lineLengthUnits,
          svgPath: svgPath,
          normalizedSvgPath: (a['normalized_svg_path'] as String?) ?? '',
          segments: segments,
          thumunSplitPortions: splitPortions,
        ));
      }

      activeSurah += rawHeaders.length;

      enrichedPages.add(CanonicalMushafPageMask(
        canonicalPageNumber: canonicalPage,
        dimensions: dims,
        thumunCount: (rawPage['thumun_count'] as num?)?.toInt() ?? 0,
        ayahs: enrichedAyahs,
      ));
    }

    if (pendingContinuation != null) {
      issues.add(MaskValidationIssue(
        code: 'DANGLING_PAGE_CONTINUATION',
        canonicalPage: pendingContinuation.page,
        message:
            'Unclosed page continuation at end of Mushaf (Surah ${pendingContinuation.surah}:${pendingContinuation.ayah}).',
      ));
    }

    int totalSurahsDetected = 0;
    int totalCompletedAyahs = 0;
    int mismatchCount = 0;

    for (int s = 1; s <= 114; s++) {
      final detected = detectedCounts[s];
      final expected = catalog[s - 1].ayahCount;
      if (detected > 0) totalSurahsDetected++;
      totalCompletedAyahs += detected;
      if (detected != expected) mismatchCount++;
    }

    if (mismatchCount > 0) {
      issues.add(MaskValidationIssue(
        code: 'SURAH_AYAH_COUNT_MISMATCH',
        message:
            '$mismatchCount Surah(s) did not match canonical ${manifest.numberingScheme.wire} verse counts.',
      ));
    }

    return (
      report: MushafMaskValidationReport(
        valid: issues.isEmpty && mismatchCount == 0,
        numberingScheme: manifest.numberingScheme,
        totalPagesChecked: rawPages.length,
        totalSurahsDetected: totalSurahsDetected,
        totalCompletedAyahs: totalCompletedAyahs,
        expectedTotalAyahs: expectedTotalAyahs,
        issues: issues,
      ),
      enrichedPages: enrichedPages,
    );
  }
}

class ZipMushafPackageImporter {
  final CanonicalMushafMaskValidator _maskValidator;
  final MushafRepository _mushafRepo;
  final MushafPackageStore _packageStore;

  ZipMushafPackageImporter({
    required CanonicalMushafMaskValidator maskValidator,
    required MushafRepository mushafRepo,
    required MushafPackageStore packageStore,
  })  : _maskValidator = maskValidator,
        _mushafRepo = mushafRepo,
        _packageStore = packageStore;

  Future<({MushafRecord mushaf, MushafMaskValidationReport validation})>
      importZipBytes(
    Uint8List zipBytes, {
    String? titleOverride,
    String? descriptionOverride,
    Uint8List? coverOverride,
  }) async {
    Archive archive;
    try {
      archive = ZipDecoder().decodeBytes(zipBytes);
    } catch (err) {
      throw ValidationError(
        'INVALID_ZIP_ARCHIVE',
        'تعذّر فكّ ضغط ملف المصحف (.zip): $err',
      );
    }

    final entries = <String, Uint8List>{};
    for (final file in archive.files) {
      if (!_isSafeArchivePath(file.name)) {
        throw ValidationError(
          'ZIP_PATH_TRAVERSAL_ERROR',
          'مسار غير آمن داخل الأرشيف: ${file.name}',
        );
      }
      if (!file.isFile) continue;
      final normalized = file.name.replaceAll('\\', '/');
      if (_shouldIgnoreEntry(normalized)) continue;
      final content = file.content;
      entries[normalized] = content is Uint8List
          ? content
          : Uint8List.fromList(content as List<int>);
    }

    final usableKeys = entries.keys.toList();
    String prefix = '';
    if (!entries.containsKey('metadata.json')) {
      final metaKey = usableKeys.firstWhere(
        (k) => k.endsWith('/metadata.json'),
        orElse: () => '',
      );
      if (metaKey.isNotEmpty) {
        prefix = metaKey.substring(0, metaKey.length - 'metadata.json'.length);
      }
    }

    final metaBytes = entries['${prefix}metadata.json'];
    if (metaBytes == null) {
      throw const ValidationError(
        'MISSING_MANIFEST',
        'ملف metadata.json مفقود في جذر أرشيف المصحف.',
      );
    }

    MushafZipManifest manifest;
    try {
      final decoded = jsonDecode(utf8.decode(metaBytes)) as Map;
      final migrated =
          migrateMushafManifestMap(Map<String, dynamic>.from(decoded));
      manifest = MushafZipManifest.fromJson(migrated);
    } on ValidationError {
      rethrow;
    } catch (_) {
      throw const ValidationError(
        'INVALID_MANIFEST_JSON',
        'ملف metadata.json لا يحتوي على JSON صالح.',
      );
    }

    if (manifest.slug.isEmpty ||
        !RegExp(r'^[a-z0-9][a-z0-9-_]{1,62}$', caseSensitive: false)
            .hasMatch(manifest.slug) ||
        manifest.title.isEmpty ||
        manifest.pageCount < 1) {
      throw const ValidationError(
        'INVALID_MANIFEST_FIELDS',
        'حقول metadata.json الأساسية (slug, title, riwayah, numberingScheme, pageCount) غير مكتملة أو غير صالحة.',
      );
    }

    final existing = await _mushafRepo.findBySlug(manifest.slug);
    if (existing != null) {
      throw ValidationError(
        'DUPLICATE_MUSHAF_SLUG',
        'يوجد مصحف مسجّل مسبقاً بالمعرّف "${manifest.slug}".',
      );
    }

    final pagesPrefix = '${prefix}pages/';
    final masksPrefix = '${prefix}svg_masks/';

    final pageKeys = usableKeys
        .where((k) =>
            k.startsWith(pagesPrefix) &&
            !k.substring(pagesPrefix.length).contains('/'))
        .toList()
      ..sort(_asciiSort);

    final maskKeys = usableKeys
        .where((k) =>
            k.startsWith(masksPrefix) &&
            !k.substring(masksPrefix.length).contains('/') &&
            k.toLowerCase().endsWith('.json'))
        .toList()
      ..sort(_asciiSort);

    if (pageKeys.length != manifest.pageCount ||
        maskKeys.length != manifest.pageCount) {
      throw ValidationError(
        'PAGE_MASK_COUNT_MISMATCH',
        'عدم تطابق عدد الملفات: metadata.pageCount=${manifest.pageCount}, pages/=${pageKeys.length}, svg_masks/=${maskKeys.length}.',
      );
    }

    final remotePointers = <String, RemotePagePointer>{};
    if (manifest.pagesDelivery == 'remote') {
      for (int i = 0; i < pageKeys.length; i++) {
        final key = pageKeys[i];
        if (!key.toLowerCase().endsWith('.json')) {
          throw ValidationError(
            'INVALID_REMOTE_PAGE_POINTER',
            'وضع الاستضافة السحابية (remote) يتطلب ملفات .json داخل pages/، وُجد: $key',
          );
        }
        RemotePagePointer ptr;
        try {
          final decoded = jsonDecode(utf8.decode(entries[key]!)) as Map;
          final migrated = migrateRemotePagePointerMap(
            Map<String, dynamic>.from(decoded),
            key: key,
          );
          ptr = RemotePagePointer.fromJson(migrated);
        } on ValidationError {
          rethrow;
        } catch (_) {
          throw ValidationError(
              'INVALID_REMOTE_PAGE_POINTER', 'ملف JSON غير صالح: $key');
        }
        if (ptr.url.isEmpty ||
            !RegExp(r'^https?://', caseSensitive: false).hasMatch(ptr.url)) {
          throw ValidationError(
            'INVALID_REMOTE_URL',
            'رابط الصفحة غير صالح في الملف $key: ${ptr.url}',
          );
        }
        remotePointers['${i + 1}'] = ptr;
      }
    } else if (manifest.pagesDelivery == 'local') {
      for (final key in pageKeys) {
        final lower = key.toLowerCase();
        if (!lower.endsWith('.png') &&
            !lower.endsWith('.webp') &&
            !lower.endsWith('.jpg') &&
            !lower.endsWith('.svg')) {
          throw ValidationError(
            'INVALID_LOCAL_PAGE_IMAGE',
            'وضع الصفحات المحلية (local) يتطلب صور (.png/.webp/.jpg/.svg)، وُجد: $key',
          );
        }
      }
    } else {
      throw ValidationError(
        'INVALID_DELIVERY_MODE',
        'قيمة pagesDelivery غير مدعومة: ${manifest.pagesDelivery}',
      );
    }

    final rawPages = <Map<String, dynamic>>[];
    for (final key in maskKeys) {
      try {
        final decoded = jsonDecode(utf8.decode(entries[key]!)) as Map;
        rawPages.add(migrateRawPageMaskMap(
          Map<String, dynamic>.from(decoded),
          key: key,
        ));
      } on ValidationError {
        rethrow;
      } catch (_) {
        throw ValidationError('INVALID_MASK_JSON', 'ملف القناع غير صالح: $key');
      }
    }

    final validated = _maskValidator.validateAndEnrich(manifest, rawPages);
    if (!validated.report.valid) {
      throw ValidationError(
        'MUSHAF_MASK_VALIDATION_FAILED',
        'فشل التحقق من مطابقة أقنعة الآيات للعدّ (${manifest.numberingScheme.wire}).',
        validated.report,
      );
    }

    final surahAyahMap = <String, List<MushafAyahSlice>>{};
    final pageSummaries = <MushafPageSummaryEntry>[];

    for (final pMask in validated.enrichedPages) {
      final surahsOnPage = <int>{};
      for (final a in pMask.ayahs) {
        surahsOnPage.add(a.surahNumber);
        final key = '${a.surahNumber}:${a.ayahNumber}';
        (surahAyahMap[key] ??= []).add(
          MushafAyahSlice(
            canonicalPage: pMask.canonicalPageNumber,
            ayahIndexOnPage: a.ayahIndex,
            lineLengthUnits: a.lineLengthUnits,
            hasThumunMarker: a.hasThumun,
          ),
        );
      }

      pageSummaries.add(
        MushafPageSummaryEntry(
          canonicalPage: pMask.canonicalPageNumber,
          surahs: surahsOnPage.toList(),
          firstAyahKey:
              pMask.ayahs.isNotEmpty ? pMask.ayahs.first.ayahKey : null,
          lastAyahKey: pMask.ayahs.isNotEmpty ? pMask.ayahs.last.ayahKey : null,
          ayahsCount: pMask.ayahs.length,
          hasThumun: pMask.thumunCount > 0,
        ),
      );
    }

    final localPageFiles = manifest.pagesDelivery == 'local'
        ? [
            for (int i = 0; i < pageKeys.length; i++)
              (
                canonicalPage: i + 1,
                ext: p.posix.extension(pageKeys[i]).toLowerCase().isNotEmpty
                    ? p.posix.extension(pageKeys[i]).toLowerCase()
                    : '.png',
                bytes: entries[pageKeys[i]]!,
              ),
          ]
        : null;

    final coverEntryKey = usableKeys.firstWhere(
      (k) =>
          k == '${prefix}cover.png' ||
          k == '${prefix}cover.webp' ||
          k == '${prefix}cover.jpg',
      orElse: () => '',
    );
    final coverBytes = coverOverride ??
        (coverEntryKey.isNotEmpty ? entries[coverEntryKey] : null);
    final hasCoverImage = coverBytes != null;

    final finalManifest = MushafZipManifest(
      schemaVersion: manifest.schemaVersion,
      slug: manifest.slug,
      title: (titleOverride?.trim().isNotEmpty ?? false)
          ? titleOverride!.trim()
          : manifest.title,
      titleEn: manifest.titleEn,
      description: (descriptionOverride?.trim().isNotEmpty ?? false)
          ? descriptionOverride!.trim()
          : manifest.description,
      attribution: manifest.attribution,
      riwayah: manifest.riwayah,
      numberingScheme: manifest.numberingScheme,
      pageCount: manifest.pageCount,
      standardLinesPerPage: manifest.standardLinesPerPage,
      defaultDimensions: manifest.defaultDimensions,
      pagesDelivery: manifest.pagesDelivery,
      release: manifest.release,
      spreadParity: manifest.spreadParity,
      isPageAyahAligned: manifest.isPageAyahAligned,
    );

    await _packageStore.writePackage(
      slug: finalManifest.slug,
      manifest: finalManifest,
      enrichedPages: validated.enrichedPages,
      surahAyahMap: surahAyahMap,
      pageSummaries: pageSummaries,
      remotePointers:
          finalManifest.pagesDelivery == 'remote' ? remotePointers : null,
      localPageFiles: localPageFiles,
      coverBytes: coverBytes,
    );

    final localPagesSizeBytes = localPageFiles?.fold<int>(
          0,
          (sum, f) => sum + f.bytes.length,
        ) ??
        0;

    final now = DateTime.now().millisecondsSinceEpoch;
    final record = await _mushafRepo.create(MushafRecord(
      id: _uuid.v4(),
      slug: finalManifest.slug,
      schemaVersion: finalManifest.schemaVersion,
      title: finalManifest.title,
      titleEn: finalManifest.titleEn,
      description: finalManifest.description,
      attribution: finalManifest.attribution,
      riwayah: finalManifest.riwayah,
      numberingScheme: finalManifest.numberingScheme,
      pageCount: finalManifest.pageCount,
      standardLinesPerPage: finalManifest.standardLinesPerPage,
      defaultDimensions: finalManifest.defaultDimensions,
      pagesDelivery: finalManifest.pagesDelivery,
      release: finalManifest.release,
      localPagesStatus:
          finalManifest.pagesDelivery == 'local' ? 'complete' : 'none',
      localPagesCount:
          finalManifest.pagesDelivery == 'local' ? finalManifest.pageCount : 0,
      localPagesSizeBytes: localPagesSizeBytes,
      downloadedAt: finalManifest.pagesDelivery == 'local' ? now : null,
      spreadParity: finalManifest.spreadParity,
      isPageAyahAligned: finalManifest.isPageAyahAligned,
      hasCoverImage: hasCoverImage,
      createdAt: now,
      updatedAt: now,
    ));

    return (mushaf: record, validation: validated.report);
  }
}
