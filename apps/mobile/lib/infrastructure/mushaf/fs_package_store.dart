import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:path/path.dart' as p;
import '../../domain/common/schema_pipeline.dart';
import '../../domain/quran/mask_schema.dart';
import '../../domain/quran/types.dart';
import '../../domain/storage/provider.dart';

class FileSystemMushafPackageStore implements MushafPackageStore {
  final String dataRoot;

  final Map<String, MushafZipManifest> _manifestCache = {};
  final Map<String, Map<String, RemotePagePointer>> _remoteUrlsCache = {};
  final Map<String, Map<String, List<MushafAyahSlice>>> _surahAyahMapCache = {};
  final Map<String, List<MushafPageSummaryEntry>> _pageSummaryCache = {};

  FileSystemMushafPackageStore(this.dataRoot);

  String _padded(int canonicalPage) => canonicalPage.toString().padLeft(4, '0');

  @override
  Future<MushafZipManifest?> getManifest(String slug) async {
    final cached = _manifestCache[slug];
    if (cached != null) return cached;

    final file = File(p.join(dataRoot, 'mushafs', slug, 'manifest.json'));
    if (!await file.exists()) return null;
    try {
      final raw = jsonDecode(await file.readAsString()) as Map;
      final migrated = migrateMushafManifestMap(Map<String, dynamic>.from(raw));
      final manifest = MushafZipManifest.fromJson(migrated);
      _manifestCache[slug] = manifest;
      return manifest;
    } catch (_) {
      return null;
    }
  }

  @override
  Future<CanonicalMushafPageMask> getMask(
      String slug, int canonicalPage) async {
    final file = File(p.join(
      dataRoot,
      'mushafs',
      slug,
      'svg_masks',
      '${_padded(canonicalPage)}.json',
    ));
    final raw = await file.readAsString();
    final migrated = migrateCanonicalPageMaskMap(
        Map<String, dynamic>.from(jsonDecode(raw) as Map));
    return CanonicalMushafPageMask.fromJson(migrated);
  }

  @override
  Future<List<MushafPageSummaryEntry>> getPageSummary(String slug) async {
    final cached = _pageSummaryCache[slug];
    if (cached != null) return cached;

    final file =
        File(p.join(dataRoot, 'mushafs', slug, 'index', 'page-summary.json'));
    final raw = await file.readAsString();
    final parsed = (jsonDecode(raw) as List)
        .map((e) => MushafPageSummaryEntry.fromJson(
            Map<String, dynamic>.from(e as Map)))
        .toList();
    _pageSummaryCache[slug] = parsed;
    return parsed;
  }

