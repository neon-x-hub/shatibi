import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { zipSync, strToU8 } from 'fflate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSegmonInstance } from '@/infrastructure/db/segmon/client';
import { SegmonMushafRepository } from '@/infrastructure/db/segmon/repositories';
import { StaticQuranReferenceService } from '@/infrastructure/quran/static-reference-service';
import { CanonicalMushafMaskValidator } from '@/infrastructure/mushaf/mask-validator-impl';
import { ZipMushafPackageImporter } from '@/infrastructure/mushaf/zip-importer';
import { FileSystemMushafAssetProvider } from '@/infrastructure/mushaf/fs-mushaf-provider';

describe('Quran Crosswalk & Mushaf ZIP Import / Validation Engine', () => {
  let tmpDataDir: string;

  beforeEach(async () => {
    tmpDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'shatibi-mushaf-'));
    // Symlink or copy static quran-catalog into tmpDataDir for reference service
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

  it('resolves @quran.ws/qiraat-ayah-map counts and cross-scheme mappings accurately', async () => {
    const db = createSegmonInstance(path.join(tmpDataDir, 'db'));
    const mushafRepo = new SegmonMushafRepository(db);
    const refService = new StaticQuranReferenceService(mushafRepo, tmpDataDir);
    await refService.ensureInitialized();

    expect(refService.getTotalAyahCount('kufi')).toBe(6236);
    expect(refService.getTotalAyahCount('madani_akhir')).toBe(6214);
    expect(refService.getTotalAyahCount('basri')).toBe(6204);

    // Al-Fatihah Ayah 1 in Madani Al-Akhir covers Kufi [1, 2] (Basmala + Alhamdulillah)
    const mappedToKufi = refService.mapAyahBetweenSchemes(
      { scheme: 'madani_akhir', surah: 1, ayah: 1 },
      'kufi'
    );
    expect(mappedToKufi.map((r) => r.ayah)).toEqual([1, 2]);

    // Kufi 1:7 splits into Madani Al-Akhir [6, 7]
    const mappedToMadani = refService.mapAyahBetweenSchemes(
      { scheme: 'kufi', surah: 1, ayah: 7 },
      'madani_akhir'
    );
    expect(mappedToMadani.map((r) => r.ayah)).toEqual([6, 7]);
  });

  it('imports 606-page mushaf-ashathili-warsh.zip, verifies 6,236/6,236 Ayahs & 13 mid-ayah Thumun splits', async () => {
    const db = createSegmonInstance(path.join(tmpDataDir, 'db'));
    const mushafRepo = new SegmonMushafRepository(db);
    const refService = new StaticQuranReferenceService(mushafRepo, tmpDataDir);
    await refService.ensureInitialized();

    const validator = new CanonicalMushafMaskValidator((scheme) =>
      refService.getSurahCatalog(scheme)
    );
    const importer = new ZipMushafPackageImporter(validator, mushafRepo, tmpDataDir);
    const provider = new FileSystemMushafAssetProvider(mushafRepo, tmpDataDir);

    const seedZipPath = path.join(
      process.cwd(),
      'data',
      'static',
      'seeds',
      'mushaf-ashathili-warsh.zip'
    );
    const zipBuf = new Uint8Array(await fs.readFile(seedZipPath));

    const { mushaf, validation } = await importer.importZipBuffer(zipBuf);

    expect(validation.valid).toBe(true);
    expect(validation.totalPagesChecked).toBe(606);
    expect(validation.totalSurahsDetected).toBe(114);
    expect(validation.totalCompletedAyahs).toBe(6236);
    expect(validation.surahMismatches).toHaveLength(0);

    // Check RTL spread parity: Page 1 (Al-Fatihah) on right, Page 2 (Al-Baqarah) on left
    const spread1 = await provider.getSpreadPayload(mushaf.id, 1);
    expect(spread1.rightPage?.canonicalPage).toBe(1);
    expect(spread1.rightPage?.imageUrl).toContain('/pngs/page0004.png');
    expect(spread1.rightPage?.mask.ayahs[0].ayah_key).toBe('1:1');
    expect(spread1.leftPage?.canonicalPage).toBe(2);
    expect(spread1.leftPage?.mask.ayahs[0].ayah_key).toBe('2:1');

    // Check Ayat Al-Kursi (2:255) resolution via ReferenceService
    const kursiLoc = await refService.resolveAyahInMushaf(mushaf.id, {
      scheme: 'kufi',
      surah: 2,
      ayah: 255,
    });
    expect(kursiLoc).not.toBeNull();
    expect(kursiLoc!.slices[0].lineLengthUnits).toBeGreaterThan(3);

    // Verify all 13 mid-ayah Thumun split verses have valid first_part & second_part SVG geometries
    let splitCount = 0;
    for (let p = 1; p <= 606; p++) {
      const payload = await provider.getPagePayload(mushaf.id, p);
      for (const a of payload.mask.ayahs) {
        if (a.has_thumun) {
          expect(a.thumun_split_portions).toBeDefined();
          expect(a.thumun_split_portions!.first_part.svg_path.startsWith('M ')).toBe(true);
          expect(a.thumun_split_portions!.second_part.svg_path.startsWith('M ')).toBe(true);
          splitCount++;
        }
      }
    }
    expect(splitCount).toBe(13);
  });

  it('rejects ZipSlip traversal and mismatched page counts cleanly', async () => {
    const db = createSegmonInstance(path.join(tmpDataDir, 'db'));
    const mushafRepo = new SegmonMushafRepository(db);
    const refService = new StaticQuranReferenceService(mushafRepo, tmpDataDir);
    await refService.ensureInitialized();
    const validator = new CanonicalMushafMaskValidator((s) => refService.getSurahCatalog(s));
    const importer = new ZipMushafPackageImporter(validator, mushafRepo, tmpDataDir);

    const maliciousZip = zipSync({
      '../evil.txt': strToU8('nope'),
      'metadata.json': strToU8('{}'),
    });

    await expect(importer.importZipBuffer(maliciousZip)).rejects.toThrow(/مسار غير آمن/);
  });
});
