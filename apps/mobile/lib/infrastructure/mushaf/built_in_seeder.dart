import 'package:archive/archive.dart';
import 'package:flutter/services.dart';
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

/// Backfills missing `cover.*` images for already-seeded built-in Mushafs
/// when upgrading from older app builds whose ZIPs omitted covers.
Future<int> backfillMissingSeedCovers({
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
    final current = await packageStore.readCoverImage(seed.slug);
    if (current != null && current.isNotEmpty) continue;

    try {
      final data = await assetBundle.load(seed.assetPath);
      final bytes = data.buffer.asUint8List(
        data.offsetInBytes,
        data.lengthInBytes,
      );
      final archive = ZipDecoder().decodeBytes(bytes, verify: false);
      for (final file in archive.files) {
        if (!file.isFile) continue;
        final lower = file.name.replaceAll('\\', '/').toLowerCase();
        if (lower == 'cover.png' ||
            lower == 'cover.webp' ||
            lower == 'cover.jpg') {
          final ext = lower.substring(lower.lastIndexOf('.'));
          await packageStore.writeCoverImage(
            seed.slug,
            Uint8List.fromList(file.content as List<int>),
            ext: ext,
          );
          updated++;
          break;
        }
      }
    } catch (_) {
      // Non-fatal: MushafCoverThumb gracefully renders calligraphic fallback.
    }
  }
  return updated;
}
