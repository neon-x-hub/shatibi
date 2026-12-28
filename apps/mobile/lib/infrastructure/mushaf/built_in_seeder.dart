import 'dart:convert';
import 'package:archive/archive.dart';
import 'package:flutter/services.dart';
import '../../domain/common/schema_pipeline.dart';
import '../../domain/quran/mask_schema.dart';
import '../../domain/storage/provider.dart';
import 'fs_package_store.dart';
import 'zip_importer.dart';

const builtInMushafSeedAssets = <({String slug, String assetPath})>[
  (
    slug: 'mushaf-ashathili-warsh',
    assetPath: 'assets/data/seeds/mushaf-ashathili-warsh.zip',
  ),
  (
    slug: 'kfqc-warsh',
    assetPath: 'assets/data/seeds/warsh-kfqc-mushaf.zip',
  ),
  (
    slug: 'kfqc-hafs',
    assetPath: 'assets/data/seeds/hafs-kfqc-mushaf.zip',
  ),
  (
    slug: 'kfqc-qalon',
    assetPath: 'assets/data/seeds/qalon-kfqc-mushaf.zip',
  ),
  (
    slug: 'kfqc-shubah',
    assetPath: 'assets/data/seeds/shubah-kfqc-mushaf.zip',
  ),
];

bool _sameRelease(MushafReleaseInfo? a, MushafReleaseInfo? b) {
  if (a == null && b == null) return true;
  if (a == null || b == null) return false;
  return a.url == b.url && a.size == b.size;
}

/// Seeds bundled Mushaf ZIP packages into the local package store & SQLite DB
/// when the database is empty (first launch). Runs sequentially to keep memory peak low.
Future<int> ensureBuiltInMushafsSeeded({
  required MushafRepository mushafRepo,
  required ZipMushafPackageImporter importer,
  AssetBundle? bundle,
  void Function(int completed, int total)? onProgress,
}) async {
  final existing = await mushafRepo.findAll();
  if (existing.isNotEmpty) return 0;

  final assetBundle = bundle ?? rootBundle;
  int seededCount = 0;
  final total = builtInMushafSeedAssets.length;

  for (int i = 0; i < total; i++) {
    final seed = builtInMushafSeedAssets[i];
    try {
      final data = await assetBundle.load(seed.assetPath);
      final bytes = data.buffer.asUint8List(
        data.offsetInBytes,
        data.lengthInBytes,
      );
      await importer.importZipBytes(bytes);
      seededCount++;
    } catch (_) {
      // Skip if duplicate or individually damaged so remaining built-in mushafs still load.
    }
    onProgress?.call(i + 1, total);
  }
  return seededCount;
}

