import fs from 'fs/promises';
import path from 'path';
import { ValidationError } from '@/domain/common/errors';
import {
  AyahCountPartitionConfig,
  DivisionUnit,
  GeneratePartitionsParams,
  GeneratedCardSeed,
  HafsRubPartitionConfig,
  HafsRubWarshThumunPartitionConfig,
  PagePartitionConfig,
  PartitionConfig,
  PartitioningStrategy,
  ThumunPartitionConfig,
} from '@/domain/deck/partitioning';
import { MushafPackageStore } from '@/domain/storage/provider';
import { FileSystemMushafPackageStore } from '@/infrastructure/mushaf/fs-package-store';
import { resolveStaticAssetPath } from '@/infrastructure/storage/data-folder';
import { CanonicalMushafPageMask } from '@/domain/quran/mask-schema';
import { QuranReferenceService } from '@/domain/quran/reference-service';
import {
  AyahNumberingScheme,
  AyahPortion,
  QiraahRiwayah,
  QuranRangeAyahItem,
  QuranRangeRef,
} from '@/domain/quran/types';

interface RawWarshThumunEntry {
  thumun_number: number;
  juz_number: number;
  hizb_number: number;
  thumun_in_hizb: number;
  division_type: string;
  start: {
    surah_number: number;
    surah_name_ar: string;
    ayah_number: number;
    is_mid_ayah: boolean;
    mid_ayah_starts_with_ar: string | null;
  };
  end: {
    surah_number: number;
    surah_name_ar: string;
    ayah_number: number;
    is_mid_ayah: boolean;
    mid_ayah_ends_with_ar: string | null;
  };
  ayahs: Array<{
    surah_number: number;
    ayah_number: number;
    portion: AyahPortion;
  }>;
}

interface RawHafsQuarterEntry {
  quarter_number: number;
  juz_number: number;
  hizb_number: number;
  quarter_in_hizb: number;
  start: {
    surah_number: number;
    surah_name_ar: string;
    ayah_number: number;
  };
  end: {
    surah_number: number;
    surah_name_ar: string;
    ayah_number: number;
  };
  ayahs_count: number;
}

const THUMUN_ORDINAL_AR = [
  '',
  'الثمن الأول',
  'الثمن الثاني',
  'الثمن الثالث',
  'الثمن الرابع',
  'الثمن الخامس',
  'الثمن السادس',
  'الثمن السابع',
  'الثمن الثامن',
];

const RUB_ORDINAL_AR = ['', 'الربع الأول', 'الربع الثاني', 'الربع الثالث', 'الربع الرابع'];

function formatAyahCountAr(count: number): string {
  if (count === 1) return 'آية واحدة';
  if (count === 2) return 'آيتان';
  if (count <= 10) return `${count} آيات`;
  return `${count} آية`;
}

function mergeAdjacentAyahItems(items: QuranRangeAyahItem[]): QuranRangeAyahItem[] {
  const out: QuranRangeAyahItem[] = [];
  for (const item of items) {
    const prev = out[out.length - 1];
    if (prev && prev.surah === item.surah && prev.ayah === item.ayah) {
      if (
        (prev.portion === 'first_part' && item.portion === 'second_part') ||
        (prev.portion === 'second_part' && item.portion === 'first_part') ||
        item.portion === 'full'
      ) {
        prev.portion = 'full';
      }
    } else {
      out.push({ ...item });
    }
  }
  return out;
}

function validateHizbRange(fromHizb?: number, toHizb?: number): [number, number] {
  const from = fromHizb ?? 1;
  const to = toHizb ?? 60;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to > 60 || from > to) {
    throw new ValidationError(
      'INVALID_HIZB_RANGE',
      `نطاق الأحزاب غير صالح (${from}..${to}). يجب أن يكون بين ١ و ٦٠.`
    );
  }
  return [from, to];
}

export class UnifiedQuranPartitioner implements PartitioningStrategy<PartitionConfig> {
  public readonly id = 'thumun' as const;

  private warshThumunsCache: RawWarshThumunEntry[] | null = null;
  private hafsQuartersCache: RawHafsQuarterEntry[] | null = null;
  private readonly mushafThumunSupportCache = new Map<string, boolean>();
  private readonly packageStore: MushafPackageStore;

  constructor(
    private readonly refService: QuranReferenceService,
    private readonly dataRoot: string = path.join(process.cwd(), 'data'),
    packageStore?: MushafPackageStore
  ) {
    this.packageStore = packageStore ?? new FileSystemMushafPackageStore(this.dataRoot);
  }

