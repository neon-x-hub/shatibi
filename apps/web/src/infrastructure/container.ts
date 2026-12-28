import fs from 'fs/promises';
import path from 'path';
import { ValidationError } from '@/domain/common/errors';
import {
  CardRepository,
  DeckRepository,
  MushafBookmarkRepository,
  MushafRepository,
  ReviewRepository,
  TagRepository,
  UserSettingsRepository,
} from '@/domain/repositories';
import {
  MushafPackageStore,
  ShatibiDataHeader,
  StorageProvider,
  StorageVerificationResult,
} from '@/domain/storage/provider';
import { StaticQuranReferenceService } from './quran/static-reference-service';
import { UnifiedQuranPartitioner } from './quran/unified-partition-strategy';
import { CanonicalMushafMaskValidator } from './mushaf/mask-validator-impl';
import { ZipMushafPackageImporter } from './mushaf/zip-importer';
import { MushafPageDiskCache } from './mushaf/disk-cache';
import { FileSystemMushafPackageStore } from './mushaf/fs-package-store';
import { FileSystemMushafAssetProvider } from './mushaf/fs-mushaf-provider';
import { MushafReleaseDownloader } from './mushaf/release-downloader';
import { reconcileBuiltInSeedMetadata } from './mushaf/seed-reconciler';
import {
  ConfScoreMutashabihatProvider,
  EveryAyahRecitationProvider,
  TafsirApiCdnProvider,
} from './content/providers-impl';
import { FsrsSchedulingEngine } from './scheduling/fsrs-scheduling-engine';
import {
  getDefaultDataRoot,
  isDataRootEnvOverridden,
  isSubpathOrSame,
  resolveConfiguredDataRoot,
  resolveConfiguredStorageMedium,
  resolveStaticAssetPath,
  writeBootstrapDataRootConfig,
} from './storage/data-folder';
import { createStorageProvider } from './storage/registry';
import { DeckApplicationService } from '@/application/services';

export interface AppContainer {
  dataRoot: string;
  storageHeader: ShatibiDataHeader;
  storageProvider: StorageProvider;
  mushafPackageStore: MushafPackageStore;
  deckRepo: DeckRepository;
  cardRepo: CardRepository;
  reviewRepo: ReviewRepository;
  mushafRepo: MushafRepository;
  bookmarkRepo: MushafBookmarkRepository;
  tagRepo: TagRepository;
  settingsRepo: UserSettingsRepository;
  refService: StaticQuranReferenceService;
  partitioner: UnifiedQuranPartitioner;
  mushafImporter: ZipMushafPackageImporter;
  mushafDiskCache: MushafPageDiskCache;
  mushafProvider: FileSystemMushafAssetProvider;
  mushafDownloader: MushafReleaseDownloader;
  tafseerProvider: TafsirApiCdnProvider;
  recitationProvider: EveryAyahRecitationProvider;
  mutashabihatProvider: ConfScoreMutashabihatProvider;
  schedulingEngine: FsrsSchedulingEngine;
  deckService: DeckApplicationService;
}

const CONTAINER_VERSION = 9;

const globalForContainer = globalThis as unknown as {
  __shatibiContainerPromise?: Promise<AppContainer>;
  __shatibiContainerVersion?: number;
  __shatibiDataRoot?: string;
};

let switchMutex: Promise<void> = Promise.resolve();