/// Reconciles metadata (`release`, `schemaVersion`, `description`, `attribution`),
/// remote pointers (`sha256`, `fallbackUrl`), missing covers, and local page counts
/// for already-seeded built-in Mushafs without disturbing user decks or downloaded pages.
Future<int> reconcileBuiltInSeedMetadata({
  required MushafRepository mushafRepo,
  required FileSystemMushafPackageStore packageStore,
  AssetBundle? bundle,
}) async {
  final existing = await mushafRepo.findAll();
  if (existing.isEmpty) return 0;

  final bySlug = {for (final m in existing) m.slug: m};
  final assetBundle = bundle ?? rootBundle;
  int updated = 0;

  for (final seed in builtInMushafSeedAssets) {
    final mushaf = bySlug[seed.slug];
    if (mushaf == null) continue;

    try {
      final data = await assetBundle.load(seed.assetPath);
      final bytes = data.buffer.asUint8List(
        data.offsetInBytes,
        data.lengthInBytes,
      );
      final archive = ZipDecoder().decodeBytes(bytes, verify: false);

      ArchiveFile? metaFile;
      ArchiveFile? coverFile;
      final pageFiles = <String, ArchiveFile>{};

      for (final file in archive.files) {
        if (!file.isFile) continue;
        final norm = file.name.replaceAll('\\', '/');
        final lower = norm.toLowerCase();
        if (lower == 'metadata.json') {
          metaFile = file;
        } else if (lower == 'cover.png' ||
            lower == 'cover.webp' ||
            lower == 'cover.jpg') {
          coverFile = file;
        } else if (norm.startsWith('pages/') && lower.endsWith('.json')) {
          pageFiles[norm] = file;
        }
      }

      if (metaFile == null) continue;
      final decodedMeta =
          jsonDecode(utf8.decode(metaFile.content as List<int>)) as Map;
      final migratedMeta =
          migrateMushafManifestMap(Map<String, dynamic>.from(decodedMeta));
      final seedManifest = MushafZipManifest.fromJson(migratedMeta);

      final storedManifest = await packageStore.getManifest(seed.slug);
      final needsManifestSync = storedManifest == null ||
          !_sameRelease(storedManifest.release, seedManifest.release) ||
          storedManifest.schemaVersion != seedManifest.schemaVersion;

      Map<String, RemotePagePointer>? updatedPointers;
      if (seedManifest.pagesDelivery == 'remote' &&
          pageFiles.length == seedManifest.pageCount) {
        final seedPointers = <String, RemotePagePointer>{};
        for (int page = 1; page <= seedManifest.pageCount; page++) {
          final key = 'pages/${page.toString().padLeft(4, '0')}.json';
          final pf = pageFiles[key];
          if (pf == null) continue;
          final rawPtr =
              jsonDecode(utf8.decode(pf.content as List<int>)) as Map;
          seedPointers['$page'] = RemotePagePointer.fromJson(
            migrateRemotePagePointerMap(
              Map<String, dynamic>.from(rawPtr),
              key: key,
            ),
          );
        }

        Map<String, RemotePagePointer> currentPointers = const {};
        try {
          currentPointers = await packageStore.getRemoteUrls(seed.slug);
        } catch (_) {}

        final firstSeed = seedPointers['1'];
        final firstCurr = currentPointers['1'];
        final pointersDiffer = seedPointers.length == seedManifest.pageCount &&
            (firstCurr == null ||
                firstCurr.url != firstSeed?.url ||
                firstCurr.fallbackUrl != firstSeed?.fallbackUrl ||
                firstCurr.sha256 != firstSeed?.sha256);

        if (pointersDiffer) {
          updatedPointers = seedPointers;
        }
      }

      Uint8List? coverBytes;
      final currentCover = await packageStore.readCoverImage(seed.slug);
      if ((currentCover == null || currentCover.isEmpty) && coverFile != null) {
        coverBytes = Uint8List.fromList(coverFile.content as List<int>);
      }

      if (needsManifestSync || updatedPointers != null || coverBytes != null) {
        await packageStore.updateManifestAndPointers(
          slug: seed.slug,
          manifest: seedManifest,
          remotePointers: updatedPointers,
          coverBytes: coverBytes,
        );
      }

      final localFiles = await packageStore.listLocalPageFiles(seed.slug);
      final localCount = localFiles.length;
      final localBytes =
          localFiles.fold<int>(0, (acc, f) => acc + f.sizeBytes);
      final nextStatus = localCount >= mushaf.pageCount
          ? 'complete'
          : (mushaf.pagesDelivery == 'local' ? 'complete' : 'none');

      final needsRecordSync =
          !_sameRelease(mushaf.release, seedManifest.release) ||
              mushaf.schemaVersion != seedManifest.schemaVersion ||
              (coverBytes != null && !mushaf.hasCoverImage) ||
              mushaf.localPagesStatus != nextStatus ||
              mushaf.localPagesCount != localCount;

      if (needsRecordSync) {
        await mushafRepo.update(
          mushaf.copyWith(
            schemaVersion: seedManifest.schemaVersion,
            release: seedManifest.release,
            clearRelease: seedManifest.release == null,
            description: seedManifest.description ?? mushaf.description,
            attribution: seedManifest.attribution ?? mushaf.attribution,
            hasCoverImage: mushaf.hasCoverImage || coverBytes != null,
            localPagesStatus: nextStatus,
            localPagesCount: localCount,
            localPagesSizeBytes: localBytes,
          ),
        );
        updated++;
      }
    } catch (_) {
      // Non-fatal: Mushaf remains usable with existing metadata.
    }
  }
  return updated;
}

/// Legacy alias retained for callers expecting cover-only backfill.
Future<int> backfillMissingSeedCovers({
  required MushafRepository mushafRepo,
  required FileSystemMushafPackageStore packageStore,
  AssetBundle? bundle,
}) =>
    reconcileBuiltInSeedMetadata(
      mushafRepo: mushafRepo,
      packageStore: packageStore,
      bundle: bundle,
    );