  private async mushafHasThumunMarkers(mushafSlug?: string): Promise<boolean> {
    if (!mushafSlug) return false;
    const cached = this.mushafThumunSupportCache.get(mushafSlug);
    if (cached !== undefined) return cached;

    try {
      const summaries = await this.packageStore.getPageSummary(mushafSlug);
      const supported = Array.isArray(summaries) && summaries.some((p) => Boolean(p.hasThumun));
      this.mushafThumunSupportCache.set(mushafSlug, supported);
      return supported;
    } catch {
      this.mushafThumunSupportCache.set(mushafSlug, false);
      return false;
    }
  }

  private async shouldIncludeMidSplitAyahInFirstHalf(
    surahKufi: number,
    ayahKufi: number,
    midStartsWithAr: string | null
  ): Promise<boolean> {
    if (!midStartsWithAr) return false;
    const rawText = await this.refService.getAyahTextKufi(surahKufi, ayahKufi);
    if (!rawText) return false;

    const normalize = (s: string) =>
      s
        .replace(/[\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ى/g, 'ي')
        .trim();

    const normText = normalize(rawText);
    const words = normalize(midStartsWithAr).split(/\s+/).filter(Boolean);
    if (!normText || words.length === 0) return false;

    let pos = words.length >= 2 ? normText.indexOf(words.slice(0, 2).join(' ')) : -1;
    if (pos < 0) pos = normText.indexOf(words[0]);
    if (pos < 0) return false;

    return pos / normText.length >= 0.5;
  }

  private async loadWarshThumuns(): Promise<RawWarshThumunEntry[]> {
    if (!this.warshThumunsCache) {
      const p = await resolveStaticAssetPath(this.dataRoot, 'quran-catalog', 'warsh_thumuns.json');
      const parsed = JSON.parse(await fs.readFile(p, 'utf8')) as { thumuns: RawWarshThumunEntry[] };
      this.warshThumunsCache = parsed.thumuns;
    }
    return this.warshThumunsCache;
  }

  private async loadHafsQuarters(): Promise<RawHafsQuarterEntry[]> {
    if (!this.hafsQuartersCache) {
      const p = await resolveStaticAssetPath(this.dataRoot, 'quran-catalog', 'hafs_quarters.json');
      const parsed = JSON.parse(await fs.readFile(p, 'utf8')) as {
        quarters: RawHafsQuarterEntry[];
      };
      this.hafsQuartersCache = parsed.quarters;
    }
    return this.hafsQuartersCache;
  }

  validateConfig(config: PartitionConfig, context?: { mushafPageCount?: number }): void {
    switch (config.strategy) {
      case 'thumun': {
        const unit = config.unit ?? 'thumun';
        if (!['thumun', 'rub', 'hizb', 'juz'].includes(unit)) {
          throw new ValidationError('INVALID_PARTITION_UNIT', 'وحدة التقسيم غير صالحة.');
        }
        if (config.fromGlobalThumun !== undefined || config.toGlobalThumun !== undefined) {
          const from = config.fromGlobalThumun ?? 1;
          const to = config.toGlobalThumun ?? 480;
          if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to > 480 || from > to) {
            throw new ValidationError(
              'INVALID_THUMUN_RANGE',
              `نطاق الأثمان غير صالح (${from}..${to}). يجب أن يكون بين ١ و ٤٨٠.`
            );
          }
        } else {
          validateHizbRange(config.fromHizb, config.toHizb);
        }
        return;
      }

      case 'hafs_rub': {
        const unit = config.unit ?? 'rub';
        if (!['rub', 'hizb', 'juz'].includes(unit)) {
          throw new ValidationError(
            'INVALID_PARTITION_UNIT',
            'أصغر وحدة في تقسيم حفص هي الرُبع (لا يدعم الأثمان).'
          );
        }
        validateHizbRange(config.fromHizb, config.toHizb);
        return;
      }

      case 'hafs_rub_warsh_thumun': {
        const unit = config.unit ?? 'thumun';
        if (!['thumun', 'rub', 'hizb', 'juz'].includes(unit)) {
          throw new ValidationError('INVALID_PARTITION_UNIT', 'وحدة التقسيم غير صالحة.');
        }
        validateHizbRange(config.fromHizb, config.toHizb);
        return;
      }

      case 'ayah_count': {
        if (
          !Number.isInteger(config.ayahsPerCard) ||
          config.ayahsPerCard < 1 ||
          config.ayahsPerCard > 300
        ) {
          throw new ValidationError(
            'INVALID_AYAH_COUNT',
            'عدد الآيات في كل بطاقة يجب أن يكون بين ١ و ٣٠٠.'
          );
        }
        const rangeMode = config.rangeMode ?? 'full';
        if (rangeMode === 'surah_range') {
          const fsNum = config.fromSurah ?? 1;
          const tsNum = config.toSurah ?? 114;
          if (
            !Number.isInteger(fsNum) ||
            !Number.isInteger(tsNum) ||
            fsNum < 1 ||
            tsNum > 114 ||
            fsNum > tsNum
          ) {
            throw new ValidationError('INVALID_SURAH_RANGE', 'نطاق السور غير صالح (١–١١٤).');
          }
        } else if (rangeMode === 'hizb_range') {
          validateHizbRange(config.fromHizb, config.toHizb);
        }
        return;
      }

      case 'page': {
        if (
          !Number.isInteger(config.pagesPerCard) ||
          config.pagesPerCard < 1 ||
          config.pagesPerCard > 30
        ) {
          throw new ValidationError(
            'INVALID_PAGE_STEP',
            'عدد الصفحات في كل بطاقة يجب أن يكون بين ١ و ٣٠.'
          );
        }
        const maxPage = context?.mushafPageCount ?? 606;
        const fp = config.fromPage ?? 1;
        const tp = config.toPage ?? maxPage;
        if (!Number.isInteger(fp) || !Number.isInteger(tp) || fp < 1 || tp > maxPage || fp > tp) {
          throw new ValidationError(
            'INVALID_PAGE_RANGE',
            `نطاق الصفحات غير صالح (${fp}..${tp}). يجب أن يكون بين ١ و ${maxPage}.`
          );
        }
        return;
      }
    }
  }

