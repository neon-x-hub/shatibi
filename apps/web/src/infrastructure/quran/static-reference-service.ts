import fs from 'fs/promises';
import path from 'path';
import {
  AyahNumberingScheme,
  MushafAyahLocation,
  QualifiedAyahRef,
  QuranRangeRef,
} from '@/domain/quran/types';
import { QuranReferenceService, SurahMetadata } from '@/domain/quran/reference-service';
import { MushafRepository } from '@/domain/repositories';
import { MushafPackageStore } from '@/domain/storage/provider';
import { FileSystemMushafPackageStore } from '@/infrastructure/mushaf/fs-package-store';
import { resolveStaticAssetPath } from '@/infrastructure/storage/data-folder';

const SCHEME_TO_QURAN_WS: Record<AyahNumberingScheme, string> = {
  kufi: 'kufi',
  madani_akhir: 'madani-last',
  madani_awwal: 'madani-first',
  makki: 'makki',
  basri: 'basri',
  shami: 'dimashqi',
};

interface RawQuranJsonSurah {
  id: number;
  name: string;
  transliteration: string;
  type: string;
  total_verses: number;
  verses: Array<{ id: number; text: string }>;
}

interface ForwardMapFile {
  surahs: Record<
    string,
    {
      ayahs: Record<
        string,
        {
          target_ayah: number;
          splits_into?: number[];
        }
      >;
    }
  >;
}

interface ReverseMapFile {
  surahs: Record<
    string,
    {
      ayahs: Record<
        string,
        {
          hafs_ayah: number;
          hafs_ayahs?: number[];
        }
      >;
    }
  >;
}

export class StaticQuranReferenceService implements QuranReferenceService {
  private surahCountsCache = new Map<AyahNumberingScheme, Record<string, number>>();
  private kufiTextCache: RawQuranJsonSurah[] | null = null;
  private toKufiCache = new Map<AyahNumberingScheme, ReverseMapFile>();
  private fromKufiCache = new Map<AyahNumberingScheme, ForwardMapFile>();
  private mushafMapCache = new Map<string, Record<string, MushafAyahLocation['slices']>>();

  private initialized = false;
  private readonly packageStore: MushafPackageStore;

  constructor(
    private readonly mushafRepo: MushafRepository,
    private readonly dataRoot: string = path.join(process.cwd(), 'data'),
    packageStore?: MushafPackageStore
  ) {
    this.packageStore = packageStore ?? new FileSystemMushafPackageStore(this.dataRoot);
  }

  async ensureInitialized(): Promise<void> {
    if (this.initialized) return;

    const quranWsRoot = path.join(
      process.cwd(),
      'node_modules',
      '@quran.ws',
      'qiraat-ayah-map',
      'dist'
    );

    const schemes: AyahNumberingScheme[] = [
      'kufi',
      'madani_akhir',
      'madani_awwal',
      'makki',
      'basri',
      'shami',
    ];

    for (const scheme of schemes) {
      const wsName = SCHEME_TO_QURAN_WS[scheme];
      const countFile = path.join(quranWsRoot, 'surah-counts', `${wsName}.json`);
      const countData = JSON.parse(await fs.readFile(countFile, 'utf8')) as {
        surahs: Record<string, number>;
      };
      this.surahCountsCache.set(scheme, countData.surahs);

      if (scheme !== 'kufi') {
        const revPath = path.join(
          quranWsRoot,
          'mappings',
          'by-counting-system',
          `${wsName}-to-kufi.json`
        );
        const fwdPath = path.join(
          quranWsRoot,
          'mappings',
          'by-counting-system',
          `kufi-to-${wsName}.json`
        );
        this.toKufiCache.set(scheme, JSON.parse(await fs.readFile(revPath, 'utf8')));
        this.fromKufiCache.set(scheme, JSON.parse(await fs.readFile(fwdPath, 'utf8')));
      }
    }

    const kufiTextPath = await resolveStaticAssetPath(
      this.dataRoot,
      'quran-catalog',
      'quran_kufi.json'
    );
    this.kufiTextCache = JSON.parse(await fs.readFile(kufiTextPath, 'utf8'));
    this.initialized = true;
  }

  getSurahCatalog(scheme: AyahNumberingScheme): SurahMetadata[] {
    const counts = this.surahCountsCache.get(scheme);
    if (!counts || !this.kufiTextCache) {
      throw new Error('StaticQuranReferenceService not initialized. Call ensureInitialized() first.');
    }

    return this.kufiTextCache.map((s) => ({
      number: s.id,
      nameAr: s.name,
      nameEn: s.transliteration,
      ayahCount: counts[String(s.id)] ?? s.total_verses,
      hasBasmalaHeader: s.id !== 9 && !(scheme === 'kufi' && s.id === 1),
    }));
  }

  getTotalAyahCount(scheme: AyahNumberingScheme): number {
    const catalog = this.getSurahCatalog(scheme);
    return catalog.reduce((acc, s) => acc + s.ayahCount, 0);
  }

