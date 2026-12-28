import 'dart:convert';
import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:sqflite/sqflite.dart';
import '../application/deck_service.dart';
import '../domain/deck/entities.dart';
import '../domain/quran/types.dart';
import '../domain/storage/provider.dart';
import '../infrastructure/content/providers_impl.dart';
import '../infrastructure/mushaf/built_in_seeder.dart';
import '../infrastructure/mushaf/disk_cache.dart';
import '../infrastructure/mushaf/fs_package_store.dart';
import '../infrastructure/mushaf/mushaf_asset_provider.dart';
import '../infrastructure/mushaf/release_downloader.dart';
import '../infrastructure/mushaf/zip_importer.dart';
import '../infrastructure/quran/static_reference_service.dart';
import '../infrastructure/quran/unified_partitioner.dart';
import '../infrastructure/scheduling/fsrs_engine.dart';
import '../infrastructure/storage/sqlite_storage_provider.dart';

typedef MushafNavIndex = ({
  MushafRecord mushaf,
  Map<int, int> surahStartPages,
  List<SurahMetadata> surahs,
  List<({int hizb, int juz, int canonicalPage, String labelAr})> hizbs,
});

class AppContainer extends ChangeNotifier {
  final String dataRoot;
  final SqliteStorageProvider storageProvider;
  final FileSystemMushafPackageStore packageStore;
  final MushafPageDiskCache diskCache;
  final FileSystemMushafAssetProvider assetProvider;
  late final MushafReleaseDownloader releaseDownloader;
  final StaticQuranReferenceService refService;
  final CanonicalMushafMaskValidator maskValidator;
  final ZipMushafPackageImporter zipImporter;
  final UnifiedQuranPartitioner partitioner;
  final FsrsSchedulingEngine schedulingEngine;
  final DeckApplicationService deckService;
  final TafsirApiCdnProvider tafseerProvider;
  final EveryAyahRecitationProvider recitationProvider;
  final ConfScoreMutashabihatProvider mutashabihatProvider;

  UserSettings _settings;
  UserSettings get settings => _settings;

  final Map<String, MushafNavIndex> _navIndexCache = {};

  AppContainer._({
    required this.dataRoot,
    required this.storageProvider,
    required this.packageStore,
    required this.diskCache,
    required this.assetProvider,
    required this.refService,
    required this.maskValidator,
    required this.zipImporter,
    required this.partitioner,
    required this.schedulingEngine,
    required this.deckService,
    required this.tafseerProvider,
    required this.recitationProvider,
    required this.mutashabihatProvider,
    required UserSettings settings,
  }) : _settings = settings;

  RepositoryBundle get repos => storageProvider.repositories;

  static Future<AppContainer> initialize({
    String? customDataRoot,
    DatabaseFactory? databaseFactoryInstance,
    AssetBundle? bundle,
    bool seedBuiltInMushafs = true,
    void Function(String statusAr, double? progress)? onProgress,
  }) async {
    onProgress?.call('جارٍ تهيئة قاعدة البيانات المحلية...', 0.1);
    final rootDir = customDataRoot != null
        ? Directory(customDataRoot)
        : Directory(p.join(
            (await getApplicationSupportDirectory()).path,
            'shatibi_data',
          ));
    await rootDir.create(recursive: true);

    final storageProvider = SqliteStorageProvider(
      location: rootDir.path,
      databaseFactoryInstance: databaseFactoryInstance,
    );
    await storageProvider.init();

    final repos = storageProvider.repositories;
    final packageStore = FileSystemMushafPackageStore(rootDir.path);
    final diskCache = MushafPageDiskCache(rootDir.path);
    final assetProvider = FileSystemMushafAssetProvider(
      mushafRepo: repos.mushafs,
      packageStore: packageStore,
      settingsRepo: repos.settings,
      diskCache: diskCache,
    );

    final refService = StaticQuranReferenceService(
      mushafRepo: repos.mushafs,
      packageStore: packageStore,
      bundle: bundle,
    );
    onProgress?.call('جارٍ تحميل فهارس السور والقراءات...', 0.25);
    await refService.ensureInitialized();

    final maskValidator = CanonicalMushafMaskValidator(
      (scheme) => refService.getSurahCatalog(scheme),
    );
    final zipImporter = ZipMushafPackageImporter(
      maskValidator: maskValidator,
      mushafRepo: repos.mushafs,
      packageStore: packageStore,
    );

    final initialSettings = await repos.settings.get();
    final existingMushafs = await repos.mushafs.findAll();
    var resolvedSettings = initialSettings;
    if (seedBuiltInMushafs &&
        existingMushafs.isEmpty &&
        !initialSettings.hasSeededBuiltInMushafs) {
      await ensureBuiltInMushafsSeeded(
        mushafRepo: repos.mushafs,
        importer: zipImporter,
        bundle: bundle,
        onProgress: (done, total) {
          onProgress?.call(
            'جارٍ تهيئة المصاحف المدمجة ($done / $total)...',
            0.3 + (done / total) * 0.65,
          );
        },
      );
      resolvedSettings = await repos.settings.save(
        initialSettings.copyWith(hasSeededBuiltInMushafs: true),
      );
    } else if (seedBuiltInMushafs && existingMushafs.isNotEmpty) {
      if (!initialSettings.hasSeededBuiltInMushafs) {
        resolvedSettings = await repos.settings.save(
          initialSettings.copyWith(hasSeededBuiltInMushafs: true),
        );
      }
      await reconcileBuiltInSeedMetadata(
        mushafRepo: repos.mushafs,
        packageStore: packageStore,
        bundle: bundle,
      );
    }

    final partitioner = UnifiedQuranPartitioner(
      refService: refService,
      packageStore: packageStore,
      bundle: bundle,
    );
    final schedulingEngine = FsrsSchedulingEngine();
    final deckService = DeckApplicationService(
      deckRepo: repos.decks,
      cardRepo: repos.cards,
      reviewRepo: repos.reviews,
      mushafRepo: repos.mushafs,
      tagRepo: repos.tags,
      settingsRepo: repos.settings,
      partitioner: partitioner,
      schedulingEngine: schedulingEngine,
    );
    final tafseerProvider = TafsirApiCdnProvider(
      refService: refService,
      dataRoot: rootDir.path,
    );
    final recitationProvider = EveryAyahRecitationProvider(refService);
    final mutashabihatProvider = ConfScoreMutashabihatProvider(
      refService: refService,
      bundle: bundle,
    );

    final settings = resolvedSettings;
    onProgress?.call('تمت التهيئة', 1.0);

    final container = AppContainer._(
      dataRoot: rootDir.path,
      storageProvider: storageProvider,
      packageStore: packageStore,
      diskCache: diskCache,
      assetProvider: assetProvider,
      refService: refService,
      maskValidator: maskValidator,
      zipImporter: zipImporter,
      partitioner: partitioner,
      schedulingEngine: schedulingEngine,
      deckService: deckService,
      tafseerProvider: tafseerProvider,
      recitationProvider: recitationProvider,
      mutashabihatProvider: mutashabihatProvider,
      settings: settings,
    );
    container.releaseDownloader = MushafReleaseDownloader(
      dataRoot: rootDir.path,
      mushafRepo: repos.mushafs,
      packageStore: packageStore,
      diskCache: diskCache,
      deckRepo: repos.decks,
      cardRepo: repos.cards,
      reviewRepo: repos.reviews,
      bookmarkRepo: repos.bookmarks,
      onLibraryChanged: container.notifyDataChanged,
    );
    return container;
  }

