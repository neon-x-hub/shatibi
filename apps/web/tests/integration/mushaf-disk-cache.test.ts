import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSegmonInstance } from '@/infrastructure/db/segmon/client';
import {
  SegmonMushafRepository,
  SegmonSettingsRepository,
} from '@/infrastructure/db/segmon/repositories';
import { MushafPageDiskCache } from '@/infrastructure/mushaf/disk-cache';
import { FileSystemMushafAssetProvider } from '@/infrastructure/mushaf/fs-mushaf-provider';

describe('MushafPageDiskCache & FileSystemMushafAssetProvider Caching', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'shatibi-disk-cache-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('caches items on disk, updates LRU order on hit, evicts oldest items above threshold, and clears', async () => {
    const cache = new MushafPageDiskCache(tmpDir);
    const p1 = new Uint8Array(60).fill(1);
    const p2 = new Uint8Array(60).fill(2);
    const p3 = new Uint8Array(60).fill(3);

    // Threshold: 130 bytes (fits 2 x 60B = 120B, but 3 x 60B = 180B triggers eviction)
    await cache.put('m:1', 'm/0001.svg', 'image/svg+xml', p1, 130);
    await cache.put('m:2', 'm/0002.svg', 'image/svg+xml', p2, 130);

    let stats = await cache.getStats();
    expect(stats.itemCount).toBe(2);
    expect(stats.totalSizeBytes).toBe(120);

    // Access m:1 so m:2 becomes the oldest item
    const hit1 = await cache.get('m:1');
    expect(hit1?.contentType).toBe('image/svg+xml');
    expect(hit1?.bytes).toEqual(p1);

    // Insert m:3 -> exceeds 130B, so m:2 should be evicted while m:1 and m:3 remain
    await cache.put('m:3', 'm/0003.svg', 'image/svg+xml', p3, 130);

    stats = await cache.getStats();
    expect(stats.itemCount).toBe(2);
    expect(stats.totalSizeBytes).toBe(120);
    expect(await cache.get('m:2')).toBeNull();
    expect((await cache.get('m:1'))?.bytes).toEqual(p1);
    expect((await cache.get('m:3'))?.bytes).toEqual(p3);

    // Re-load from disk index in a fresh instance to verify persistence
    const reloadedCache = new MushafPageDiskCache(tmpDir);
    const reloadedStats = await reloadedCache.getStats();
    expect(reloadedStats.itemCount).toBe(2);
    expect(reloadedStats.totalSizeBytes).toBe(120);

    // Lower threshold via enforceLimit -> evicts oldest (m:1) leaving only m:3
    const enforceRes = await reloadedCache.enforceLimit(70);
    expect(enforceRes.evictedCount).toBe(1);
    expect(enforceRes.itemCount).toBe(1);
    expect(await reloadedCache.get('m:1')).toBeNull();
    expect((await reloadedCache.get('m:3'))?.bytes).toEqual(p3);

    // Clear removes everything
    const cleared = await reloadedCache.clear();
    expect(cleared).toEqual({ itemCount: 0, totalSizeBytes: 0 });
  });

  it('routes remote pages through local image endpoint & caches on request only when capped mode is enabled', async () => {
    const db = createSegmonInstance(path.join(tmpDir, 'db'));
    const mushafRepo = new SegmonMushafRepository(db);
    const settingsRepo = new SegmonSettingsRepository(db);
    const diskCache = new MushafPageDiskCache(tmpDir);

    const mushaf = await mushafRepo.create({
      slug: 'test-remote-mushaf',
      title: 'مصحف تجريبي',
      riwayah: 'hafs_asim',
      numberingScheme: 'kufi',
      pageCount: 2,
      standardLinesPerPage: 15,
      defaultDimensions: { width: 1000, height: 1500 },
      pagesDelivery: 'remote',
      spreadParity: 'odd_right_even_left',
      isPageAyahAligned: true,
      hasCoverImage: false,
    });

    const slugDir = path.join(tmpDir, 'mushafs', mushaf.slug);
    await fs.mkdir(path.join(slugDir, 'pages'), { recursive: true });
    await fs.mkdir(path.join(slugDir, 'svg_masks'), { recursive: true });
    await fs.writeFile(
      path.join(slugDir, 'pages', 'remote-urls.json'),
      JSON.stringify({
        '1': { url: 'https://example.test/001.svg' },
        '2': { url: 'https://example.test/002.svg' },
      })
    );
    for (const p of [1, 2]) {
      await fs.writeFile(
        path.join(slugDir, 'svg_masks', `${String(p).padStart(4, '0')}.json`),
        JSON.stringify({
          canonical_page_number: p,
          dimensions: { width: 1000, height: 1500 },
          ayahs: [],
        })
      );
    }

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = `<svg data-url="${url}"></svg>`;
      return new Response(body, {
        status: 200,
        headers: { 'Content-Type': 'image/svg+xml' },
      });
    });

    const provider = new FileSystemMushafAssetProvider(mushafRepo, tmpDir, {
      settingsRepo,
      diskCache,
      fetcher: fetchMock as unknown as typeof fetch,
    });

    // 1. Disabled by default: returns remote URL directly & redirects without caching
    const payloadDisabled = await provider.getPagePayload(mushaf.id, 1);
    expect(payloadDisabled.imageUrl).toBe('https://example.test/001.svg');
    const resolvedDisabled = await provider.resolvePageImage(mushaf.id, 1);
    expect(resolvedDisabled).toEqual({
      kind: 'redirect',
      redirectUrl: 'https://example.test/001.svg',
    });
    expect(fetchMock).not.toHaveBeenCalled();

    // 2. Enable capped disk caching
    await settingsRepo.save({ mushafCache: { mode: 'capped', maxSizeMb: 50 } });
    const payloadEnabled = await provider.getPagePayload(mushaf.id, 1);
    expect(payloadEnabled.imageUrl).toBe(`/api/mushafs/${mushaf.id}/pages/1/image`);

    // First request -> MISS, fetches once and stores on disk
    const missRes = await provider.resolvePageImage(mushaf.id, 1);
    expect(missRes.kind).toBe('cached');
    if (missRes.kind === 'cached') {
      expect(missRes.cacheStatus).toBe('MISS');
      expect(missRes.contentType).toBe('image/svg+xml');
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Second request -> HIT, serves from disk without hitting network
    const hitRes = await provider.resolvePageImage(mushaf.id, 1);
    expect(hitRes.kind).toBe('cached');
    if (hitRes.kind === 'cached') {
      expect(hitRes.cacheStatus).toBe('HIT');
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const stats = await diskCache.getStats();
    expect(stats.itemCount).toBe(1);
    expect(stats.totalSizeBytes).toBeGreaterThan(0);
  });
});
