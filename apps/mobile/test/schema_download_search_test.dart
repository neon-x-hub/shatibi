import 'dart:io';
import 'dart:typed_data';
import 'package:archive/archive.dart';
import 'package:crypto/crypto.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:path/path.dart' as p;
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:shatibi_mobile/app/theme.dart';
import 'package:shatibi_mobile/domain/common/errors.dart';
import 'package:shatibi_mobile/domain/common/schema_pipeline.dart';
import 'package:shatibi_mobile/domain/deck/entities.dart';
import 'package:shatibi_mobile/domain/quran/mask_schema.dart';
import 'package:shatibi_mobile/domain/quran/types.dart';
import 'package:shatibi_mobile/infrastructure/mushaf/disk_cache.dart';
import 'package:shatibi_mobile/infrastructure/mushaf/fs_package_store.dart';
import 'package:shatibi_mobile/infrastructure/mushaf/mushaf_asset_provider.dart';
import 'package:shatibi_mobile/infrastructure/mushaf/release_downloader.dart';
import 'package:shatibi_mobile/infrastructure/quran/static_reference_service.dart';
import 'package:shatibi_mobile/infrastructure/storage/sqlite_storage_provider.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  sqfliteFfiInit();

  group('Schema pipeline, SQLite v2 migration, downloader & search', () {
    late Directory tempDir;

    setUp(() async {
      tempDir = await Directory.systemTemp.createTemp('shatibi_mob_test_');
    });

    tearDown(() async {
      if (await tempDir.exists()) {
        await tempDir.delete(recursive: true);
      }
    });

    test(
        'schema pipeline migrates legacy releaseZipUrl and guards major version',
        () {
      final legacy = migrateMushafManifestMap({
        'schemaVersion': '1.0',
        'slug': 'legacy-mushaf',
        'title': 'مصحف قديم',
        'riwayah': 'hafs_asim',
        'numberingScheme': 'kufi',
        'pageCount': 604,
        'releaseZipUrl': 'https://example.com/legacy.zip',
        'releaseZipSize': 999,
      });
      expect(
          (legacy['release'] as Map)['url'], 'https://example.com/legacy.zip');
      expect((legacy['release'] as Map)['size'], 999);

      final minor = migrateMushafManifestMap({
        'schemaVersion': '1.5',
        'slug': 'minor-mushaf',
        'title': 'مصحف محدث',
        'riwayah': 'warsh_azraq',
        'numberingScheme': 'kufi',
        'pageCount': 606,
      });
      expect(minor['schemaVersion'], '1.5');

      expect(
        () => migrateMushafManifestMap({
          'schemaVersion': '2.0',
          'slug': 'future',
          'title': 'مصحف مستقبلي',
        }),
        throwsA(isA<ValidationError>()),
      );
    });

    test('SQLite migrates v1 schema to v2 cleanly and persists themeMode',
        () async {
      final dbDir = Directory(p.join(tempDir.path, 'db'));
      await dbDir.create(recursive: true);
      final dbPath = p.join(dbDir.path, 'shatibi.sqlite');

      final v1Db = await databaseFactoryFfi.openDatabase(
        dbPath,
        options: OpenDatabaseOptions(
          version: 1,
          onCreate: (db, _) async {
            await db.execute('''
              CREATE TABLE mushafs (
                id TEXT PRIMARY KEY,
                slug TEXT NOT NULL UNIQUE,
                title TEXT NOT NULL,
                title_en TEXT,
                description TEXT,
                attribution_json TEXT,
                riwayah TEXT NOT NULL,
                numbering_scheme TEXT NOT NULL,
                page_count INTEGER NOT NULL,
                standard_lines_per_page INTEGER NOT NULL,
                default_width REAL NOT NULL,
                default_height REAL NOT NULL,
                pages_delivery TEXT NOT NULL,
                spread_parity TEXT NOT NULL,
                is_page_ayah_aligned INTEGER NOT NULL,
                has_cover_image INTEGER NOT NULL,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
              )
            ''');
            await db.execute('''
              CREATE TABLE decks (
                id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT,
                category TEXT NOT NULL, mushaf_id TEXT NOT NULL,
                partitioning_strategy TEXT NOT NULL, partitioning_config_json TEXT NOT NULL,
                daily_new_limit INTEGER NOT NULL, tag_ids_json TEXT NOT NULL,
                total_cards INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
              )
            ''');
            await db.execute('''
              CREATE TABLE cards (
                id TEXT PRIMARY KEY, deck_id TEXT NOT NULL, partition_index INTEGER NOT NULL,
                ordinal_label TEXT NOT NULL, content_ref_json TEXT NOT NULL,
                scheduling_state TEXT NOT NULL, due_at INTEGER, last_reviewed_at INTEGER,
                interval_days INTEGER NOT NULL, review_count INTEGER NOT NULL,
                lapse_count INTEGER NOT NULL, algorithm_state_json TEXT NOT NULL,
                suspended_at INTEGER, buried_until INTEGER,
                created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
              )
            ''');
            await db.execute('''
              CREATE TABLE reviews (
                id TEXT PRIMARY KEY, idempotency_key TEXT NOT NULL, card_id TEXT NOT NULL,
                deck_id TEXT NOT NULL, rating TEXT NOT NULL, reviewed_at INTEGER NOT NULL,
                study_day_key TEXT NOT NULL, duration_ms INTEGER, revelation_mode TEXT NOT NULL,
                previous_state TEXT NOT NULL, resulting_state TEXT NOT NULL,
                previous_interval_days INTEGER NOT NULL, next_interval_days INTEGER NOT NULL,
                previous_due_at INTEGER, next_due_at INTEGER NOT NULL, scheduling_engine_id TEXT NOT NULL
              )
            ''');
            await db.execute('''
              CREATE TABLE tags (id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL, created_at INTEGER NOT NULL)
            ''');
            await db.execute('''
              CREATE TABLE mushaf_bookmarks (
                id TEXT PRIMARY KEY, mushaf_id TEXT NOT NULL, kind TEXT NOT NULL,
                canonical_page INTEGER NOT NULL, surah INTEGER, ayah INTEGER,
                surah_name_ar TEXT, label TEXT, created_at INTEGER NOT NULL
              )
            ''');
            await db.execute('''
              CREATE TABLE settings (id TEXT PRIMARY KEY, payload_json TEXT NOT NULL, updated_at INTEGER NOT NULL)
            ''');
            await db.insert('mushafs', {
              'id': 'm1',
              'slug': 'old-mushaf',
              'title': 'مصحف قديم',
              'riwayah': 'hafs_asim',
              'numbering_scheme': 'kufi',
              'page_count': 604,
              'standard_lines_per_page': 15,
              'default_width': 1380.0,
              'default_height': 2200.0,
              'pages_delivery': 'remote',
              'spread_parity': 'odd_right_even_left',
              'is_page_ayah_aligned': 1,
              'has_cover_image': 0,
              'created_at': 1000,
              'updated_at': 1000,
            });
          },
        ),
      );
      await v1Db.close();

      final provider = SqliteStorageProvider(
        location: tempDir.path,
        databaseFactoryInstance: databaseFactoryFfi,
      );
      await provider.init();

      final upgradedMushaf = await provider.repositories.mushafs.findById('m1');
      expect(upgradedMushaf, isNotNull);
      expect(upgradedMushaf!.schemaVersion, '1.0');
      expect(upgradedMushaf.localPagesStatus, 'none');

      final settings = await provider.repositories.settings.get();
      expect(settings.themeMode, 'light');
      final saved = await provider.repositories.settings
          .save(settings.copyWith(themeMode: 'dark'));
      expect(saved.themeMode, 'dark');

      await provider.close();
    });

    test(
        'release downloader extracts pages, enables local-first fetch, and supports deletion',
        () async {
      final storage = SqliteStorageProvider(
        location: tempDir.path,
        databaseFactoryInstance: databaseFactoryFfi,
      );
      await storage.init();
      final repos = storage.repositories;
      final packageStore = FileSystemMushafPackageStore(tempDir.path);
      final diskCache = MushafPageDiskCache(tempDir.path);

      final p1Bytes = Uint8List.fromList([137, 80, 78, 71, 1, 2, 3, 4]);
      final p2Bytes = Uint8List.fromList([137, 80, 78, 71, 5, 6, 7, 8]);
      final archive = Archive()
        ..addFile(ArchiveFile('pngs/page0004.png', p1Bytes.length, p1Bytes))
        ..addFile(ArchiveFile('pngs/page0005.png', p2Bytes.length, p2Bytes));
      final zipBytes = Uint8List.fromList(ZipEncoder().encode(archive)!);

      const dims = PageDimensions(width: 100, height: 150);
      final manifest = MushafZipManifest(
        schemaVersion: '1.0',
        slug: 'dl-test',
        title: 'مصحف التحميل',
        riwayah: QiraahRiwayah.warshAzraq,
        numberingScheme: AyahNumberingScheme.kufi,
        pageCount: 2,
        standardLinesPerPage: 15,
        defaultDimensions: dims,
        pagesDelivery: 'remote',
        release: MushafReleaseInfo(
          url: 'https://example.com/dl.zip',
          size: zipBytes.length,
        ),
      );

      await packageStore.writePackage(
        slug: manifest.slug,
        manifest: manifest,
        enrichedPages: const [
          CanonicalMushafPageMask(
              canonicalPageNumber: 1,
              dimensions: dims,
              thumunCount: 0,
              ayahs: []),
          CanonicalMushafPageMask(
              canonicalPageNumber: 2,
              dimensions: dims,
              thumunCount: 0,
              ayahs: []),
        ],
        surahAyahMap: const {},
        pageSummaries: const [],
        remotePointers: {
          '1': RemotePagePointer(
            url: 'https://example.com/pngs/page0004.png',
            sha256: sha256.convert(p1Bytes).toString(),
          ),
          '2': RemotePagePointer(
            url: 'https://example.com/pngs/page0005.png',
            sha256: sha256.convert(p2Bytes).toString(),
          ),
        },
      );

      final mushaf = await repos.mushafs.create(MushafRecord(
        id: 'dl-1',
        slug: manifest.slug,
        title: manifest.title,
        riwayah: manifest.riwayah,
        numberingScheme: manifest.numberingScheme,
        pageCount: 2,
        standardLinesPerPage: 15,
        defaultDimensions: dims,
        pagesDelivery: 'remote',
        release: manifest.release,
        spreadParity: 'odd_right_even_left',
        isPageAyahAligned: true,
        hasCoverImage: false,
        createdAt: 1,
        updatedAt: 1,
      ));

      final mockClient = MockClient.streaming((request, _) async {
        return http.StreamedResponse(
          Stream.value(zipBytes),
          200,
          contentLength: zipBytes.length,
        );
      });

      final downloader = MushafReleaseDownloader(
        dataRoot: tempDir.path,
        mushafRepo: repos.mushafs,
        packageStore: packageStore,
        diskCache: diskCache,
        deckRepo: repos.decks,
        cardRepo: repos.cards,
        reviewRepo: repos.reviews,
        bookmarkRepo: repos.bookmarks,
        clientFactory: () => mockClient,
      );

      final assetProvider = FileSystemMushafAssetProvider(
        mushafRepo: repos.mushafs,
        packageStore: packageStore,
        settingsRepo: repos.settings,
        diskCache: diskCache,
      );

      await downloader.startDownload(mushaf.id);
      // Wait for async download/extract task to finish
      for (int i = 0; i < 40; i++) {
        final st = downloader.getProgress(mushaf.id);
        if (st != null && !st.isActive) break;
        await Future<void>.delayed(const Duration(milliseconds: 25));
      }

      expect(downloader.getProgress(mushaf.id)?.phase,
          MushafDownloadPhase.complete);
      final visual = await assetProvider.resolvePageVisual(mushaf.id, 1);
      expect(visual.localFilePath, isNotNull);

      await downloader.deleteDownloadedPages(mushaf.id);
      final afterDelete = await repos.mushafs.findById(mushaf.id);
      expect(afterDelete?.localPagesStatus, 'none');

      final delRes = await downloader.deleteMushaf(mushaf.id);
      expect(delRes.deleted, isTrue);
      await storage.close();
    });

    test(
        'Arabic normalization, searchInMushaf, and dark theme palette work cleanly',
        () async {
      expect(
        normalizeArabicForSearch('بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ'),
        'بسم الله الرحمن الرحيم',
      );
      expect(resolveFlutterThemeMode('dark'), ThemeMode.dark);
      expect(resolveFlutterThemeMode('system'), ThemeMode.system);
      expect(resolveFlutterThemeMode('light'), ThemeMode.light);

      final darkTheme = buildShatibiDarkTheme();
      expect(darkTheme.brightness, Brightness.dark);
      expect(
        darkTheme.extension<ShatibiThemePalette>()?.bg,
        ShatibiThemePalette.dark.bg,
      );

      final storage = SqliteStorageProvider(
        location: tempDir.path,
        databaseFactoryInstance: databaseFactoryFfi,
      );
      await storage.init();
      final packageStore = FileSystemMushafPackageStore(tempDir.path);
      final refService = StaticQuranReferenceService(
        mushafRepo: storage.repositories.mushafs,
        packageStore: packageStore,
      );
      await refService.ensureInitialized();

      const dims = PageDimensions(width: 1380, height: 2200);
      await packageStore.writePackage(
        slug: 'search-mob',
        manifest: const MushafZipManifest(
          schemaVersion: '1.0',
          slug: 'search-mob',
          title: 'مصحف البحث',
          riwayah: QiraahRiwayah.hafsAsim,
          numberingScheme: AyahNumberingScheme.kufi,
          pageCount: 604,
          standardLinesPerPage: 15,
          defaultDimensions: dims,
          pagesDelivery: 'remote',
        ),
        enrichedPages: const [],
        surahAyahMap: const {
          '2:255': [
            MushafAyahSlice(
              canonicalPage: 42,
              ayahIndexOnPage: 0,
              lineLengthUnits: 4.0,
              hasThumunMarker: false,
            ),
          ],
        },
        pageSummaries: const [],
      );

      final mushaf =
          await storage.repositories.mushafs.create(const MushafRecord(
        id: 'm-search',
        slug: 'search-mob',
        title: 'مصحف البحث',
        riwayah: QiraahRiwayah.hafsAsim,
        numberingScheme: AyahNumberingScheme.kufi,
        pageCount: 604,
        standardLinesPerPage: 15,
        defaultDimensions: dims,
        pagesDelivery: 'remote',
        spreadParity: 'odd_right_even_left',
        isPageAyahAligned: true,
        hasCoverImage: false,
        createdAt: 1,
        updatedAt: 1,
      ));

      final res = await refService.searchInMushaf(
        mushaf.id,
        'الله لا اله الا هو الحي القيوم',
      );
      expect(
        res.results
            .any((r) => r.surah == 2 && r.ayah == 255 && r.canonicalPage == 42),
        isTrue,
      );
      await storage.close();
    });
  });
}