  private async resolveOpeningSnippet(
    surahKufi: number,
    ayahKufi: number,
    explicitMidSnippet?: string | null
  ): Promise<string> {
    if (explicitMidSnippet) return explicitMidSnippet;
    const fullVerse = (await this.refService.getAyahTextKufi(surahKufi, ayahKufi)) ?? '';
    return fullVerse.split(/\s+/).slice(0, 6).join(' ');
  }

  private buildLinearRefs(
    scheme: AyahNumberingScheme,
    startSurah = 1,
    endSurah = 114
  ): Array<{ surah: number; ayah: number; surahNameAr: string }> {
    const catalog = this.refService.getSurahCatalog(scheme);
    const refs: Array<{ surah: number; ayah: number; surahNameAr: string }> = [];
    for (let s = startSurah; s <= endSurah; s++) {
      const meta = catalog[s - 1];
      if (!meta) continue;
      for (let a = 1; a <= meta.ayahCount; a++) {
        refs.push({ surah: s, ayah: a, surahNameAr: meta.nameAr });
      }
    }
    return refs;
  }

  private sliceLinearRefs(
    refs: Array<{ surah: number; ayah: number; surahNameAr: string }>,
    start: { surah: number; ayah: number },
    end: { surah: number; ayah: number }
  ): Array<{ surah: number; ayah: number; surahNameAr: string }> {
    const sIdx = refs.findIndex((r) => r.surah === start.surah && r.ayah === start.ayah);
    const eIdx = refs.findIndex((r) => r.surah === end.surah && r.ayah === end.ayah);
    if (sIdx < 0 || eIdx < 0 || eIdx < sIdx) return [];
    return refs.slice(sIdx, eIdx + 1);
  }

  private mapKufiPairToScheme(
    startKufi: { surah: number; ayah: number },
    endKufi: { surah: number; ayah: number },
    scheme: AyahNumberingScheme
  ): {
    start: { surah: number; ayah: number };
    end: { surah: number; ayah: number };
  } {
    if (scheme === 'kufi') {
      return { start: startKufi, end: endKufi };
    }
    const mappedStart = this.refService.mapAyahBetweenSchemes(
      { scheme: 'kufi', ...startKufi },
      scheme
    )[0];
    const mappedEndList = this.refService.mapAyahBetweenSchemes(
      { scheme: 'kufi', ...endKufi },
      scheme
    );
    const mappedEnd = mappedEndList[mappedEndList.length - 1];
    return {
      start: { surah: mappedStart.surah, ayah: mappedStart.ayah },
      end: { surah: mappedEnd.surah, ayah: mappedEnd.ayah },
    };
  }

