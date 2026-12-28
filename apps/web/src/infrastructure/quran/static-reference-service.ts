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

export interface MushafSearchResult {
  matchType: 'page' | 'reference' | 'surah' | 'ayah';
  surah: number;
  ayah: number;
  surahNameAr: string;
  canonicalPage: number;
  textAr: string;
}

const ARABIC_DIACRITICS_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

export function normalizeArabicForSearch(input: string): string {
  return input
    .replace(ARABIC_DIACRITICS_RE, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\u0621-\u064A0-9\s:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface SearchIndexEntry {
  kufiSurah: number;
  kufiAyah: number;
  surahNameAr: string;
  surahNameNorm: string;
  textAr: string;
  textNorm: string;
}

export class StaticQuranReferenceService implements QuranReferenceService {
  private surahCountsCache = new Map<AyahNumberingScheme, Record<string, number>>();
  private kufiTextCache: RawQuranJsonSurah[] | null = null;
  private searchIndexCache: SearchIndexEntry[] | null = null;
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

  private async ensureSearchIndex(): Promise<SearchIndexEntry[]> {
    await this.ensureInitialized();
    if (this.searchIndexCache) return this.searchIndexCache;

    const entries: SearchIndexEntry[] = [];
    for (const surah of this.kufiTextCache ?? []) {
      const surahNameNorm = normalizeArabicForSearch(surah.name);
      for (const verse of surah.verses) {
        entries.push({
          kufiSurah: surah.id,
          kufiAyah: verse.id,
          surahNameAr: surah.name,
          surahNameNorm,
          textAr: verse.text,
          textNorm: normalizeArabicForSearch(verse.text),
        });
      }
    }
    this.searchIndexCache = entries;
    return entries;
  }

  async searchInMushaf(
    mushafId: string,
    rawQuery: string,
    limit = 30
  ): Promise<{ results: MushafSearchResult[]; totalMatches: number }> {
    const trimmed = rawQuery.trim();
    if (!trimmed) return { results: [], totalMatches: 0 };

    const mushaf = await this.mushafRepo.findById(mushafId);
    if (!mushaf) return { results: [], totalMatches: 0 };

    const index = await this.ensureSearchIndex();
    const results: MushafSearchResult[] = [];
    const seenKeys = new Set<string>();
    const maxResults = Math.max(1, Math.min(50, limit));

    const pushResolved = async (
      matchType: MushafSearchResult['matchType'],
      kufiSurah: number,
      kufiAyah: number,
      surahNameAr: string,
      textAr: string
    ) => {
      const loc = await this.resolveAyahInMushaf(mushafId, {
        scheme: 'kufi',
        surah: kufiSurah,
        ayah: kufiAyah,
      });
      if (!loc || loc.slices.length === 0) return;
      const dedupKey = `${matchType}:${loc.surah}:${loc.ayah}:${loc.slices[0].canonicalPage}`;
      if (seenKeys.has(dedupKey)) return;
      seenKeys.add(dedupKey);
      results.push({
        matchType,
        surah: loc.surah,
        ayah: loc.ayah,
        surahNameAr,
        canonicalPage: loc.slices[0].canonicalPage,
        textAr,
      });
    };

    // 1. Page number query e.g. "250" or "ص 250"
    const pageMatch = /^(?:ص|صفحة)?\s*(\d{1,3})$/.exec(trimmed);
    if (pageMatch) {
      const pageNum = Number(pageMatch[1]);
      if (pageNum >= 1 && pageNum <= mushaf.pageCount) {
        results.push({
          matchType: 'page',
          surah: 0,
          ayah: 0,
          surahNameAr: `صفحة ${pageNum}`,
          canonicalPage: pageNum,
          textAr: `الانتقال مباشرةً إلى الصفحة ${pageNum} من ${mushaf.pageCount}`,
        });
      }
    }

    // 2. Direct numeric reference "2:255"
    const refMatch = /^(\d{1,3})\s*[:：]\s*(\d{1,3})$/.exec(trimmed);
    if (refMatch) {
      const sNum = Number(refMatch[1]);
      const aNum = Number(refMatch[2]);
      const surahData = this.kufiTextCache?.[sNum - 1];
      const verseText = surahData?.verses[aNum - 1]?.text;
      if (surahData && verseText) {
        await pushResolved('reference', sNum, aNum, surahData.name, verseText);
      }
    }

    const normQuery = normalizeArabicForSearch(trimmed);
    if (!normQuery) {
      return { results: results.slice(0, maxResults), totalMatches: results.length };
    }

    // 3. "<SurahName> <AyahNum>" e.g. "البقرة 255"
    const surahAyahMatch = /^(.+?)\s+(\d{1,3})$/.exec(normQuery);
    if (surahAyahMatch) {
      const sQuery = surahAyahMatch[1].replace(/^سوره\s+/, '').trim();
      const aNum = Number(surahAyahMatch[2]);
      if (sQuery.length >= 2) {
        for (const s of this.kufiTextCache ?? []) {
          const sNorm = normalizeArabicForSearch(s.name);
          if (sNorm === sQuery || sNorm.includes(sQuery)) {
            const verseText = s.verses[aNum - 1]?.text;
            if (verseText) {
              await pushResolved('reference', s.id, aNum, s.name, verseText);
            }
          }
        }
      }
    }

    // 4. Surah name jump
    const cleanSurahQuery = normQuery.replace(/^سوره\s+/, '').trim();
    if (cleanSurahQuery.length >= 2) {
      for (const s of this.kufiTextCache ?? []) {
        const sNorm = normalizeArabicForSearch(s.name);
        if (sNorm.includes(cleanSurahQuery)) {
          await pushResolved('surah', s.id, 1, s.name, s.verses[0]?.text ?? '');
          if (results.length >= maxResults) break;
        }
      }
    }

    // 5. Ayah text search (exact phrase ranked ahead of multi-token match)
    const tokens = normQuery.split(' ').filter((t) => t.length > 0);
    if (tokens.length > 0 && normQuery.length >= 2) {
      const scored: Array<{ score: number; entry: SearchIndexEntry }> = [];
      for (const entry of index) {
        if (entry.textNorm.includes(normQuery)) {
          scored.push({ score: 2, entry });
        } else if (tokens.length > 1 && tokens.every((tok) => entry.textNorm.includes(tok))) {
          scored.push({ score: 1, entry });
        }
      }
      scored.sort((a, b) => b.score - a.score || a.entry.kufiSurah - b.entry.kufiSurah || a.entry.kufiAyah - b.entry.kufiAyah);

      const totalMatches = results.length + scored.length;
      for (const item of scored) {
        if (results.length >= maxResults) break;
        await pushResolved(
          'ayah',
          item.entry.kufiSurah,
          item.entry.kufiAyah,
          item.entry.surahNameAr,
          item.entry.textAr
        );
      }
      return { results: results.slice(0, maxResults), totalMatches };
    }

    return { results: results.slice(0, maxResults), totalMatches: results.length };
  }
}
