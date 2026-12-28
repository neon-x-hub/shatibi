import 'types.dart';

class PageDimensions {
  final double width;
  final double height;

  const PageDimensions({required this.width, required this.height});

  Map<String, dynamic> toJson() => {'width': width, 'height': height};

  factory PageDimensions.fromJson(Map<String, dynamic> json) => PageDimensions(
        width: (json['width'] as num).toDouble(),
        height: (json['height'] as num).toDouble(),
      );
}

class ContentBounds {
  final double xMin;
  final double yMin;
  final double xMax;
  final double yMax;

  const ContentBounds({
    required this.xMin,
    required this.yMin,
    required this.xMax,
    required this.yMax,
  });

  factory ContentBounds.fromJson(Map<String, dynamic> json) => ContentBounds(
        xMin: (json['x_min'] as num?)?.toDouble() ?? 0,
        yMin: (json['y_min'] as num?)?.toDouble() ?? 0,
        xMax: (json['x_max'] as num?)?.toDouble() ?? 1,
        yMax: (json['y_max'] as num?)?.toDouble() ?? 1,
      );
}

class AyahLineSegment {
  final int line;
  final double startPct;
  final double endPct;
  final double xRightNorm;
  final double xLeftNorm;
  final double yTopNorm;
  final double yBottomNorm;
  final List<double> pixelRect;

  const AyahLineSegment({
    required this.line,
    required this.startPct,
    required this.endPct,
    required this.xRightNorm,
    required this.xLeftNorm,
    required this.yTopNorm,
    required this.yBottomNorm,
    required this.pixelRect,
  });

  Map<String, dynamic> toJson() => {
        'line': line,
        'start_pct': startPct,
        'end_pct': endPct,
        'x_right_norm': xRightNorm,
        'x_left_norm': xLeftNorm,
        'y_top_norm': yTopNorm,
        'y_bottom_norm': yBottomNorm,
        'pixel_rect': pixelRect,
      };

  factory AyahLineSegment.fromJson(Map<String, dynamic> json) =>
      AyahLineSegment(
        line: (json['line'] as num).toInt(),
        startPct: (json['start_pct'] as num).toDouble(),
        endPct: (json['end_pct'] as num).toDouble(),
        xRightNorm: (json['x_right_norm'] as num).toDouble(),
        xLeftNorm: (json['x_left_norm'] as num).toDouble(),
        yTopNorm: (json['y_top_norm'] as num).toDouble(),
        yBottomNorm: (json['y_bottom_norm'] as num).toDouble(),
        pixelRect: ((json['pixel_rect'] as List?) ?? const [])
            .map((e) => (e as num).toDouble())
            .toList(),
      );
}

class ThumunMarker {
  final double cx;
  final double cy;
  final double w;
  final double h;
  final int line;

  const ThumunMarker({
    required this.cx,
    required this.cy,
    required this.w,
    required this.h,
    required this.line,
  });

  factory ThumunMarker.fromJson(Map<String, dynamic> json) => ThumunMarker(
        cx: (json['cx'] as num).toDouble(),
        cy: (json['cy'] as num).toDouble(),
        w: (json['w'] as num).toDouble(),
        h: (json['h'] as num).toDouble(),
        line: (json['line'] as num).toInt(),
      );
}

class SplitAyahPortionGeometry {
  final String svgPath;
  final String normalizedSvgPath;
  final List<AyahLineSegment> segments;
  final double lineLengthUnits;

  const SplitAyahPortionGeometry({
    required this.svgPath,
    required this.normalizedSvgPath,
    required this.segments,
    required this.lineLengthUnits,
  });

  Map<String, dynamic> toJson() => {
        'svg_path': svgPath,
        'normalized_svg_path': normalizedSvgPath,
        'segments': segments.map((s) => s.toJson()).toList(),
        'line_length_units': lineLengthUnits,
      };

  factory SplitAyahPortionGeometry.fromJson(Map<String, dynamic> json) =>
      SplitAyahPortionGeometry(
        svgPath: (json['svg_path'] as String?) ?? '',
        normalizedSvgPath: (json['normalized_svg_path'] as String?) ?? '',
        segments: ((json['segments'] as List?) ?? const [])
            .map((s) =>
                AyahLineSegment.fromJson(Map<String, dynamic>.from(s as Map)))
            .toList(),
        lineLengthUnits: (json['line_length_units'] as num?)?.toDouble() ?? 1.0,
      );
}

class CanonicalAyahMask {
  final int ayahIndex;
  final int surahNumber;
  final int ayahNumber;
  final String surahNameAr;
  final String surahNameEn;
  final String ayahKey;
  final int startLine;
  final int endLine;
  final bool isContinuationToNextPage;
  final bool isContinuationFromPrevPage;
  final bool hasThumun;
  final double lineLengthUnits;
  final String svgPath;
  final String normalizedSvgPath;
  final List<AyahLineSegment> segments;
  final Map<String, SplitAyahPortionGeometry>? thumunSplitPortions;