  async generatePartitions(params: GeneratePartitionsParams<PartitionConfig>): Promise<GeneratedCardSeed[]> {
    this.validateConfig(params.config, { mushafPageCount: params.mushafPageCount });

    switch (params.config.strategy) {
      case 'thumun':
        return this.generateWarshDivisions(params.numberingScheme, params.config);
      case 'hafs_rub':
        return this.generateHafsDivisions(params.numberingScheme, params.config);
      case 'hafs_rub_warsh_thumun':
        return this.generateHafsWithWarshThumuns(
          params.numberingScheme,
          params.config,
          params.mushafSlug
        );
      case 'ayah_count':
        return this.generateByAyahCount(params.riwayah, params.numberingScheme, params.config);
      case 'page':
        return this.generateByPages(
          params.numberingScheme,
          params.config,
          params.mushafSlug,
          params.mushafPageCount
        );
    }
  }

  private async generateWarshDivisions(
    scheme: AyahNumberingScheme,
    config: ThumunPartitionConfig
  ): Promise<GeneratedCardSeed[]> {
    const all = await this.loadWarshThumuns();
    const unit: DivisionUnit = config.unit ?? 'thumun';

    let fromT: number;
    let toT: number;
    if (config.fromGlobalThumun !== undefined || config.toGlobalThumun !== undefined) {
      fromT = config.fromGlobalThumun ?? 1;
      toT = config.toGlobalThumun ?? 480;
    } else {
      const [fromH, toH] = validateHizbRange(config.fromHizb, config.toHizb);
      fromT = (fromH - 1) * 8 + 1;
      toT = toH * 8;
    }

    const selected = all.filter((t) => t.thumun_number >= fromT && t.thumun_number <= toT);
    const groupSize = unit === 'thumun' ? 1 : unit === 'rub' ? 2 : unit === 'hizb' ? 8 : 16;
    const seeds: GeneratedCardSeed[] = [];

    for (let i = 0; i < selected.length; i += groupSize) {
      const chunk = selected.slice(i, i + groupSize);
      const first = chunk[0];
      const last = chunk[chunk.length - 1];

      const openingSnippetAr = await this.resolveOpeningSnippet(
        first.start.surah_number,
        first.start.ayah_number,
        first.start.mid_ayah_starts_with_ar
      );

      const mapped = this.mapKufiPairToScheme(
        { surah: first.start.surah_number, ayah: first.start.ayah_number },
        { surah: last.end.surah_number, ayah: last.end.ayah_number },
        scheme
      );

      const ayahItems =
        scheme === 'kufi'
          ? mergeAdjacentAyahItems(
              chunk.flatMap((t) =>
                t.ayahs.map((a) => ({
                  surah: a.surah_number,
                  ayah: a.ayah_number,
                  portion: a.portion,
                }))
              )
            )
          : undefined;

      let ordinalLabel: string;
      if (unit === 'thumun') {
        ordinalLabel = `الحزب ${first.hizb_number} • ${THUMUN_ORDINAL_AR[first.thumun_in_hizb]}`;
      } else if (unit === 'rub') {
        const rubIdx = Math.ceil(first.thumun_in_hizb / 2);
        ordinalLabel = `الحزب ${first.hizb_number} • ${RUB_ORDINAL_AR[rubIdx]}`;
      } else if (unit === 'hizb') {
        ordinalLabel = `الحزب ${first.hizb_number}`;
      } else {
        ordinalLabel = `الجزء ${first.juz_number}`;
      }

      const labelAr = `${ordinalLabel} (${first.start.surah_name_ar} ${first.start.ayah_number} – ${last.end.surah_name_ar} ${last.end.ayah_number})`;

      const contentRef: QuranRangeRef = {
        kind: 'quran_range',
        scheme,
        start: {
          surah: mapped.start.surah,
          ayah: mapped.start.ayah,
          anchor: first.start.is_mid_ayah ? 'from_thumun_marker' : 'start_of_ayah',
          snippetAr: first.start.mid_ayah_starts_with_ar,
        },
        end: {
          surah: mapped.end.surah,
          ayah: mapped.end.ayah,
          anchor: last.end.is_mid_ayah ? 'until_thumun_marker' : 'end_of_ayah',
          snippetAr: last.end.mid_ayah_ends_with_ar,
        },
        ayahItems,
        meta: {
          juz: first.juz_number,
          hizb: first.hizb_number,
          thumunInHizb: unit === 'thumun' ? first.thumun_in_hizb : undefined,
          globalThumun: unit === 'thumun' ? first.thumun_number : undefined,
          quarterInHizb: unit === 'rub' ? Math.ceil(first.thumun_in_hizb / 2) : undefined,
          divisionType: unit,
          surahNameAr: first.start.surah_name_ar,
          openingSnippetAr,
          labelAr,
        },
      };

      seeds.push({
        partitionIndex: seeds.length,
        ordinalLabel,
        contentRef,
      });
    }

    return seeds;
  }

