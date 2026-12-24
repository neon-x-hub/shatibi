import 'dart:io';
import 'package:archive/archive.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:shatibi_mobile/domain/common/errors.dart';
import 'package:shatibi_mobile/domain/deck/entities.dart';
import 'package:shatibi_mobile/domain/quran/types.dart';
import 'package:shatibi_mobile/infrastructure/mushaf/disk_cache.dart';
import 'package:shatibi_mobile/infrastructure/mushaf/fs_package_store.dart';
import 'package:shatibi_mobile/infrastructure/mushaf/mushaf_asset_provider.dart';
import 'package:shatibi_mobile/infrastructure/mushaf/zip_importer.dart';
import 'package:shatibi_mobile/infrastructure/quran/static_reference_service.dart';
import 'package:shatibi_mobile/infrastructure/storage/sqlite_storage_provider.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  sqfliteFfiInit();

  group('Phase 2 Mushaf cache, ZIP import, and asset provider', () {
    late Directory tempDir;
    late SqliteStorageProvider storage;
    late FileSystemMushafPackageStore packageStore;
    late MushafPageDiskCache diskCache;
    late StaticQuranReferenceService refService;

    setUp(() async {
      tempDir = await Directory.systemTemp.createTemp('shatibi_phase2_test_');
      storage = SqliteStorageProvider(
        location: tempDir.path,
        databaseFactoryInstance: databaseFactoryFfi,
      );
      await storage.init();
      packageStore = FileSystemMushafPackageStore(tempDir.path);
      diskCache = MushafPageDiskCache(tempDir.path);
      refService = StaticQuranReferenceService(
        mushafRepo: storage.repositories.mushafs,
        packageStore: packageStore,
      );
      await refService.ensureInitialized();
    });

    tearDown(() async {
      await storage.close();
      if (await tempDir.exists()) {
        await tempDir.delete(recursive: true);
      }
    });

    test('MushafPageDiskCache enforces LRU capacity and persists index',
        () async {
      final a = Uint8List.fromList(List.filled(600, 1));
      final b = Uint8List.fromList(List.filled(600, 2));
      final c = Uint8List.fromList(List.filled(600, 3));

      await diskCache.put('m:1', 'm/0001.png', 'image/png', a, 1300);
      await diskCache.put('m:2', 'm/0002.png', 'image/png', b, 1300);

      // Access m:1 so m:2 becomes LRU
      final hit1 = await diskCache.get('m:1');
      expect(hit1?.bytes.length, 600);

      // Insert m:3 -> should evict m:2 (leaving m:1 and m:3 = 1200 <= 1300)
      await diskCache.put('m:3', 'm/0003.png', 'image/png', c, 1300);

      expect(await diskCache.get('m:2'), isNull);
      expect(await diskCache.get('m:1'), isNotNull);
      expect(await diskCache.get('m:3'), isNotNull);

      // Reload from disk index in a fresh cache instance
      final reloaded = MushafPageDiskCache(tempDir.path);
      final stats = await reloaded.getStats();
      expect(stats.itemCount, 2);
      expect(stats.totalSizeBytes, 1200);

      await reloaded.clear();
      expect((await reloaded.getStats()).itemCount, 0);
    });

    test('ZipMushafPackageImporter rejects archives missing metadata.json',
        () async {
      final archive = Archive()
        ..addFile(ArchiveFile('hello.txt', 5, [1, 2, 3, 4, 5]));
      final badZip = Uint8List.fromList(ZipEncoder().encode(archive)!);

      final validator = CanonicalMushafMaskValidator(
        (scheme) => refService.getSurahCatalog(scheme),
      );
      final importer = ZipMushafPackageImporter(
        maskValidator: validator,
        mushafRepo: storage.repositories.mushafs,
        packageStore: packageStore,
      );

      expect(
        () => importer.importZipBytes(badZip),
        throwsA(isA<ValidationError>()
            .having((e) => e.code, 'code', 'MISSING_MANIFEST')),
      );
    });

    test('imports real bundled Hafs ZIP and resolves pages via disk cache',
        () async {
      final zipData =
          await rootBundle.load('assets/data/seeds/hafs-kfqc-mushaf.zip');
      final zipBytes = zipData.buffer
          .asUint8List(zipData.offsetInBytes, zipData.lengthInBytes);

      final validator = CanonicalMushafMaskValidator(
        (scheme) => refService.getSurahCatalog(scheme),
      );
      final importer = ZipMushafPackageImporter(
        maskValidator: validator,
        mushafRepo: storage.repositories.mushafs,
        packageStore: packageStore,
      );

      final imported = await importer.importZipBytes(zipBytes);
      expect(imported.validation.valid, isTrue);
      expect(imported.mushaf.numberingScheme, AyahNumberingScheme.kufi);
      expect(imported.mushaf.pageCount, greaterThan(600));

      final page1Mask = await packageStore.getMask(imported.mushaf.slug, 1);
      expect(page1Mask.ayahs.length, 7);

      // With disk cache disabled (default), resolvePageVisual returns remoteUrl
      int remoteCalls = 0;
      final mockClient = MockClient((req) async {
        remoteCalls++;
        return http.Response('<svg xmlns="http://www.w3.org/2000/svg"/>', 200,
            headers: {'content-type': 'image/svg+xml'});
      });

      final provider = FileSystemMushafAssetProvider(
        mushafRepo: storage.repositories.mushafs,
        packageStore: packageStore,
        settingsRepo: storage.repositories.settings,
        diskCache: diskCache,
        httpClient: mockClient,
      );

      // Disabled cache returns remoteUrl directly without storing bytes
      final s0 = await storage.repositories.settings.get();
      expect(s0.mushafCache.mode, 'capped');
      expect(s0.mushafCache.maxSizeMb, 250);
      await storage.repositories.settings.save(s0.copyWith(
        mushafCache: const MushafDiskCacheSettings(
          mode: 'disabled',
          maxSizeMb: 250,
        ),
      ));

      final direct = await provider.resolvePageVisual(imported.mushaf.id, 1);
      expect(direct.remoteUrl, isNotNull);
      expect(direct.cachedBytes, isNull);
      expect(remoteCalls, 0);

      // Enable capped cache -> first request fetches remotely, second hits cache
      final s = await storage.repositories.settings.get();
      await storage.repositories.settings.save(s.copyWith(
        mushafCache: const MushafDiskCacheSettings(
          mode: 'capped',
          maxSizeMb: 50,
        ),
      ));

      final miss = await provider.resolvePageVisual(imported.mushaf.id, 1);
      expect(miss.cachedBytes, isNotNull);
      expect(miss.contentType, 'image/svg+xml');
      expect(remoteCalls, 1);

      final hit = await provider.resolvePageVisual(imported.mushaf.id, 1);
      expect(hit.cachedBytes, isNotNull);
      expect(remoteCalls, 1);
    });
  });
}