  const CanonicalAyahMask({
    required this.ayahIndex,
    required this.surahNumber,
    required this.ayahNumber,
    required this.surahNameAr,
    required this.surahNameEn,
    required this.ayahKey,
    required this.startLine,
    required this.endLine,
    required this.isContinuationToNextPage,
    required this.isContinuationFromPrevPage,
    required this.hasThumun,
    required this.lineLengthUnits,
    required this.svgPath,
    required this.normalizedSvgPath,
    required this.segments,
    this.thumunSplitPortions,
  });

  factory CanonicalAyahMask.fromJson(Map<String, dynamic> json) {
    final splitRaw = json['thumun_split_portions'] as Map?;
    Map<String, SplitAyahPortionGeometry>? splits;
    if (splitRaw != null) {
      splits = {};
      for (final entry in splitRaw.entries) {
        splits[entry.key.toString()] = SplitAyahPortionGeometry.fromJson(
          Map<String, dynamic>.from(entry.value as Map),
        );
      }
    }
    final sNum = (json['surah_number'] as num?)?.toInt() ?? 1;
    final aNum = (json['ayah_number'] as num?)?.toInt() ?? 1;
    return CanonicalAyahMask(
      ayahIndex: (json['ayah_index'] as num?)?.toInt() ?? 0,
      surahNumber: sNum,
      ayahNumber: aNum,
      surahNameAr: (json['surah_name_ar'] as String?) ?? '',
      surahNameEn: (json['surah_name_en'] as String?) ?? '',
      ayahKey: (json['ayah_key'] as String?) ?? '$sNum:$aNum',
      startLine: (json['start_line'] as num?)?.toInt() ?? 1,
      endLine: (json['end_line'] as num?)?.toInt() ?? 1,
      isContinuationToNextPage: json['is_continuation_to_next_page'] == true,
      isContinuationFromPrevPage:
          json['is_continuation_from_prev_page'] == true,
      hasThumun: json['has_thumun'] == true,
      lineLengthUnits: (json['line_length_units'] as num?)?.toDouble() ?? 1.0,
      svgPath: (json['svg_path'] as String?) ?? '',
      normalizedSvgPath: (json['normalized_svg_path'] as String?) ?? '',
      segments: ((json['segments'] as List?) ?? const [])
          .map((s) =>
              AyahLineSegment.fromJson(Map<String, dynamic>.from(s as Map)))
          .toList(),
      thumunSplitPortions: splits,
    );
  }

  Map<String, dynamic> toJson() => {
        'ayah_index': ayahIndex,
        'surah_number': surahNumber,
        'ayah_number': ayahNumber,
        'surah_name_ar': surahNameAr,
        'surah_name_en': surahNameEn,
        'ayah_key': ayahKey,
        'start_line': startLine,
        'end_line': endLine,
        'is_continuation_to_next_page': isContinuationToNextPage,
        'is_continuation_from_prev_page': isContinuationFromPrevPage,
        'has_thumun': hasThumun,
        'line_length_units': lineLengthUnits,
        'svg_path': svgPath,
        'normalized_svg_path': normalizedSvgPath,
        'segments': segments.map((s) => s.toJson()).toList(),
        if (thumunSplitPortions != null)
          'thumun_split_portions':
              thumunSplitPortions!.map((k, v) => MapEntry(k, v.toJson())),
      };
}

class CanonicalMushafPageMask {
  final int canonicalPageNumber;
  final PageDimensions dimensions;
  final int thumunCount;
  final List<CanonicalAyahMask> ayahs;

  const CanonicalMushafPageMask({
    required this.canonicalPageNumber,
    required this.dimensions,
    required this.thumunCount,
    required this.ayahs,
  });

  factory CanonicalMushafPageMask.fromJson(Map<String, dynamic> json) {
    return CanonicalMushafPageMask(
      canonicalPageNumber: (json['canonical_page_number'] as num?)?.toInt() ??
          (json['page_number'] as num?)?.toInt() ??
          1,
      dimensions: json['dimensions'] != null
          ? PageDimensions.fromJson(
              Map<String, dynamic>.from(json['dimensions'] as Map))
          : const PageDimensions(width: 1380, height: 2200),
      thumunCount: (json['thumun_count'] as num?)?.toInt() ?? 0,
      ayahs: ((json['ayahs'] as List?) ?? const [])
          .map((a) =>
              CanonicalAyahMask.fromJson(Map<String, dynamic>.from(a as Map)))
          .toList(),
    );
  }