  private async generateHafsDivisions(
    scheme: AyahNumberingScheme,
    config: HafsRubPartitionConfig
  ): Promise<GeneratedCardSeed[]> {
    const allQuarters = await this.loadHafsQuarters();
    const kufiRefs = this.buildLinearRefs('kufi');
    const [fromH, toH] = validateHizbRange(config.fromHizb, config.toHizb);
    const unit = config.unit ?? 'rub';

    const fromQ = (fromH - 1) * 4 + 1;
    const toQ = toH * 4;
    const selected = allQuarters.filter((q) => q.quarter_number >= fromQ && q.quarter_number <= toQ);
    const groupSize = unit === 'rub' ? 1 : unit === 'hizb' ? 4 : 8;
    const seeds: GeneratedCardSeed[] = [];

    for (let i = 0; i < selected.length; i += groupSize) {
      const chunk = selected.slice(i, i + groupSize);
      const first = chunk[0];
      const last = chunk[chunk.length - 1];

      const openingSnippetAr = await this.resolveOpeningSnippet(
        first.start.surah_number,
        first.start.ayah_number
      );

      const kufiSlice = this.sliceLinearRefs(
        kufiRefs,
        { surah: first.start.surah_number, ayah: first.start.ayah_number },
        { surah: last.end.surah_number, ayah: last.end.ayah_number }
      );

      const mapped = this.mapKufiPairToScheme(
        { surah: first.start.surah_number, ayah: first.start.ayah_number },
        { surah: last.end.surah_number, ayah: last.end.ayah_number },
        scheme
      );

      const ayahItems =
        scheme === 'kufi'
          ? kufiSlice.map((r) => ({
              surah: r.surah,
              ayah: r.ayah,
              portion: 'full' as AyahPortion,
            }))
          : undefined;

      let ordinalLabel: string;
      if (unit === 'rub') {
        ordinalLabel = `الحزب ${first.hizb_number} • ${RUB_ORDINAL_AR[first.quarter_in_hizb]}`;
      } else if (unit === 'hizb') {
        ordinalLabel = `الحزب ${first.hizb_number}`;
      } else {
        ordinalLabel = `الجزء ${first.juz_number}`;
      }

      const labelAr = `${ordinalLabel} (${first.start.surah_name_ar} ${first.start.ayah_number} – ${last.end.surah_name_ar} ${last.end.ayah_number})`;

      seeds.push({
        partitionIndex: seeds.length,
        ordinalLabel,
        contentRef: {
          kind: 'quran_range',
          scheme,
          start: {
            surah: mapped.start.surah,
            ayah: mapped.start.ayah,
            anchor: 'start_of_ayah',
            snippetAr: null,
          },
          end: {
            surah: mapped.end.surah,
            ayah: mapped.end.ayah,
            anchor: 'end_of_ayah',
            snippetAr: null,
          },
          ayahItems,
          meta: {
            juz: first.juz_number,
            hizb: first.hizb_number,
            quarterInHizb: unit === 'rub' ? first.quarter_in_hizb : undefined,
            globalQuarter: unit === 'rub' ? first.quarter_number : undefined,
            divisionType: unit,
            surahNameAr: first.start.surah_name_ar,
            openingSnippetAr,
            labelAr,
          },
        },
      });
    }

    return seeds;
  }

