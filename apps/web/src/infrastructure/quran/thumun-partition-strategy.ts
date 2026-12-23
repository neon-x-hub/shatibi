import fs from 'fs/promises';
import path from 'path';
import { ValidationError } from '@/domain/common/errors';
import {
  GeneratedCardSeed,
  PartitioningStrategy,
  ThumunPartitionConfig,
} from '@/domain/deck/partitioning';
import {
  AyahNumberingScheme,
  AyahPortion,
  QiraahRiwayah,
  QuranRangeRef,
} from '@/domain/quran/types';
import { QuranReferenceService } from '@/domain/quran/reference-service';
import { resolveStaticAssetPath } from '@/infrastructure/storage/data-folder';

interface RawWarshThumunEntry {
  thumun_number: number; // 1..480
  juz_number: number;    // 1..30
  hizb_number: number;   // 1..60
  thumun_in_hizb: number;// 1..8
  division_type: string;
  ayahs_count: number;
  start: {
    surah_number: number;
    surah_name_ar: string;
    ayah_number: number;
    is_mid_ayah: boolean;
    mid_ayah_starts_with_ar: string | null;
    shathili_page: number;
  };
  end: {
    surah_number: number;
    surah_name_ar: string;
    ayah_number: number;
    is_mid_ayah: boolean;
    mid_ayah_ends_with_ar: string | null;
    shathili_page: number;
  };
  ayahs: Array<{
    surah_number: number;
    ayah_number: number;
    portion: AyahPortion;
  }>;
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

export class WarshThumunPartitionStrategy implements PartitioningStrategy<ThumunPartitionConfig> {
  public readonly id = 'thumun' as const;
  private cachedEntries: RawWarshThumunEntry[] | null = null;

  constructor(
    private readonly refService: QuranReferenceService,
    private readonly dataRoot: string = path.join(process.cwd(), 'data')
  ) {}

  validateConfig(config: ThumunPartitionConfig): void {
    const from = config.fromGlobalThumun ?? 1;
    const to = config.toGlobalThumun ?? 480;
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to > 480 || from > to) {
      throw new ValidationError(
        'INVALID_THUMUN_RANGE',
        `نطاق الأثمان غير صالح (${from}..${to}). يجب أن يكون بين ١ و ٤٨٠.`
      );
    }
  }

  private async loadDataset(): Promise<RawWarshThumunEntry[]> {
    if (!this.cachedEntries) {
      const filePath = await resolveStaticAssetPath(
        this.dataRoot,
        'quran-catalog',
        'warsh_thumuns.json'
      );
      const parsed = JSON.parse(await fs.readFile(filePath, 'utf8')) as {
        thumuns: RawWarshThumunEntry[];
      };
      this.cachedEntries = parsed.thumuns;
    }
    return this.cachedEntries;
  }

  async getAllThumuns(): Promise<RawWarshThumunEntry[]> {
    return this.loadDataset();
  }

  async generatePartitions(params: {
    riwayah: QiraahRiwayah;
    numberingScheme: AyahNumberingScheme;
    config: ThumunPartitionConfig;
  }): Promise<GeneratedCardSeed[]> {
    this.validateConfig(params.config);
    const all = await this.loadDataset();

    const from = params.config.fromGlobalThumun ?? 1;
    const to = params.config.toGlobalThumun ?? 480;
    const selected = all.filter((t) => t.thumun_number >= from && t.thumun_number <= to);

    const seeds: GeneratedCardSeed[] = [];

    for (let idx = 0; idx < selected.length; idx++) {
      const t = selected[idx];

      // Opening words snippet
      let openingSnippetAr = t.start.mid_ayah_starts_with_ar ?? '';
      if (!openingSnippetAr) {
        const fullVerse =
          (await this.refService.getAyahTextKufi(t.start.surah_number, t.start.ayah_number)) ?? '';
        openingSnippetAr = fullVerse.split(/\s+/).slice(0, 6).join(' ');
      }

      // Map start/end and ayahItems to the Mushaf's numbering scheme if non-Kufi
      const scheme = params.numberingScheme;
      const mappedStart =
        scheme === 'kufi'
          ? { surah: t.start.surah_number, ayah: t.start.ayah_number }
          : this.refService.mapAyahBetweenSchemes(
              { scheme: 'kufi', surah: t.start.surah_number, ayah: t.start.ayah_number },
              scheme
            )[0];

      const mappedEndList =
        scheme === 'kufi'
          ? [{ surah: t.end.surah_number, ayah: t.end.ayah_number }]
          : this.refService.mapAyahBetweenSchemes(
              { scheme: 'kufi', surah: t.end.surah_number, ayah: t.end.ayah_number },
              scheme
            );
      const mappedEnd = mappedEndList[mappedEndList.length - 1];

      const ayahItems =
        scheme === 'kufi'
          ? t.ayahs.map((a) => ({
              surah: a.surah_number,
              ayah: a.ayah_number,
              portion: a.portion,
            }))
          : undefined;

      const ordinalLabel = `الحزب ${t.hizb_number} • ${THUMUN_ORDINAL_AR[t.thumun_in_hizb]}`;
      const labelAr = `${ordinalLabel} (${t.start.surah_name_ar} ${t.start.ayah_number} – ${t.end.surah_name_ar} ${t.end.ayah_number})`;

      const contentRef: QuranRangeRef = {
        kind: 'quran_range',
        scheme,
        start: {
          surah: mappedStart.surah,
          ayah: mappedStart.ayah,
          anchor: t.start.is_mid_ayah ? 'from_thumun_marker' : 'start_of_ayah',
          snippetAr: t.start.mid_ayah_starts_with_ar,
        },
        end: {
          surah: mappedEnd.surah,
          ayah: mappedEnd.ayah,
          anchor: t.end.is_mid_ayah ? 'until_thumun_marker' : 'end_of_ayah',
          snippetAr: t.end.mid_ayah_ends_with_ar,
        },
        ayahItems,
        meta: {
          juz: t.juz_number,
          hizb: t.hizb_number,
          thumunInHizb: t.thumun_in_hizb,
          globalThumun: t.thumun_number,
          divisionType: t.division_type,
          surahNameAr: t.start.surah_name_ar,
          openingSnippetAr,
          labelAr,
        },
      };

      seeds.push({
        partitionIndex: idx,
        ordinalLabel,
        contentRef,
      });
    }

    return seeds;
  }
}
