import '../../domain/common/errors.dart';

class ParsedSchemaVersion {
  final String raw;
  final int major;
  final int minor;

  const ParsedSchemaVersion({
    required this.raw,
    required this.major,
    required this.minor,
  });
}

const String currentMushafManifestSchemaVersion = '1.0';
const int supportedMushafManifestMajorMin = 1;
const int supportedMushafManifestMajorMax = 1;
const int supportedMaskMajorMin = 1;
const int supportedMaskMajorMax = 1;

ParsedSchemaVersion parseSchemaVersion(
  Object? raw, {
  String defaultVersion = currentMushafManifestSchemaVersion,
}) {
  final str = raw is String && raw.trim().isNotEmpty
      ? raw.trim()
      : (raw is num ? raw.toString() : defaultVersion);

  final match =
      RegExp(r'^v?(\d+)(?:\.(\d+))?(?:\.\d+)?(?:[-+].*)?$', caseSensitive: false)
          .firstMatch(str);
  if (match == null) {
    throw ValidationError(
      'INVALID_SCHEMA_VERSION',
      'صيغة رقم إصدار المخطط غير صالحة: "$str".',
    );
  }
  return ParsedSchemaVersion(
    raw: str,
    major: int.parse(match.group(1)!),
    minor: match.group(2) != null ? int.parse(match.group(2)!) : 0,
  );
}

ParsedSchemaVersion assertSupportedSchemaMajor(
  String artifactLabel,
  Object? rawVersion,
  int minMajor,
  int maxMajor, {
  String defaultVersion = '1.0',
}) {
  final parsed = parseSchemaVersion(rawVersion, defaultVersion: defaultVersion);
  if (parsed.major < minMajor || parsed.major > maxMajor) {
    throw ValidationError(
      'UNSUPPORTED_SCHEMA_VERSION',
      'إصدار مخطط $artifactLabel (${parsed.raw}) غير مدعوم في هذا الإصدار (المدعوم: v$minMajor.x – v$maxMajor.x). يرجى تحديث التطبيق.',
    );
  }
  return parsed;
}

Map<String, dynamic> migrateMushafManifestMap(Map<String, dynamic> raw) {
  final parsedVersion = assertSupportedSchemaMajor(
    'حزمة المصحف',
    raw['schemaVersion'],
    supportedMushafManifestMajorMin,
    supportedMushafManifestMajorMax,
    defaultVersion: currentMushafManifestSchemaVersion,
  );

  final out = Map<String, dynamic>.from(raw);
  out['schemaVersion'] = '${parsedVersion.major}.${parsedVersion.minor}';

  // Backward-compatible upgrade: legacy `releaseZipUrl` -> `release: { url, size }`
  if (out['release'] is! Map) {
    final legacyUrl = (out['releaseZipUrl'] as String?)?.trim() ?? '';
    if (legacyUrl.isNotEmpty &&
        RegExp(r'^https?://', caseSensitive: false).hasMatch(legacyUrl)) {
      final legacySize =
          (out['releaseZipSize'] as num?)?.toInt() ??
              (out['releaseSize'] as num?)?.toInt() ??
              0;
      out['release'] = <String, dynamic>{
        'url': legacyUrl,
        'size': legacySize < 0 ? 0 : legacySize,
      };
    }
  }

  out['standardLinesPerPage'] =
      ((out['standardLinesPerPage'] as num?)?.toInt() ?? 15) > 0
          ? (out['standardLinesPerPage'] as num?)?.toInt() ?? 15
          : 15;
  out['spreadParity'] =
      out['spreadParity'] == 'page1_solo_left_then_even_right'
          ? 'page1_solo_left_then_even_right'
          : 'odd_right_even_left';
  out['isPageAyahAligned'] = out['isPageAyahAligned'] != false;
  out['pagesDelivery'] =
      (out['pagesDelivery'] as String?) ?? 'remote';

  return out;
}

Map<String, dynamic> migrateRemotePagePointerMap(
  Map<String, dynamic> raw, {
  String key = '',
}) {
  final v = raw['schemaVersion'] ?? raw['schema_version'];
  if (v != null) {
    assertSupportedSchemaMajor('مؤشر الصفحة ($key)', v, 1, 1);
  }
  final out = Map<String, dynamic>.from(raw);
  if (out['url'] is String) {
    out['url'] = (out['url'] as String).trim();
  }
  if (out['fallbackUrl'] is String) {
    final fb = (out['fallbackUrl'] as String).trim();
    if (fb.isEmpty) {
      out.remove('fallbackUrl');
    } else {
      out['fallbackUrl'] = fb;
    }
  }
  if (out['sha256'] is String) {
    final hash = (out['sha256'] as String).trim().toLowerCase();
    if (hash.isEmpty) {
      out.remove('sha256');
    } else {
      out['sha256'] = hash;
    }
  }
  return out;
}

Map<String, dynamic> migrateRawPageMaskMap(
  Map<String, dynamic> raw, {
  String key = '',
}) {
  final v = raw['schemaVersion'] ?? raw['schema_version'];
  if (v != null) {
    assertSupportedSchemaMajor(
      'قناع الصفحة ($key)',
      v,
      supportedMaskMajorMin,
      supportedMaskMajorMax,
    );
  }
  final out = Map<String, dynamic>.from(raw);
  final headers = (out['headers'] as List?) ?? const [];
  final ayahs = (out['ayahs'] as List?) ?? const [];
  out['headers'] = headers;
  out['headers_count'] = (out['headers_count'] as num?)?.toInt() ?? headers.length;
  out['ayahs'] = ayahs;
  out['ayahs_count'] = (out['ayahs_count'] as num?)?.toInt() ?? ayahs.length;
  return out;
}

Map<String, dynamic> migrateCanonicalPageMaskMap(Map<String, dynamic> raw) {
  final out = migrateRawPageMaskMap(raw);
  out['canonical_page_number'] =
      (out['canonical_page_number'] as num?)?.toInt() ??
          (out['page_number'] as num?)?.toInt() ??
          1;
  return out;
}