async function buildContainer(explicitDataRoot?: string): Promise<AppContainer> {
  const dataRoot = path.resolve(explicitDataRoot ?? resolveConfiguredDataRoot());
  const medium = resolveConfiguredStorageMedium();
  const storageProvider = createStorageProvider(medium, dataRoot);
  const storageHeader = await storageProvider.init();

  const {
    decks: deckRepo,
    cards: cardRepo,
    reviews: reviewRepo,
    mushafs: mushafRepo,
    bookmarks: bookmarkRepo,
    tags: tagRepo,
    settings: settingsRepo,
  } = storageProvider.repositories;

  const mushafPackageStore = new FileSystemMushafPackageStore(dataRoot);
  const refService = new StaticQuranReferenceService(mushafRepo, dataRoot, mushafPackageStore);
  await refService.ensureInitialized();

  const maskValidator = new CanonicalMushafMaskValidator((scheme) =>
    refService.getSurahCatalog(scheme)
  );
  const mushafImporter = new ZipMushafPackageImporter(
    maskValidator,
    mushafRepo,
    dataRoot,
    mushafPackageStore
  );
  const mushafDiskCache = new MushafPageDiskCache(dataRoot);
  const mushafProvider = new FileSystemMushafAssetProvider(mushafRepo, dataRoot, {
    settingsRepo,
    diskCache: mushafDiskCache,
    packageStore: mushafPackageStore,
  });
  const mushafDownloader = new MushafReleaseDownloader(
    mushafRepo,
    mushafPackageStore,
    mushafDiskCache,
    deckRepo,
    cardRepo,
    reviewRepo,
    bookmarkRepo,
    dataRoot
  );
  const partitioner = new UnifiedQuranPartitioner(refService, dataRoot, mushafPackageStore);
  const tafseerProvider = new TafsirApiCdnProvider(refService);
  const recitationProvider = new EveryAyahRecitationProvider(refService, mushafRepo);
  const mutashabihatProvider = new ConfScoreMutashabihatProvider(refService, dataRoot);
  const schedulingEngine = new FsrsSchedulingEngine();

  const deckService = new DeckApplicationService(
    deckRepo,
    cardRepo,
    reviewRepo,
    mushafRepo,
    tagRepo,
    settingsRepo,
    partitioner,
    schedulingEngine
  );

  // Auto-seed built-in Mushafs on first launch, or reconcile updated seed metadata non-destructively
  const [existingMushafs, initialSettings] = await Promise.all([
    mushafRepo.findAll(),
    settingsRepo.get(),
  ]);
  const ashathiliSeedPath = await resolveStaticAssetPath(
    dataRoot,
    'seeds',
    'mushaf-ashathili-warsh.zip'
  );
  const seedsDir = path.dirname(ashathiliSeedPath);

  if (existingMushafs.length === 0 && !initialSettings.hasSeededBuiltInMushafs) {
    try {
      const seedFiles = (await fs.readdir(seedsDir))
        .filter((f) => f.toLowerCase().endsWith('.zip'))
        .sort((a, b) => {
          if (a === 'mushaf-ashathili-warsh.zip') return -1;
          if (b === 'mushaf-ashathili-warsh.zip') return 1;
          return a.localeCompare(b);
        });
      for (const file of seedFiles) {
        try {
          const zipBytes = new Uint8Array(await fs.readFile(path.join(seedsDir, file)));
          await mushafImporter.importZipBuffer(zipBytes);
        } catch (err) {
          console.warn(`[shatibi] Seed Mushaf "${file}" import skipped or failed:`, err);
        }
      }
      await settingsRepo.save({ hasSeededBuiltInMushafs: true });
    } catch (err) {
      console.warn('[shatibi] Seed Mushafs directory scan failed:', err);
    }
  } else if (existingMushafs.length > 0) {
    if (!initialSettings.hasSeededBuiltInMushafs) {
      await settingsRepo.save({ hasSeededBuiltInMushafs: true });
    }
    await reconcileBuiltInSeedMetadata({
      seedsDir,
      mushafRepo,
      packageStore: mushafPackageStore,
    });
  }

  return {
    dataRoot,
    storageHeader,
    storageProvider,
    mushafPackageStore,
    deckRepo,
    cardRepo,
    reviewRepo,
    mushafRepo,
    bookmarkRepo,
    tagRepo,
    settingsRepo,
    refService,
    partitioner,
    mushafImporter,
    mushafDiskCache,
    mushafProvider,
    mushafDownloader,
    tafseerProvider,
    recitationProvider,
    mutashabihatProvider,
    schedulingEngine,
    deckService,
  };
}

export function resetAppContainer(): void {
  globalForContainer.__shatibiContainerPromise = undefined;
  globalForContainer.__shatibiDataRoot = undefined;
}

export async function getAppContainer(): Promise<AppContainer> {
  const configuredDataRoot = resolveConfiguredDataRoot();
  if (
    !globalForContainer.__shatibiContainerPromise ||
    globalForContainer.__shatibiContainerVersion !== CONTAINER_VERSION ||
    globalForContainer.__shatibiDataRoot !== configuredDataRoot
  ) {
    globalForContainer.__shatibiContainerVersion = CONTAINER_VERSION;
    globalForContainer.__shatibiDataRoot = configuredDataRoot;
    globalForContainer.__shatibiContainerPromise = buildContainer(configuredDataRoot);
  }
  const container = await globalForContainer.__shatibiContainerPromise;
  if (
    !container.partitioner ||
    !container.bookmarkRepo ||
    !container.mushafDiskCache ||
    !container.storageProvider ||
    !container.mushafPackageStore ||
    !container.mushafDownloader ||
    !container.dataRoot ||
    typeof container.deckService?.previewPartitions !== 'function' ||
    typeof container.deckService?.getGlobalDailyStreak !== 'function' ||
    typeof container.deckService?.exportDeckBundle !== 'function'
  ) {
    globalForContainer.__shatibiDataRoot = configuredDataRoot;
    globalForContainer.__shatibiContainerPromise = buildContainer(configuredDataRoot);
    return globalForContainer.__shatibiContainerPromise;
  }
  return container;
}

export interface DataFolderStatusSummary {
  dataRoot: string;
  defaultDataRoot: string;
  isDefault: boolean;
  isEnvOverridden: boolean;
  verification: StorageVerificationResult;
}