  Future<void> updateSettings(UserSettings next, {bool notify = true}) async {
    _settings = await repos.settings.save(next);
    if (_settings.mushafCache.mode == 'capped') {
      await diskCache.enforceLimit(
        _settings.mushafCache.maxSizeMb.clamp(1, 10240) * 1024 * 1024,
      );
    }
    if (notify) notifyListeners();
  }

  void notifyDataChanged() {
    _navIndexCache.clear();
    notifyListeners();
  }

  Future<MushafNavIndex> getMushafNavIndex(
    String mushafId, {
    AssetBundle? bundle,
  }) async {
    final cached = _navIndexCache[mushafId];
    if (cached != null) return cached;

    final mushaf = await repos.mushafs.findById(mushafId);
    if (mushaf == null) {
      throw StateError('Mushaf not found: $mushafId');
    }

    final surahs = refService.getSurahCatalog(mushaf.numberingScheme);
    final pageSummaries = await packageStore.getPageSummary(mushaf.slug);
    final surahStartPages = <int, int>{};
    for (final ps in pageSummaries) {
      for (final sNum in ps.surahs) {
        surahStartPages.putIfAbsent(sNum, () => ps.canonicalPage);
      }
    }

    final hizbs = <({int hizb, int juz, int canonicalPage, String labelAr})>[];
    try {
      final raw = await (bundle ?? rootBundle)
          .loadString('assets/data/quran-catalog/hizbs_summary.json');
      final decoded = jsonDecode(raw) as Map<String, dynamic>;
      final list = (decoded['hizbs'] as List?) ?? const [];
      for (final item in list) {
        final h = Map<String, dynamic>.from(item as Map);
        final start = Map<String, dynamic>.from(h['start'] as Map);
        final hNum = (h['hizb_number'] as num).toInt();
        final jNum = (h['juz_number'] as num).toInt();
        final sNum = (start['surah_number'] as num).toInt();
        final aNum = (start['ayah_number'] as num).toInt();
        final sName = (start['surah_name_ar'] as String?) ?? '';
        final loc = await refService.resolveAyahInMushaf(
          mushaf.id,
          QualifiedAyahRef(
            scheme: AyahNumberingScheme.kufi,
            surah: sNum,
            ayah: aNum,
          ),
        );
        final canonicalPage = loc?.slices.isNotEmpty == true
            ? loc!.slices.first.canonicalPage
            : ((start['shathili_page'] as num?)?.toInt() ?? 0) + 1;
        hizbs.add((
          hizb: hNum,
          juz: jNum,
          canonicalPage: canonicalPage.clamp(1, mushaf.pageCount),
          labelAr: 'الحزب $hNum ($sName $aNum)',
        ));
      }
    } catch (_) {
      // Optional index
    }

    final index = (
      mushaf: mushaf,
      surahStartPages: surahStartPages,
      surahs: surahs,
      hizbs: hizbs,
    );
    _navIndexCache[mushafId] = index;
    return index;
  }

  Future<void> disposeContainer() async {
    await storageProvider.close();
  }
}
