import { AyahNumberingScheme, QiraahRiwayah, QuranRangeRef } from '../quran/types';

export type DivisionUnit = 'thumun' | 'rub' | 'hizb' | 'juz';

export type PartitionStrategyId =
  | 'thumun'
  | 'hafs_rub'
  | 'hafs_rub_warsh_thumun'
  | 'ayah_count'
  | 'page';

export interface ThumunPartitionConfig {
  strategy: 'thumun';
  unit?: DivisionUnit; // default: 'thumun'
  fromGlobalThumun?: number; // 1..480 (optional legacy bounds)
  toGlobalThumun?: number;   // 1..480
  fromHizb?: number;         // 1..60
  toHizb?: number;           // 1..60
}

export interface HafsRubPartitionConfig {
  strategy: 'hafs_rub';
  unit?: 'rub' | 'hizb' | 'juz'; // default: 'rub' (smallest is rubu')
  fromHizb?: number;             // 1..60
  toHizb?: number;               // 1..60
}

export interface HafsRubWarshThumunPartitionConfig {
  strategy: 'hafs_rub_warsh_thumun';
  unit?: DivisionUnit; // default: 'thumun'
  fromHizb?: number;   // 1..60
  toHizb?: number;     // 1..60
}

export interface AyahCountPartitionConfig {
  strategy: 'ayah_count';
  ayahsPerCard: number; // 1..300
  rangeMode?: 'full' | 'surah_range' | 'hizb_range';
  fromSurah?: number;   // 1..114
  toSurah?: number;     // 1..114
  fromHizb?: number;    // 1..60
  toHizb?: number;      // 1..60
}

export interface PagePartitionConfig {
  strategy: 'page';
  pagesPerCard: number; // 1..30
  fromPage?: number;    // 1..pageCount
  toPage?: number;      // 1..pageCount
}

export type PartitionConfig =
  | ThumunPartitionConfig
  | HafsRubPartitionConfig
  | HafsRubWarshThumunPartitionConfig
  | AyahCountPartitionConfig
  | PagePartitionConfig;

export interface GeneratedCardSeed {
  partitionIndex: number; // 0-based order inside deck
  ordinalLabel: string;
  contentRef: QuranRangeRef;
}

export interface GeneratePartitionsParams<TConfig extends PartitionConfig = PartitionConfig> {
  riwayah: QiraahRiwayah;
  numberingScheme: AyahNumberingScheme;
  config: TConfig;
  mushafSlug?: string;
  mushafPageCount?: number;
}

export interface PartitioningStrategy<TConfig extends PartitionConfig = PartitionConfig> {
  readonly id: TConfig['strategy'];
  validateConfig(config: TConfig, context?: { mushafPageCount?: number }): void;
  generatePartitions(params: GeneratePartitionsParams<TConfig>): Promise<GeneratedCardSeed[]>;
}

export interface DeckUnitLabels {
  singular: string;
  plural: string;
  definitePlural: string;
}

export function getDeckUnitLabels(config?: PartitionConfig): DeckUnitLabels {
  if (!config) {
    return { singular: 'ثُمُن', plural: 'أثمان', definitePlural: 'الأثمان' };
  }
  if (config.strategy === 'ayah_count') {
    return { singular: 'مقطع', plural: 'مقاطع', definitePlural: 'المقاطع' };
  }
  if (config.strategy === 'page') {
    return config.pagesPerCard === 1
      ? { singular: 'صفحة', plural: 'صفحات', definitePlural: 'الصفحات' }
      : { singular: 'بطاقة', plural: 'بطاقات', definitePlural: 'البطاقات' };
  }
  const unit = config.unit ?? (config.strategy === 'hafs_rub' ? 'rub' : 'thumun');
  switch (unit) {
    case 'rub':
      return { singular: 'رُبع', plural: 'أرباع', definitePlural: 'الأرباع' };
    case 'hizb':
      return { singular: 'حزب', plural: 'أحزاب', definitePlural: 'الأحزاب' };
    case 'juz':
      return { singular: 'جزء', plural: 'أجزاء', definitePlural: 'الأجزاء' };
    case 'thumun':
    default:
      return { singular: 'ثُمُن', plural: 'أثمان', definitePlural: 'الأثمان' };
  }
}