export async function getDataFolderStatusSummary(): Promise<DataFolderStatusSummary> {
  const container = await getAppContainer();
  const verification = await container.storageProvider.verifyLocation(container.dataRoot);
  const defaultDataRoot = getDefaultDataRoot();
  return {
    dataRoot: container.dataRoot,
    defaultDataRoot,
    isDefault: path.resolve(container.dataRoot) === path.resolve(defaultDataRoot),
    isEnvOverridden: isDataRootEnvOverridden(),
    verification,
  };
}

export type DataFolderSwitchMode = 'move' | 'initialize';

export async function switchBaseDataFolder(params: {
  targetPath: string;
  mode: DataFolderSwitchMode;
}): Promise<{
  container: AppContainer;
  summary: DataFolderStatusSummary;
  previousDataRoot: string;
}> {
  const runSwitch = async () => {
    if (isDataRootEnvOverridden()) {
      throw new ValidationError(
        'DATA_DIR_ENV_LOCKED',
        'مسار مجلد البيانات مقفل حالياً عبر متغير البيئة SHATIBI_DATA_DIR.'
      );
    }

    const rawPath = params.targetPath.trim();
    if (!rawPath) {
      throw new ValidationError('EMPTY_DATA_FOLDER_PATH', 'يرجى إدخال مسار مجلد صالح.');
    }

    const targetRoot = path.resolve(rawPath);
    const currentContainer = await getAppContainer();
    const currentRoot = path.resolve(currentContainer.dataRoot);
    const provider = currentContainer.storageProvider;

    if (targetRoot === currentRoot) {
      throw new ValidationError(
        'SAME_DATA_FOLDER',
        'المسار المدخل هو مجلد البيانات النشط حالياً بالفعل.'
      );
    }

    const targetCheck = await provider.verifyLocation(targetRoot);
    if (!targetCheck.ok) {
      throw new ValidationError(
        'INVALID_TARGET_DATA_FOLDER',
        targetCheck.errors[0] || 'المجلد المحدّد غير صالح أو غير قابل للكتابة.',
        targetCheck
      );
    }

    if (params.mode === 'move') {
      if (isSubpathOrSame(currentRoot, targetRoot) || isSubpathOrSame(targetRoot, currentRoot)) {
        throw new ValidationError(
          'NESTED_DATA_FOLDER',
          'لا يمكن نقل البيانات إلى مجلد فرعي داخل المجلد الحالي أو إلى مجلد أب له.'
        );
      }

      if (targetCheck.hasExistingData) {
        throw new ValidationError(
          'TARGET_FOLDER_NOT_EMPTY',
          'المجلد الهدف يحتوي مسبقاً على بيانات للشاطبي. اختر مجلداً فارغاً لنقل البيانات إليه، أو اختر «التهيئة أو الاستخدام من المجلد المحدّد».',
          targetCheck
        );
      }

      const sourceCheck = await provider.verifyLocation(currentRoot);
      if (!sourceCheck.ok) {
        throw new ValidationError(
          'INVALID_SOURCE_DATA_FOLDER',
          sourceCheck.errors[0] || 'تعذّر التحقق من سلامة مجلد البيانات الحالي قبل النقل.',
          sourceCheck
        );
      }

      // Ensure pending disk-cache writes settle and close open storage handles before moving
      await currentContainer.mushafDiskCache.getStats();
      await provider.close();

      await provider.relocateData({
        fromLocation: currentRoot,
        toLocation: targetRoot,
        mode: 'move',
      });

      const postCopyCheck = await provider.verifyLocation(targetRoot);
      if (!postCopyCheck.ok) {
        throw new ValidationError(
          'POST_MOVE_VERIFICATION_FAILED',
          postCopyCheck.errors[0] || 'فشل التحقق من سلامة البيانات بعد النسخ إلى المجلد الجديد.',
          postCopyCheck
        );
      }

      await writeBootstrapDataRootConfig(targetRoot, provider.medium);
      resetAppContainer();
      const nextContainer = await getAppContainer();

      // Clean up old mutable directories only after verification and container switch succeed
      await provider.cleanupLocation(currentRoot);

      const summary = await getDataFolderStatusSummary();
      return {
        container: nextContainer,
        summary,
        previousDataRoot: currentRoot,
      };
    }

    // mode === 'initialize'
    await provider.close();
    await provider.initializeLocation(targetRoot);
    await writeBootstrapDataRootConfig(targetRoot, provider.medium);
    resetAppContainer();
    const nextContainer = await getAppContainer();
    const summary = await getDataFolderStatusSummary();

    return {
      container: nextContainer,
      summary,
      previousDataRoot: currentRoot,
    };
  };

  const resultPromise = switchMutex.then(runSwitch, runSwitch);
  switchMutex = resultPromise.then(
    () => undefined,
    () => undefined
  );
  return resultPromise;
}
