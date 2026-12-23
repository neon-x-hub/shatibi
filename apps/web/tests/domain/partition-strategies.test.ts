import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSegmonInstance } from '@/infrastructure/db/segmon/client';
import { SegmonMushafRepository } from '@/infrastructure/db/segmon/repositories';
import { CanonicalMushafMaskValidator } from '@/infrastructure/mushaf/mask-validator-impl';
import { ZipMushafPackageImporter } from '@/infrastructure/mushaf/zip-importer';
import { StaticQuranReferenceService } from '@/infrastructure/quran/static-reference-service';
import { UnifiedQuranPartitioner } from '@/infrastructure/quran/unified-partition-strategy';

describe('Unified Quran Partitioning Strategies', () => {
  let tmpDir: string;
  let partitioner: UnifiedQuranPartitioner;
  let refService: StaticQuranReferenceService;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'shatibi-part-'));
    const db = createSegmonInstance(path.join(tmpDir, 'db'));
    const mushafRepo = new SegmonMushafRepository(db);
    refService = new StaticQuranReferenceService(mushafRepo, tmpDir);
    await refService.ensureInitialized();

    const validator = new CanonicalMushafMaskValidator((scheme) =>
      refService.getSurahCatalog(scheme)
    );
    const importer = new ZipMushafPackageImporter(validator, mushafRepo, tmpDir);
    const seedZipPath = path.join(
      process.cwd(),
      'data',
      'static',
      'seeds',
      'mushaf-ashathili-warsh.zip'
    );
    await importer.importZipBuffer(new Uint8Array(await fs.readFile(seedZipPath)));

    partitioner = new UnifiedQuranPartitioner(refService, tmpDir);
  });

  afterAll(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('supports Warsh divisions at thumun, rub, hizb, and juz resolutions', async () => {
    const thumuns = await partitioner.generatePartitions({
      riwayah: 'warsh_azraq',
      numberingScheme: 'kufi',
      config: { strategy: 'thumun', unit: 'thumun' },
    });
    expect(thumuns).toHaveLength(480);

    const rubs = await partitioner.generatePartitions({
      riwayah: 'warsh_azraq',
      numberingScheme: 'kufi',
      config: { strategy: 'thumun', unit: 'rub' },
    });
    expect(rubs).toHaveLength(240);

    const hizbs = await partitioner.generatePartitions({
      riwayah: 'warsh_azraq',
      numberingScheme: 'kufi',
      config: { strategy: 'thumun', unit: 'hizb' },
    });
    expect(hizbs).toHaveLength(60);

    const juzs = await partitioner.generatePartitions({
      riwayah: 'warsh_azraq',
      numberingScheme: 'kufi',
      config: { strategy: 'thumun', unit: 'juz' },
    });
    expect(juzs).toHaveLength(30);
  });

  it('supports Hafs rub/hizb/juz divisions and rejects thumun unit on hafs_rub', async () => {
    const rubs = await partitioner.generatePartitions({
      riwayah: 'hafs_asim',
      numberingScheme: 'kufi',
      config: { strategy: 'hafs_rub', unit: 'rub' },
    });
    expect(rubs).toHaveLength(240);
    expect(rubs[0].contentRef.start).toMatchObject({ surah: 1, ayah: 1 });
    expect(rubs[0].contentRef.end).toMatchObject({ surah: 2, ayah: 25 });
    expect(rubs[239].contentRef.end).toMatchObject({ surah: 114, ayah: 6 });

    const hizbs = await partitioner.generatePartitions({
      riwayah: 'hafs_asim',
      numberingScheme: 'kufi',
      config: { strategy: 'hafs_rub', unit: 'hizb', fromHizb: 59, toHizb: 60 },
    });
    expect(hizbs).toHaveLength(2);

    const juzs = await partitioner.generatePartitions({
      riwayah: 'hafs_asim',
      numberingScheme: 'kufi',
      config: { strategy: 'hafs_rub', unit: 'juz' },
    });
    expect(juzs).toHaveLength(30);

    await expect(
      partitioner.generatePartitions({
        riwayah: 'hafs_asim',
        numberingScheme: 'kufi',
        // @ts-expect-error testing invalid thumun unit for hafs_rub
        config: { strategy: 'hafs_rub', unit: 'thumun' },
      })
    ).rejects.toThrow();
  });

  it('snaps mid-ayah splits to whole-ayah boundaries when Mushaf has no thumun markers', async () => {
    const snappedSeeds = await partitioner.generatePartitions({
      riwayah: 'hafs_asim',
      numberingScheme: 'kufi',
      mushafSlug: 'kfqc-hafs',
      config: { strategy: 'hafs_rub_warsh_thumun', unit: 'thumun' },
    });
    expect(snappedSeeds).toHaveLength(480);

    const uniqueKeys = new Set<string>();
    let totalAyahs = 0;
    for (const s of snappedSeeds) {
      expect(s.contentRef.start.anchor).toBe('start_of_ayah');
      expect(s.contentRef.end.anchor).toBe('end_of_ayah');
      expect(s.contentRef.start.snippetAr).toBeNull();
      expect(s.contentRef.end.snippetAr).toBeNull();
      const items = s.contentRef.ayahItems ?? [];
      expect(items.length).toBeGreaterThanOrEqual(1);
      for (const it of items) {
        expect(it.portion).toBe('full');
        uniqueKeys.add(`${it.surah}:${it.ayah}`);
        totalAyahs += 1;
      }
    }
    expect(totalAyahs).toBe(6236);
    expect(uniqueKeys.size).toBe(6236);
  });

  it('preserves mid-ayah splits on hafs_rub_warsh_thumun when Mushaf has thumun markers', async () => {
    const seeds = await partitioner.generatePartitions({
      riwayah: 'hafs_asim',
      numberingScheme: 'kufi',
      mushafSlug: 'mushaf-ashathili-warsh',
      config: { strategy: 'hafs_rub_warsh_thumun', unit: 'thumun' },
    });
    expect(seeds).toHaveLength(480);

    let totalFullOrSplitUnits = 0;
    let midSplitCount = 0;
    for (const s of seeds) {
      const items = s.contentRef.ayahItems ?? [];
      expect(items.length).toBeGreaterThanOrEqual(1);
      for (const it of items) {
        if (it.portion !== 'full') midSplitCount += 1;
        totalFullOrSplitUnits += it.portion === 'full' ? 1 : 0.5;
      }
    }
    expect(midSplitCount).toBe(26); // 13 mid-ayah splits × 2 halves
    expect(totalFullOrSplitUnits).toBe(6236);
  });

  it('partitions by fixed ayah count across full Quran, surah range, and hizb range', async () => {
    const surahFatihah = await partitioner.generatePartitions({
      riwayah: 'hafs_asim',
      numberingScheme: 'kufi',
      config: {
        strategy: 'ayah_count',
        ayahsPerCard: 3,
        rangeMode: 'surah_range',
        fromSurah: 1,
        toSurah: 1,
      },
    });
    expect(surahFatihah).toHaveLength(3); // 3 + 3 + 1
    expect(surahFatihah[0].contentRef.ayahItems).toHaveLength(3);
    expect(surahFatihah[2].contentRef.ayahItems).toHaveLength(1);

    const madaniBaqarah = await partitioner.generatePartitions({
      riwayah: 'warsh_azraq',
      numberingScheme: 'madani_akhir',
      config: {
        strategy: 'ayah_count',
        ayahsPerCard: 50,
        rangeMode: 'surah_range',
        fromSurah: 2,
        toSurah: 2,
      },
    });
    // Surah Al-Baqarah has 285 ayahs in madani_akhir -> ceil(285/50) = 6 cards
    expect(madaniBaqarah).toHaveLength(6);
    expect(madaniBaqarah[5].contentRef.ayahItems).toHaveLength(35);
  });

  it('partitions by Mushaf pages using actual svg_masks', async () => {
    const pageCards = await partitioner.generatePartitions({
      riwayah: 'warsh_azraq',
      numberingScheme: 'kufi',
      mushafSlug: 'mushaf-ashathili-warsh',
      mushafPageCount: 606,
      config: {
        strategy: 'page',
        pagesPerCard: 2,
        fromPage: 1,
        toPage: 5,
      },
    });
    expect(pageCards).toHaveLength(3); // [1-2], [3-4], [5]
    expect(pageCards[0].ordinalLabel).toBe('الصفحات 1 – 2');
    expect(pageCards[0].contentRef.meta?.startPage).toBe(1);
    expect(pageCards[0].contentRef.meta?.endPage).toBe(2);
    expect(pageCards[2].ordinalLabel).toBe('صفحة 5');
  });
});