  private async generateHafsWithWarshThumuns(
    scheme: AyahNumberingScheme,
    config: HafsRubWarshThumunPartitionConfig,
    mushafSlug?: string
  ): Promise<GeneratedCardSeed[]> {
    const unit = config.unit ?? 'thumun';
    if (unit !== 'thumun') {
      return this.generateHafsDivisions(scheme, {
        strategy: 'hafs_rub',
        unit,
        fromHizb: config.fromHizb,
        toHizb: config.toHizb,
      });
    }

    const [allQuarters, warshThumuns, hasThumunMarkers] = await Promise.all([
      this.loadHafsQuarters(),
      this.loadWarshThumuns(),
      this.mushafHasThumunMarkers(mushafSlug),
    ]);
    const kufiRefs = this.buildLinearRefs('kufi');
    const [fromH, toH] = validateHizbRange(config.fromHizb, config.toHizb);

    const fromQ = (fromH - 1) * 4 + 1;
    const toQ = toH * 4;
    const selectedQuarters = allQuarters.filter(
      (q) => q.quarter_number >= fromQ && q.quarter_number <= toQ
    );

    const seeds: GeneratedCardSeed[] = [];

    for (const q of selectedQuarters) {
      // Mid-quarter Warsh thumun sits strictly inside every Hafs quarter (verified 240/240)
      const prevWarshThumun = warshThumuns[(q.quarter_number - 1) * 2];
      const midWarshThumun = warshThumuns[(q.quarter_number - 1) * 2 + 1];

      const qStart = { surah: q.start.surah_number, ayah: q.start.ayah_number };
      const qEnd = { surah: q.end.surah_number, ayah: q.end.ayah_number };
      const midStart = {
        surah: midWarshThumun.start.surah_number,
        ayah: midWarshThumun.start.ayah_number,
      };
      const isMidAyah = midWarshThumun.start.is_mid_ayah;

      const sIdx = kufiRefs.findIndex((r) => r.surah === qStart.surah && r.ayah === qStart.ayah);
      const midIdx = kufiRefs.findIndex((r) => r.surah === midStart.surah && r.ayah === midStart.ayah);
      const eIdx = kufiRefs.findIndex((r) => r.surah === qEnd.surah && r.ayah === qEnd.ayah);

      let effectiveMidAyah = isMidAyah && hasThumunMarkers;
      let firstEnd: { surah: number; ayah: number };
      let secondStart: { surah: number; ayah: number; surahNameAr: string };

      if (effectiveMidAyah) {
        firstEnd = midStart;
        secondStart = {
          ...midStart,
          surahNameAr: midWarshThumun.start.surah_name_ar,
        };
      } else if (isMidAyah) {
        // Snap mid-ayah thumun boundary to whole-ayah boundary when Mushaf has no thumun markers
        const includeInFirst = await this.shouldIncludeMidSplitAyahInFirstHalf(
          midStart.surah,
          midStart.ayah,
          midWarshThumun.start.mid_ayah_starts_with_ar
        );
        const firstEndIdx =
          includeInFirst && midIdx < eIdx
            ? midIdx
            : midIdx > sIdx
              ? midIdx - 1
              : midIdx;
        const secondStartIdx = Math.min(eIdx, firstEndIdx + 1);
        firstEnd = kufiRefs[Math.max(0, firstEndIdx)];
        secondStart = kufiRefs[Math.max(0, secondStartIdx)];
      } else {
        firstEnd = kufiRefs[Math.max(0, midIdx - 1)];
        secondStart = kufiRefs[Math.max(0, midIdx)];
      }

      const firstHalfRefs = this.sliceLinearRefs(kufiRefs, qStart, firstEnd);
      const secondHalfRefs = this.sliceLinearRefs(kufiRefs, secondStart, qEnd);

      const thumun1InHizb = (q.quarter_in_hizb - 1) * 2 + 1;
      const thumun2InHizb = thumun1InHizb + 1;
      const globalT1 = (q.quarter_number - 1) * 2 + 1;
      const globalT2 = globalT1 + 1;

      // Half 1
      const mapped1 = this.mapKufiPairToScheme(qStart, firstEnd, scheme);
      const ordinal1 = `الحزب ${q.hizb_number} • ${THUMUN_ORDINAL_AR[thumun1InHizb]}`;
      seeds.push({
        partitionIndex: seeds.length,
        ordinalLabel: ordinal1,
        contentRef: {
          kind: 'quran_range',
          scheme,
          start: {
            surah: mapped1.start.surah,
            ayah: mapped1.start.ayah,
            anchor: 'start_of_ayah',
            snippetAr: null,
          },
          end: {
            surah: mapped1.end.surah,
            ayah: mapped1.end.ayah,
            anchor: effectiveMidAyah ? 'until_thumun_marker' : 'end_of_ayah',
            snippetAr: effectiveMidAyah ? prevWarshThumun.end.mid_ayah_ends_with_ar : null,
          },
          ayahItems:
            scheme === 'kufi'
              ? firstHalfRefs.map((r, idx) => ({
                  surah: r.surah,
                  ayah: r.ayah,
                  portion:
                    effectiveMidAyah && idx === firstHalfRefs.length - 1 ? 'first_part' : 'full',
                }))
              : undefined,
          meta: {
            juz: q.juz_number,
            hizb: q.hizb_number,
            thumunInHizb: thumun1InHizb,
            globalThumun: globalT1,
            divisionType: 'thumun',
            surahNameAr: q.start.surah_name_ar,
            openingSnippetAr: await this.resolveOpeningSnippet(qStart.surah, qStart.ayah),
            labelAr: `${ordinal1} (${q.start.surah_name_ar} ${q.start.ayah_number} – ${firstHalfRefs[firstHalfRefs.length - 1]?.surahNameAr ?? ''} ${firstEnd.ayah})`,
          },
        },
      });

      // Half 2
      const mapped2 = this.mapKufiPairToScheme(secondStart, qEnd, scheme);
      const ordinal2 = `الحزب ${q.hizb_number} • ${THUMUN_ORDINAL_AR[thumun2InHizb]}`;
      seeds.push({
        partitionIndex: seeds.length,
        ordinalLabel: ordinal2,
        contentRef: {
          kind: 'quran_range',
          scheme,
          start: {
            surah: mapped2.start.surah,
            ayah: mapped2.start.ayah,
            anchor: effectiveMidAyah ? 'from_thumun_marker' : 'start_of_ayah',
            snippetAr: effectiveMidAyah ? midWarshThumun.start.mid_ayah_starts_with_ar : null,
          },
          end: {
            surah: mapped2.end.surah,
            ayah: mapped2.end.ayah,
            anchor: 'end_of_ayah',
            snippetAr: null,
          },
          ayahItems:
            scheme === 'kufi'
              ? secondHalfRefs.map((r, idx) => ({
                  surah: r.surah,
                  ayah: r.ayah,
                  portion: effectiveMidAyah && idx === 0 ? 'second_part' : 'full',
                }))
              : undefined,
          meta: {
            juz: q.juz_number,
            hizb: q.hizb_number,
            thumunInHizb: thumun2InHizb,
            globalThumun: globalT2,
            divisionType: 'thumun',
            surahNameAr: secondStart.surahNameAr,
            openingSnippetAr: await this.resolveOpeningSnippet(
              secondStart.surah,
              secondStart.ayah,
              effectiveMidAyah ? midWarshThumun.start.mid_ayah_starts_with_ar : null
            ),
            labelAr: `${ordinal2} (${secondStart.surahNameAr} ${secondStart.ayah} – ${q.end.surah_name_ar} ${q.end.ayah_number})`,
          },
        },
      });
    }

    return seeds;
  }