  isValidAyah(ref: QualifiedAyahRef): boolean {
    const counts = this.surahCountsCache.get(ref.scheme);
    if (!counts) return false;
    const max = counts[String(ref.surah)];
    if (!max) return false;
    return Number.isInteger(ref.ayah) && ref.ayah >= 1 && ref.ayah <= max;
  }

  async getAyahTextKufi(surah: number, ayah: number): Promise<string | null> {
    await this.ensureInitialized();
    const s = this.kufiTextCache?.[surah - 1];
    if (!s) return null;
    return s.verses[ayah - 1]?.text ?? null;
  }

  mapAyahBetweenSchemes(
    source: QualifiedAyahRef,
    targetScheme: AyahNumberingScheme
  ): QualifiedAyahRef[] {
    if (source.scheme === targetScheme) {
      return [{ ...source }];
    }

    // Step 1: source -> kufi
    let kufiAyahs: number[] = [source.ayah];
    if (source.scheme !== 'kufi') {
      const rev = this.toKufiCache.get(source.scheme);
      const entry = rev?.surahs[String(source.surah)]?.ayahs[String(source.ayah)];
      if (entry) {
        kufiAyahs = entry.hafs_ayahs && entry.hafs_ayahs.length > 0 ? entry.hafs_ayahs : [entry.hafs_ayah];
      }
    }

    if (targetScheme === 'kufi') {
      return Array.from(new Set(kufiAyahs))
        .sort((a, b) => a - b)
        .map((ayah) => ({ scheme: 'kufi', surah: source.surah, ayah }));
    }

    // Step 2: kufi -> targetScheme
    const fwd = this.fromKufiCache.get(targetScheme);
    const targetSet = new Set<number>();
    for (const kAyah of kufiAyahs) {
      const entry = fwd?.surahs[String(source.surah)]?.ayahs[String(kAyah)];
      if (entry) {
        if (entry.splits_into && entry.splits_into.length > 0) {
          for (const t of entry.splits_into) targetSet.add(t);
        } else {
          targetSet.add(entry.target_ayah);
        }
      } else {
        targetSet.add(kAyah);
      }
    }

    return Array.from(targetSet)
      .sort((a, b) => a - b)
      .map((ayah) => ({ scheme: targetScheme, surah: source.surah, ayah }));
  }

  expandRange(range: QuranRangeRef): QualifiedAyahRef[] {
    if (range.ayahItems && range.ayahItems.length > 0) {
      return range.ayahItems.map((item) => ({
        scheme: range.scheme,
        surah: item.surah,
        ayah: item.ayah,
      }));
    }

    const catalog = this.getSurahCatalog(range.scheme);
    const results: QualifiedAyahRef[] = [];

    for (let s = range.start.surah; s <= range.end.surah; s++) {
      const surahMeta = catalog[s - 1];
      if (!surahMeta) continue;
      const startAyah = s === range.start.surah ? range.start.ayah : 1;
      const endAyah = s === range.end.surah ? range.end.ayah : surahMeta.ayahCount;
      for (let a = startAyah; a <= endAyah; a++) {
        results.push({ scheme: range.scheme, surah: s, ayah: a });
      }
    }
    return results;
  }

  private async getMushafLookup(
    mushafId: string
  ): Promise<{ slug: string; scheme: AyahNumberingScheme; map: Record<string, MushafAyahLocation['slices']> } | null> {
    await this.ensureInitialized();
    const record = await this.mushafRepo.findById(mushafId);
    if (!record) return null;

    let map = this.mushafMapCache.get(record.slug);
    if (!map) {
      map = await this.packageStore.getSurahAyahMap(record.slug);
      this.mushafMapCache.set(record.slug, map);
    }

    return { slug: record.slug, scheme: record.numberingScheme, map };
  }

  async resolveAyahInMushaf(
    mushafId: string,
    ref: QualifiedAyahRef
  ): Promise<MushafAyahLocation | null> {
    const info = await this.getMushafLookup(mushafId);
    if (!info) return null;

    const mapped = this.mapAyahBetweenSchemes(ref, info.scheme);
    const target = mapped[0];
    if (!target) return null;

    const slices = info.map[`${target.surah}:${target.ayah}`];
    if (!slices || slices.length === 0) return null;

    return {
      mushafId,
      surah: target.surah,
      ayah: target.ayah,
      slices,
    };
  }

  async resolveRangeInMushaf(
    mushafId: string,
    range: QuranRangeRef
  ): Promise<{
    startPage: number;
    endPage: number;
    ayahLocations: MushafAyahLocation[];
  }> {
    await this.ensureInitialized();
    const refs = this.expandRange(range);
    const ayahLocations: MushafAyahLocation[] = [];
    let minPage = Infinity;
    let maxPage = 1;

    for (const r of refs) {
      const loc = await this.resolveAyahInMushaf(mushafId, r);
      if (loc) {
        ayahLocations.push(loc);
        for (const sl of loc.slices) {
          if (sl.canonicalPage < minPage) minPage = sl.canonicalPage;
          if (sl.canonicalPage > maxPage) maxPage = sl.canonicalPage;
        }
      }
    }

    if (!Number.isFinite(minPage)) minPage = 1;

    return {
      startPage: minPage,
      endPage: maxPage,
      ayahLocations,
    };
  }
}
