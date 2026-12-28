import 'dart:io';
import 'dart:typed_data';
import 'package:flutter_test/flutter_test.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:shatibi_mobile/domain/deck/entities.dart';
import 'package:shatibi_mobile/domain/quran/mask_schema.dart';
import 'package:shatibi_mobile/domain/quran/types.dart';
import 'package:shatibi_mobile/domain/scheduling/types.dart';
import 'package:shatibi_mobile/domain/storage/provider.dart';
import 'package:shatibi_mobile/infrastructure/quran/static_reference_service.dart';
import 'package:shatibi_mobile/infrastructure/quran/unified_partitioner.dart';
import 'package:shatibi_mobile/infrastructure/storage/sqlite_storage_provider.dart';

class _NoopPackageStore implements MushafPackageStore {
  @override
  Future<MushafZipManifest?> getManifest(String slug) async => null;

  @override
  Future<CanonicalMushafPageMask> getMask(String slug, int canonicalPage) =>
      throw UnimplementedError();

  @override
  Future<List<MushafPageSummaryEntry>> getPageSummary(String slug) =>
      throw UnimplementedError();

  @override
  Future<Map<String, RemotePagePointer>> getRemoteUrls(String slug) =>
      throw UnimplementedError();

  @override
  Future<Map<String, List<MushafAyahSlice>>> getSurahAyahMap(String slug) =>
      throw UnimplementedError();

  @override
  Future<Uint8List?> readCoverImage(String slug) async => null;

  @override
  Future<({String contentType, String filePath})?> resolveLocalPageFile(
          String slug, int canonicalPage) async =>
      null;

  @override
  Future<List<({int canonicalPage, String filePath, int sizeBytes})>>
      listLocalPageFiles(String slug) async => const [];

  @override
  Future<int> deleteLocalPageFiles(String slug) async => 0;

  @override
  Future<void> deletePackage(String slug) async {}