  private async generateByAyahCount(
    riwayah: QiraahRiwayah,
    scheme: AyahNumberingScheme,
    config: AyahCountPartitionConfig
  ): Promise<GeneratedCardSeed[]> {
    const rangeMode = config.rangeMode ?? 'full';
    let refs: Array<{ surah: number; ayah: number; surahNameAr: string }>;

    if (rangeMode === 'surah_range') {
      refs = this.buildLinearRefs(scheme, config.fromSurah ?? 1, config.toSurah ?? 114);
    } else if (rangeMode === 'hizb_range') {
      const [fromH, toH] = validateHizbRange(config.fromHizb, config.toHizb);
      let startKufi: { surah: number; ayah: number };
      let endKufi: { surah: number; ayah: number };
      if (riwayah.startsWith('warsh')) {
        const wt = await this.loadWarshThumuns();
        const firstT = wt[(fromH - 1) * 8];
        const lastT = wt[toH * 8 - 1];
        startKufi = { surah: firstT.start.surah_number, ayah: firstT.start.ayah_number };
        endKufi = { surah: lastT.end.surah_number, ayah: lastT.end.ayah_number };
      } else {
        const hq = await this.loadHafsQuarters();
        const firstQ = hq[(fromH - 1) * 4];
        const lastQ = hq[toH * 4 - 1];
        startKufi = { surah: firstQ.start.surah_number, ayah: firstQ.start.ayah_number };
        endKufi = { surah: lastQ.end.surah_number, ayah: lastQ.end.ayah_number };
      }
      const mapped = this.mapKufiPairToScheme(startKufi, endKufi, scheme);
      refs = this.sliceLinearRefs(this.buildLinearRefs(scheme), mapped.start, mapped.end);
    } else {
      refs = this.buildLinearRefs(scheme);
    }

    const step = config.ayahsPerCard;
    const seeds: GeneratedCardSeed[] = [];

    for (let i = 0; i < refs.length; i += step) {
      const chunk = refs.slice(i, i + step);
      const first = chunk[0];
      const last = chunk[chunk.length - 1];
      const firstKufi = this.refService.mapAyahBetweenSchemes(
        { scheme, surah: first.surah, ayah: first.ayah },
        'kufi'
      )[0];

      const ordinalLabel = `المقطع ${seeds.length + 1} • ${formatAyahCountAr(chunk.length)}`;
      const labelAr = `${ordinalLabel} (${first.surahNameAr} ${first.ayah} – ${last.surahNameAr} ${last.ayah})`;

      seeds.push({
        partitionIndex: seeds.length,
        ordinalLabel,
        contentRef: {
          kind: 'quran_range',
          scheme,
          start: {
            surah: first.surah,
            ayah: first.ayah,
            anchor: 'start_of_ayah',
            snippetAr: null,
          },
          end: {
            surah: last.surah,
            ayah: last.ayah,
            anchor: 'end_of_ayah',
            snippetAr: null,
          },
          ayahItems: chunk.map((r) => ({
            surah: r.surah,
            ayah: r.ayah,
            portion: 'full',
          })),
          meta: {
            ayahCount: chunk.length,
            divisionType: 'ayah_count',
            surahNameAr: first.surahNameAr,
            openingSnippetAr: await this.resolveOpeningSnippet(
              firstKufi?.surah ?? first.surah,
              firstKufi?.ayah ?? first.ayah
            ),
            labelAr,
          },
        },
      });
    }

    return seeds;
  }

