import crypto from 'crypto';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { zipSync, strToU8 } from 'fflate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ValidationError } from '@/domain/common/errors';
import {
  migrateMushafManifest,
  migrateRawPageMask,
  migrateRemotePagePointer,
} from '@/domain/common/schema-pipeline';
import { createSegmonInstance } from '@/infrastructure/db/segmon/client';
import {
  SegmonCardRepository,
  SegmonDeckRepository,
  SegmonMushafBookmarkRepository,
  SegmonMushafRepository,
  SegmonReviewRepository,
  SegmonSettingsRepository,
} from '@/infrastructure/db/segmon/repositories';
import { MushafPageDiskCache } from '@/infrastructure/mushaf/disk-cache';
import { FileSystemMushafAssetProvider } from '@/infrastructure/mushaf/fs-mushaf-provider';
import { FileSystemMushafPackageStore } from '@/infrastructure/mushaf/fs-package-store';
import { MushafReleaseDownloader } from '@/infrastructure/mushaf/release-downloader';
import { StaticQuranReferenceService } from '@/infrastructure/quran/static-reference-service';

function sha256Hex(bytes: Uint8Array): string {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

describe('Schema Pipeline, Full Mushaf Download, Theme Settings & Viewer Search', () => {
  let tmpDataDir: string;

  beforeEach(async () => {
    tmpDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'shatibi-next-iter-'));
    const srcCatalog = path.join(process.cwd(), 'data', 'static', 'quran-catalog');
    const dstCatalog = path.join(tmpDataDir, 'static', 'quran-catalog');
    await fs.mkdir(dstCatalog, { recursive: true });
    await fs.copyFile(
      path.join(srcCatalog, 'quran_kufi.json'),
      path.join(dstCatalog, 'quran_kufi.json')
    );
  });

  afterEach(async () => {
    await fs.rm(tmpDataDir, { recursive: true, force: true });
  });

  it('migrates legacy 1.0 releaseZipUrl, tolerates 1.x minor additions, and rejects 2.0 major', () => {
    const legacy = migrateMushafManifest({
      schemaVersion: '1.0',
      slug: 'legacy-mushaf',
      title: 'مصحف قديم',
      riwayah: 'hafs_asim',
      numberingScheme: 'kufi',
      pageCount: 604,
      pagesDelivery: 'remote',
      releaseZipUrl: 'https://example.com/legacy.zip',
      releaseZipSize: 123456,
    });
    expect(legacy.release).toEqual({ url: 'https://example.com/legacy.zip', size: 123456 });
    expect(legacy.schemaVersion).toBe('1.0');

    const minorFuture = migrateMushafManifest({
      schemaVersion: '1.4',
      slug: 'future-minor',
      title: 'مصحف محدث',
      riwayah: 'warsh_azraq',
      numberingScheme: 'kufi',
      pageCount: 606,
      pagesDelivery: 'remote',
      futureExperimentalFlag: true,
    });
    expect(minorFuture.schemaVersion).toBe('1.4');

    expect(() =>
      migrateMushafManifest({
        schemaVersion: '2.0',
        slug: 'future-major',
        title: 'مصحف مستقبلي',
        riwayah: 'hafs_asim',
        numberingScheme: 'kufi',
        pageCount: 604,
      })
    ).toThrowError(ValidationError);

    const ptr = migrateRemotePagePointer({
      url: ' https://example.com/001.svg ',
      sha256: 'ABCD1234',
    });
    expect(ptr.url).toBe('https://example.com/001.svg');
    expect(ptr.sha256).toBe('abcd1234');

    const mask = migrateRawPageMask({
      page_number: 1,
      dimensions: { width: 1000, height: 1500 },
    });
    expect(mask.headers).toEqual([]);
    expect(mask.ayahs).toEqual([]);
  });

  it('downloads release ZIP, serves pages local-first, deletes offline pages, and guards Mushaf deletion', async () => {
    const db = createSegmonInstance(path.join(tmpDataDir, 'db'));
    const mushafRepo = new SegmonMushafRepository(db);
    const deckRepo = new SegmonDeckRepository(db);
    const cardRepo = new SegmonCardRepository(db);
    const reviewRepo = new SegmonReviewRepository(db);
    const bookmarkRepo = new SegmonMushafBookmarkRepository(db);
    const settingsRepo = new SegmonSettingsRepository(db);
    const packageStore = new FileSystemMushafPackageStore(tmpDataDir);
    const diskCache = new MushafPageDiskCache(tmpDataDir);

    const p1Bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4]);
    const p2Bytes = new Uint8Array([137, 80, 78, 71, 5, 6, 7, 8]);
    const releaseZipBytes = zipSync({
      'pngs/page0004.png': p1Bytes,
      'pngs/page0005.png': p2Bytes,
    });

    const manifest = migrateMushafManifest({
      schemaVersion: '1.0',
      slug: 'test-shathili',
      title: 'مصحف تجريبي',
      riwayah: 'warsh_azraq',
      numberingScheme: 'kufi',
      pageCount: 2,
      standardLinesPerPage: 15,
      defaultDimensions: { width: 100, height: 150 },
      pagesDelivery: 'remote',
      release: {
        url: 'https://example.com/release.zip',
        size: releaseZipBytes.byteLength,
      },
    });

    await packageStore.writePackage({
      slug: manifest.slug,
      manifest,
      enrichedPages: [
        {
          canonical_page_number: 1,
          page_number: 1,
          dimensions: { width: 100, height: 150 },
          content_bounds: {
            x_min: 0,
            y_min: 0,
            x_max: 100,
            y_max: 150,
            normalized: { x_min: 0, y_min: 0, x_max: 1, y_max: 1 },
          },
          lines_count: 15,
          ayahs_count: 0,
          markers_count: 0,
          headers_count: 0,
          headers: [],
          ayahs: [],
        },
        {
          canonical_page_number: 2,
          page_number: 2,
          dimensions: { width: 100, height: 150 },
          content_bounds: {
            x_min: 0,
            y_min: 0,
            x_max: 100,
            y_max: 150,
            normalized: { x_min: 0, y_min: 0, x_max: 1, y_max: 1 },
          },
          lines_count: 15,
          ayahs_count: 0,
          markers_count: 0,
          headers_count: 0,
          headers: [],
          ayahs: [],
        },
      ],
      surahAyahMap: {},
      pageSummaries: [],
      remotePointers: {
        '1': { url: 'https://example.com/pngs/page0004.png', sha256: sha256Hex(p1Bytes) },
        '2': { url: 'https://example.com/pngs/page0005.png', sha256: sha256Hex(p2Bytes) },
      },
    });

    const mushaf = await mushafRepo.create({
      slug: manifest.slug,
      schemaVersion: manifest.schemaVersion,
      title: manifest.title,
      riwayah: manifest.riwayah,
      numberingScheme: manifest.numberingScheme,
      pageCount: manifest.pageCount,
      standardLinesPerPage: 15,
      defaultDimensions: manifest.defaultDimensions,
      pagesDelivery: 'remote',
      release: manifest.release,
      spreadParity: 'odd_right_even_left',
      isPageAyahAligned: true,
      hasCoverImage: false,
    });

    let fetchCalls = 0;
    const mockFetch = (async () => {
      fetchCalls++;
      return new Response(releaseZipBytes, {
        status: 200,
        headers: { 'content-length': String(releaseZipBytes.byteLength) },
      });
    }) as unknown as typeof fetch;

    const downloader = new MushafReleaseDownloader(
      mushafRepo,
      packageStore,
      diskCache,
      deckRepo,
      cardRepo,
      reviewRepo,
      bookmarkRepo,
      tmpDataDir,
      mockFetch
    );
    const provider = new FileSystemMushafAssetProvider(mushafRepo, tmpDataDir, {
      settingsRepo,
      diskCache,
      packageStore,
      fetcher: mockFetch,
    });

    // Before download -> redirects to remote URL
    const beforeImg = await provider.resolvePageImage(mushaf.id, 1);
    expect(beforeImg.kind).toBe('redirect');

    const completionPromise = new Promise<void>((resolve, reject) => {
      const unsub = downloader.subscribe(mushaf.id, (p) => {
        if (p.phase === 'complete') {
          unsub();
          resolve();
        } else if (p.phase === 'error') {
          unsub();
          reject(new Error(p.errorMessage));
        }
      });
    });

    await downloader.startDownload(mushaf.id);
    await completionPromise;
    expect(fetchCalls).toBe(1);

    const updated = await mushafRepo.findById(mushaf.id);
    expect(updated?.localPagesStatus).toBe('complete');
    expect(updated?.localPagesCount).toBe(2);

    // Local-first page fetch after download
    const payload1 = await provider.getPagePayload(mushaf.id, 1);
    expect(payload1.imageUrl).toBe(`/api/mushafs/${mushaf.id}/pages/1/image`);
    const resolved1 = await provider.resolvePageImage(mushaf.id, 1);
    expect(resolved1.kind).toBe('file');
    expect(fetchCalls).toBe(1); // No network fetch needed

    // Delete offline pages keeps Mushaf & remote-urls.json intact
    await downloader.deleteDownloadedPages(mushaf.id);
    const afterDeletePages = await mushafRepo.findById(mushaf.id);
    expect(afterDeletePages?.localPagesStatus).toBe('none');
    const afterImg = await provider.resolvePageImage(mushaf.id, 1);
    expect(afterImg.kind).toBe('redirect');

    // Guard deletion when a deck references the Mushaf
    await deckRepo.create({
      title: 'ورد اختبار',
      category: 'quran',
      mushafId: mushaf.id,
      partitioningStrategy: 'thumun',
      partitioningConfig: { strategy: 'thumun' },
      dailyNewLimit: 2,
      tagIds: [],
      totalCards: 0,
    });
    await expect(downloader.deleteMushaf(mushaf.id)).rejects.toThrowError(ValidationError);

    // Cascade delete succeeds
    const deletedRes = await downloader.deleteMushaf(mushaf.id, { forceCascade: true });
    expect(deletedRes.deleted).toBe(true);
    expect(deletedRes.deletedDecksCount).toBe(1);
    expect(await mushafRepo.findById(mushaf.id)).toBeNull();
  });

  it('persists themeMode in settings and searches Arabic Quran text across Mushaf schemes', async () => {
    const db = createSegmonInstance(path.join(tmpDataDir, 'db'));
    const settingsRepo = new SegmonSettingsRepository(db);
    const mushafRepo = new SegmonMushafRepository(db);
    const packageStore = new FileSystemMushafPackageStore(tmpDataDir);
    const refService = new StaticQuranReferenceService(mushafRepo, tmpDataDir, packageStore);
    await refService.ensureInitialized();

    const initialSettings = await settingsRepo.get();
    expect(initialSettings.themeMode).toBe('light');
    const darkSettings = await settingsRepo.save({ themeMode: 'dark' });
    expect(darkSettings.themeMode).toBe('dark');

    // Create minimal Mushaf index with 1:1 and 2:255
    await packageStore.writePackage({
      slug: 'search-test-mushaf',
      manifest: migrateMushafManifest({
        schemaVersion: '1.0',
        slug: 'search-test-mushaf',
        title: 'مصحف البحث',
        riwayah: 'hafs_asim',
        numberingScheme: 'kufi',
        pageCount: 604,
        pagesDelivery: 'remote',
      }),
      enrichedPages: [],
      surahAyahMap: {
        '1:1': [{ canonicalPage: 1, ayahIndexOnPage: 0, lineLengthUnits: 1, hasThumunMarker: false }],
        '2:255': [
          { canonicalPage: 42, ayahIndexOnPage: 0, lineLengthUnits: 4, hasThumunMarker: false },
        ],
      },
      pageSummaries: [],
      remotePointers: {},
    });

    const mushaf = await mushafRepo.create({
      slug: 'search-test-mushaf',
      title: 'مصحف البحث',
      riwayah: 'hafs_asim',
      numberingScheme: 'kufi',
      pageCount: 604,
      standardLinesPerPage: 15,
      defaultDimensions: { width: 1380, height: 2200 },
      pagesDelivery: 'remote',
      spreadParity: 'odd_right_even_left',
      isPageAyahAligned: true,
      hasCoverImage: false,
    });

    const kursiSearch = await refService.searchInMushaf(
      mushaf.id,
      'الله لا اله الا هو الحي القيوم'
    );
    expect(kursiSearch.results.some((r) => r.surah === 2 && r.ayah === 255 && r.canonicalPage === 42)).toBe(
      true
    );

    const refSearch = await refService.searchInMushaf(mushaf.id, '2:255');
    expect(refSearch.results[0]).toMatchObject({
      matchType: 'reference',
      surah: 2,
      ayah: 255,
      canonicalPage: 42,
    });

    const pageSearch = await refService.searchInMushaf(mushaf.id, '42');
    expect(pageSearch.results[0]).toMatchObject({
      matchType: 'page',
      canonicalPage: 42,
    });
  });
});