  @override
  Future<void> updateManifestAndPointers({
    required String slug,
    required MushafZipManifest manifest,
    Map<String, RemotePagePointer>? remotePointers,
    Uint8List? coverBytes,
  }) async {}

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
  }) =>
      throw UnimplementedError();
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  sqfliteFfiInit();

  group('SqliteStorageProvider + StaticQuranReferenceService', () {
    late Directory tempDir;
    late SqliteStorageProvider storage;

    setUp(() async {
      tempDir = await Directory.systemTemp.createTemp('shatibi_sqlite_test_');
      storage = SqliteStorageProvider(
        location: tempDir.path,
        databaseFactoryInstance: databaseFactoryFfi,
      );
      await storage.init();
    });

    tearDown(() async {
      await storage.close();
      if (await tempDir.exists()) {
        await tempDir.delete(recursive: true);
      }
    });

    test(
        'persists mushafs, decks, cards, reviews (idempotent), tags, bookmarks, settings',
        () async {
      final repos = storage.repositories;
      final now = DateTime.now().millisecondsSinceEpoch;

      final mushaf = await repos.mushafs.create(MushafRecord(
        id: 'm1',
        slug: 'kfqc-hafs',
        title: 'مصحف المدينة حفص',
        riwayah: QiraahRiwayah.hafsAsim,
        numberingScheme: AyahNumberingScheme.kufi,
        pageCount: 604,
        standardLinesPerPage: 15,
        defaultDimensions: const PageDimensions(width: 1000, height: 1500),
        pagesDelivery: 'remote',
        spreadParity: 'madani',
        isPageAyahAligned: true,
        hasCoverImage: false,
        createdAt: now,
        updatedAt: now,
      ));
      expect((await repos.mushafs.findBySlug('kfqc-hafs'))?.id, mushaf.id);

      final tag = await repos.tags.create(name: 'حفظ', color: 'emerald');
      expect((await repos.tags.findAll()).length, 1);

      final deck = await repos.decks.create(Deck(
        id: 'd1',
        title: 'سورة الملك',
        category: 'quran',
        mushafId: mushaf.id,
        partitioningStrategy: PartitionStrategyId.hafsRub,
        partitioningConfig: const PartitionConfig(
          strategy: PartitionStrategyId.hafsRub,
          unit: DivisionUnit.rub,
          fromHizb: 57,
          toHizb: 60,
        ),
        dailyNewLimit: 2,
        tagIds: [tag.id],
        totalCards: 1,
        createdAt: now,
        updatedAt: now,
      ));
      expect((await repos.decks.findById(deck.id))?.tagIds, [tag.id]);

      await repos.cards.bulkCreate([
        CardRecord(
          id: 'c1',
          deckId: deck.id,
          partitionIndex: 0,
          ordinalLabel: 'الربع 1',
          contentRef: const QuranRangeRef(
            scheme: AyahNumberingScheme.kufi,
            start: PartitionBoundaryPoint(surah: 67, ayah: 1),
            end: PartitionBoundaryPoint(surah: 67, ayah: 30),
          ),
          schedulingState: 'new',
          intervalDays: 0,
          reviewCount: 0,
          lapseCount: 0,
          algorithmState: const {'engineId': 'fsrs-v5'},
          createdAt: now,
          updatedAt: now,
        ),
      ]);

      final cards = await repos.cards.findByDeckId(deck.id);
      expect(cards.length, 1);

      await repos.reviews.create(ReviewEvent(
        id: 'rev-1',
        idempotencyKey: 'idem-rev-1',
        cardId: 'c1',
        deckId: deck.id,
        rating: ReviewRating.good,
        reviewedAt: now,
        studyDayKey: '2026-12-24',
        revelationMode: 'manual',
        previousState: 'new',
        resultingState: 'young',
        previousIntervalDays: 0,
        nextIntervalDays: 3,
        nextDueAt: now + 3 * 86400000,
        schedulingEngineId: 'fsrs-v5',
      ));

      final dupCheck =
          await repos.reviews.findByIdempotencyKey(deck.id, 'idem-rev-1');
      expect(dupCheck?.id, 'rev-1');

      await repos.bookmarks.create(MushafBookmark(
        id: 'bm-1',
        mushafId: mushaf.id,
        kind: 'ayah',
        canonicalPage: 562,
        surah: 67,
        ayah: 1,
        surahNameAr: 'الملك',
        createdAt: now,
      ));
      expect((await repos.bookmarks.findByMushafId(mushaf.id)).length, 1);

      final defaultSettings = await repos.settings.get();
      expect(defaultSettings.language, 'ar');
      final updatedSettings =
          await repos.settings.save(defaultSettings.copyWith(
        mushafCache: const MushafDiskCacheSettings(
          mode: 'capped',
          maxSizeMb: 250,
        ),
      ));
      expect(updatedSettings.mushafCache.mode, 'capped');
      expect(updatedSettings.mushafCache.maxSizeMb, 250);
    });

    test(
        'loads static surah catalogs, maps schemes, and partitions Hafs rub & ayah count',
        () async {
      final refService = StaticQuranReferenceService(
        mushafRepo: storage.repositories.mushafs,
        packageStore: _NoopPackageStore(),
      );
      await refService.ensureInitialized();

      expect(refService.getSurahCatalog(AyahNumberingScheme.kufi).length, 114);
      expect(refService.getTotalAyahCount(AyahNumberingScheme.kufi), 6236);
      expect(
          refService.getTotalAyahCount(AyahNumberingScheme.madaniAkhir), 6214);

      final text = await refService.getAyahTextKufi(1, 1);
      expect(text, isNotNull);
      expect(text!.contains('ٱللَّهِ'), isTrue);

      final partitioner = UnifiedQuranPartitioner(
        refService: refService,
        packageStore: _NoopPackageStore(),
      );

      final hafsRubSeeds = await partitioner.generatePartitions(
        riwayah: QiraahRiwayah.hafsAsim,
        numberingScheme: AyahNumberingScheme.kufi,
        config: const PartitionConfig(
          strategy: PartitionStrategyId.hafsRub,
          unit: DivisionUnit.hizb,
          fromHizb: 59,
          toHizb: 60,
        ),
      );
      expect(hafsRubSeeds.length, 2);

      final ayahSeeds = await partitioner.generatePartitions(
        riwayah: QiraahRiwayah.hafsAsim,
        numberingScheme: AyahNumberingScheme.kufi,
        config: const PartitionConfig(
          strategy: PartitionStrategyId.ayahCount,
          ayahsPerCard: 5,
          rangeMode: 'surah_range',
          fromSurah: 112,
          toSurah: 114,
        ),
      );
      // Ikhlas (4) + Falaq (5) + Nas (6) = 15 ayahs -> 3 cards of 5 ayahs
      expect(ayahSeeds.length, 3);
    });
  });
}