  private async generateByPages(
    scheme: AyahNumberingScheme,
    config: PagePartitionConfig,
    mushafSlug?: string,
    mushafPageCount?: number
  ): Promise<GeneratedCardSeed[]> {
    if (!mushafSlug || !mushafPageCount) {
      throw new ValidationError(
        'MISSING_MUSHAF_CONTEXT',
        'تعذّر قراءة صفحات المصحف المحدد للتقسيم بالصفحات.'
      );
    }

    const fromPage = config.fromPage ?? 1;
    const toPage = config.toPage ?? mushafPageCount;
    const step = config.pagesPerCard;
    const catalog = this.refService.getSurahCatalog(scheme);

    const seeds: GeneratedCardSeed[] = [];

    for (let pStart = fromPage; pStart <= toPage; pStart += step) {
      const pEnd = Math.min(toPage, pStart + step - 1);
      const ayahItems: QuranRangeAyahItem[] = [];
      const seenKeys = new Set<string>();

      for (let p = pStart; p <= pEnd; p++) {
        const mask = await this.packageStore.getMask(mushafSlug, p);
        for (const a of mask.ayahs) {
          const key = `${a.surah_number}:${a.ayah_number}`;
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            ayahItems.push({
              surah: a.surah_number,
              ayah: a.ayah_number,
              portion: 'full',
            });
          }
        }
      }

      if (ayahItems.length === 0) continue;

      const first = ayahItems[0];
      const last = ayahItems[ayahItems.length - 1];
      const firstSurahName = catalog[first.surah - 1]?.nameAr ?? `سورة ${first.surah}`;
      const lastSurahName = catalog[last.surah - 1]?.nameAr ?? `سورة ${last.surah}`;
      const firstKufi = this.refService.mapAyahBetweenSchemes(
        { scheme, surah: first.surah, ayah: first.ayah },
        'kufi'
      )[0];

      const ordinalLabel =
        pStart === pEnd ? `صفحة ${pStart}` : `الصفحات ${pStart} – ${pEnd}`;
      const labelAr = `${ordinalLabel} (${firstSurahName} ${first.ayah} – ${lastSurahName} ${last.ayah})`;

      seeds.push({
        partitionIndex: seeds.length,
        ordinalLabel,
        contentRef: {
          kind: 'quran_range',
          scheme,
          start: {
            surah: first.surah,
            ayah: first.ayah,
            anchor: 'start_of_ayah',
            snippetAr: null,
          },
          end: {
            surah: last.surah,
            ayah: last.ayah,
            anchor: 'end_of_ayah',
            snippetAr: null,
          },
          ayahItems,
          meta: {
            startPage: pStart,
            endPage: pEnd,
            ayahCount: ayahItems.length,
            divisionType: 'page',
            surahNameAr: firstSurahName,
            openingSnippetAr: await this.resolveOpeningSnippet(
              firstKufi?.surah ?? first.surah,
              firstKufi?.ayah ?? first.ayah
            ),
            labelAr,
          },
        },
      });
    }

    return seeds;
  }
}