  Map<String, dynamic> toJson() => {
        'canonical_page_number': canonicalPageNumber,
        'dimensions': dimensions.toJson(),
        'thumun_count': thumunCount,
        'ayahs': ayahs.map((a) => a.toJson()).toList(),
      };
}

class MushafReleaseInfo {
  final String url;
  final int size; // size in bytes

  const MushafReleaseInfo({
    required this.url,
    required this.size,
  });

  Map<String, dynamic> toJson() => {
        'url': url,
        'size': size,
      };

  factory MushafReleaseInfo.fromJson(Map<String, dynamic> json) =>
      MushafReleaseInfo(
        url: (json['url'] as String?) ?? '',
        size: (json['size'] as num?)?.toInt() ?? 0,
      );
}

class MushafZipManifest {
  final String schemaVersion;
  final String slug;
  final String title;
  final String? titleEn;
  final String? description;
  final Map<String, dynamic>? attribution;
  final QiraahRiwayah riwayah;
  final AyahNumberingScheme numberingScheme;
  final int pageCount;
  final int standardLinesPerPage;
  final PageDimensions defaultDimensions;
  final String pagesDelivery; // 'local' | 'remote'
  final MushafReleaseInfo? release;
  final String spreadParity;
  final bool isPageAyahAligned;

  const MushafZipManifest({
    required this.schemaVersion,
    required this.slug,
    required this.title,
    this.titleEn,
    this.description,
    this.attribution,
    required this.riwayah,
    required this.numberingScheme,
    required this.pageCount,
    required this.standardLinesPerPage,
    required this.defaultDimensions,
    required this.pagesDelivery,
    this.release,
    this.spreadParity = 'odd_right_even_left',
    this.isPageAyahAligned = true,
  });

  Map<String, dynamic> toJson() => {
        'schemaVersion': schemaVersion,
        'slug': slug,
        'title': title,
        if (titleEn != null) 'titleEn': titleEn,
        if (description != null) 'description': description,
        if (attribution != null) 'attribution': attribution,
        'riwayah': riwayah.wire,
        'numberingScheme': numberingScheme.wire,
        'pageCount': pageCount,
        'standardLinesPerPage': standardLinesPerPage,
        'defaultDimensions': defaultDimensions.toJson(),
        'pagesDelivery': pagesDelivery,
        if (release != null) 'release': release!.toJson(),
        'spreadParity': spreadParity,
        'isPageAyahAligned': isPageAyahAligned,
      };

  factory MushafZipManifest.fromJson(Map<String, dynamic> json) =>
      MushafZipManifest(
        schemaVersion: (json['schemaVersion'] as String?) ?? '1.0',
        slug: (json['slug'] as String?) ?? '',
        title: (json['title'] as String?) ?? '',
        titleEn: json['titleEn'] as String?,
        description: json['description'] as String?,
        attribution: json['attribution'] != null
            ? Map<String, dynamic>.from(json['attribution'] as Map)
            : null,
        riwayah: QiraahRiwayah.fromWire(json['riwayah'] as String?),
        numberingScheme:
            AyahNumberingScheme.fromWire(json['numberingScheme'] as String?),
        pageCount: (json['pageCount'] as num?)?.toInt() ?? 0,
        standardLinesPerPage:
            (json['standardLinesPerPage'] as num?)?.toInt() ?? 15,
        defaultDimensions: json['defaultDimensions'] != null
            ? PageDimensions.fromJson(
                Map<String, dynamic>.from(json['defaultDimensions'] as Map))
            : const PageDimensions(width: 1380, height: 2200),
        pagesDelivery: (json['pagesDelivery'] as String?) ?? 'remote',
        release: json['release'] is Map
            ? MushafReleaseInfo.fromJson(
                Map<String, dynamic>.from(json['release'] as Map))
            : null,
        spreadParity:
            (json['spreadParity'] as String?) ?? 'odd_right_even_left',
        isPageAyahAligned: json['isPageAyahAligned'] != false,
      );
}

class RemotePagePointer {
  final String url;
  final String? fallbackUrl;
  final int? width;
  final int? height;
  final String? sha256;

  const RemotePagePointer({
    required this.url,
    this.fallbackUrl,
    this.width,
    this.height,
    this.sha256,
  });

  Map<String, dynamic> toJson() => {
        'url': url,
        if (fallbackUrl != null) 'fallbackUrl': fallbackUrl,
        if (width != null) 'width': width,
        if (height != null) 'height': height,
        if (sha256 != null) 'sha256': sha256,
      };

  factory RemotePagePointer.fromJson(Map<String, dynamic> json) =>
      RemotePagePointer(
        url: (json['url'] as String?) ?? '',
        fallbackUrl: json['fallbackUrl'] as String?,
        width: (json['width'] as num?)?.toInt(),
        height: (json['height'] as num?)?.toInt(),
        sha256: (json['sha256'] as String?)?.trim().toLowerCase(),
      );
}