  @override
  Future<Map<String, List<MushafAyahSlice>>> getSurahAyahMap(
      String slug) async {
    final cached = _surahAyahMapCache[slug];
    if (cached != null) return cached;

    final file =
        File(p.join(dataRoot, 'mushafs', slug, 'index', 'surah-ayah-map.json'));
    final raw = await file.readAsString();
    final decoded = Map<String, dynamic>.from(jsonDecode(raw) as Map);
    final parsed = <String, List<MushafAyahSlice>>{};
    for (final entry in decoded.entries) {
      parsed[entry.key] = (entry.value as List)
          .map((e) =>
              MushafAyahSlice.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();
    }
    _surahAyahMapCache[slug] = parsed;
    return parsed;
  }

  @override
  Future<Map<String, RemotePagePointer>> getRemoteUrls(String slug) async {
    final cached = _remoteUrlsCache[slug];
    if (cached != null) return cached;

    final file =
        File(p.join(dataRoot, 'mushafs', slug, 'pages', 'remote-urls.json'));
    final raw = await file.readAsString();
    final decoded = Map<String, dynamic>.from(jsonDecode(raw) as Map);
    final parsed = <String, RemotePagePointer>{};
    for (final entry in decoded.entries) {
      parsed[entry.key] = RemotePagePointer.fromJson(
        migrateRemotePagePointerMap(
          Map<String, dynamic>.from(entry.value as Map),
          key: entry.key,
        ),
      );
    }
    _remoteUrlsCache[slug] = parsed;
    return parsed;
  }

  @override
  Future<Uint8List?> readCoverImage(String slug) async {
    for (final ext in const ['.png', '.webp', '.jpg']) {
      final f = File(p.join(dataRoot, 'mushafs', slug, 'cover$ext'));
      if (await f.exists()) {
        return f.readAsBytes();
      }
    }
    return null;
  }

  Future<void> writeCoverImage(
    String slug,
    Uint8List bytes, {
    String ext = '.png',
  }) async {
    final targetDir = Directory(p.join(dataRoot, 'mushafs', slug));
    await targetDir.create(recursive: true);
    await File(p.join(targetDir.path, 'cover$ext')).writeAsBytes(bytes);
  }

  @override
  Future<({String filePath, String contentType})?> resolveLocalPageFile(
    String slug,
    int canonicalPage,
  ) async {
    final pagesDir = p.join(dataRoot, 'mushafs', slug, 'pages');
    final pad = _padded(canonicalPage);
    const candidates = [
      ('.png', 'image/png'),
      ('.webp', 'image/webp'),
      ('.jpg', 'image/jpeg'),
      ('.svg', 'image/svg+xml'),
    ];
    for (final (ext, mime) in candidates) {
      final candidate = File(p.join(pagesDir, '$pad$ext'));
      if (await candidate.exists()) {
        return (filePath: candidate.path, contentType: mime);
      }
    }
    return null;
  }

  @override
  Future<List<({int canonicalPage, String filePath, int sizeBytes})>>
      listLocalPageFiles(String slug) async {
    final dir = Directory(p.join(dataRoot, 'mushafs', slug, 'pages'));
    if (!await dir.exists()) return const [];
    final results = <({int canonicalPage, String filePath, int sizeBytes})>[];
    final pattern =
        RegExp(r'^(\d{4})\.(png|webp|jpg|jpeg|svg)$', caseSensitive: false);
    await for (final entity in dir.list()) {
      if (entity is! File) continue;
      final name = p.basename(entity.path);
      final match = pattern.firstMatch(name);
      if (match == null) continue;
      final len = await entity.length();
      results.add((
        canonicalPage: int.parse(match.group(1)!),
        filePath: entity.path,
        sizeBytes: len,
      ));
    }
    results.sort((a, b) => a.canonicalPage.compareTo(b.canonicalPage));
    return results;
  }

  @override
  Future<int> deleteLocalPageFiles(String slug) async {
    final files = await listLocalPageFiles(slug);
    int removed = 0;
    for (final f in files) {
      final file = File(f.filePath);
      if (await file.exists()) {
        await file.delete().catchError((_) => file);
        removed++;
      }
    }
    return removed;
  }

  @override
  Future<void> updateManifestAndPointers({
    required String slug,
    required MushafZipManifest manifest,
    Map<String, RemotePagePointer>? remotePointers,
    Uint8List? coverBytes,
  }) async {
    final targetDir = p.join(dataRoot, 'mushafs', slug);
    final pagesOutDir = p.join(targetDir, 'pages');
    await Directory(pagesOutDir).create(recursive: true);

    await File(p.join(targetDir, 'manifest.json')).writeAsString(
      const JsonEncoder.withIndent('  ').convert(manifest.toJson()),
    );
    _manifestCache[slug] = manifest;

    if (remotePointers != null) {
      await File(p.join(pagesOutDir, 'remote-urls.json')).writeAsString(
        const JsonEncoder.withIndent('  ').convert(
          remotePointers.map((k, v) => MapEntry(k, v.toJson())),
        ),
      );
      _remoteUrlsCache[slug] = remotePointers;
    }

    if (coverBytes != null) {
      await File(p.join(targetDir, 'cover.png')).writeAsBytes(coverBytes);
    }
  }

  @override
  Future<void> deletePackage(String slug) async {
    _manifestCache.remove(slug);
    _remoteUrlsCache.remove(slug);
    _surahAyahMapCache.remove(slug);
    _pageSummaryCache.remove(slug);
    final dir = Directory(p.join(dataRoot, 'mushafs', slug));
    if (await dir.exists()) {
      await dir.delete(recursive: true);
    }
  }

  @override
  Future<void> writePackage({
    required String slug,
    required MushafZipManifest manifest,
    required List<CanonicalMushafPageMask> enrichedPages,
    required Map<String, List<MushafAyahSlice>> surahAyahMap,
    required List<MushafPageSummaryEntry> pageSummaries,
    Map<String, RemotePagePointer>? remotePointers,
    List<({int canonicalPage, String ext, Uint8List bytes})>? localPageFiles,
    Uint8List? coverBytes,
  }) async {
    final targetDir = p.join(dataRoot, 'mushafs', slug);
    final masksOutDir = p.join(targetDir, 'svg_masks');
    final pagesOutDir = p.join(targetDir, 'pages');
    final indexOutDir = p.join(targetDir, 'index');

    await Directory(masksOutDir).create(recursive: true);
    await Directory(pagesOutDir).create(recursive: true);
    await Directory(indexOutDir).create(recursive: true);

    for (final page in enrichedPages) {
      final pad = _padded(page.canonicalPageNumber);
      await File(p.join(masksOutDir, '$pad.json'))
          .writeAsString(jsonEncode(page.toJson()));
    }

    if (manifest.pagesDelivery == 'remote' && remotePointers != null) {
      await File(p.join(pagesOutDir, 'remote-urls.json')).writeAsString(
        const JsonEncoder.withIndent('  ').convert(
          remotePointers.map((k, v) => MapEntry(k, v.toJson())),
        ),
      );
      _remoteUrlsCache[slug] = remotePointers;
    } else if (localPageFiles != null) {
      for (final file in localPageFiles) {
        final pad = _padded(file.canonicalPage);
        await File(p.join(pagesOutDir, '$pad${file.ext}'))
            .writeAsBytes(file.bytes);
      }
    }

    if (coverBytes != null) {
      await File(p.join(targetDir, 'cover.png')).writeAsBytes(coverBytes);
    }

    await File(p.join(targetDir, 'manifest.json')).writeAsString(
      const JsonEncoder.withIndent('  ').convert(manifest.toJson()),
    );
    await File(p.join(indexOutDir, 'surah-ayah-map.json')).writeAsString(
      jsonEncode(
        surahAyahMap.map(
          (k, v) => MapEntry(k, v.map((s) => s.toJson()).toList()),
        ),
      ),
    );
    await File(p.join(indexOutDir, 'page-summary.json')).writeAsString(
      jsonEncode(pageSummaries.map((e) => e.toJson()).toList()),
    );

    _manifestCache[slug] = manifest;
    _surahAyahMapCache[slug] = surahAyahMap;
    _pageSummaryCache[slug] = pageSummaries;
  }
}
