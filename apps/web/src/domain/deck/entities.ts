import { MushafReleaseInfo, MushafZipManifest, PagesDeliveryMode } from '../quran/mushaf-manifest';
import { AyahNumberingScheme, QiraahRiwayah, QuranRangeRef } from '../quran/types';
import { CardSchedulingState, SchedulingAlgorithmState } from '../scheduling/types';
import { PartitionConfig, PartitionStrategyId } from './partitioning';

export type ContentCategory = 'quran' | 'hadith' | 'mutoun' | 'other';

export type CardContentRef = QuranRangeRef;

export type MushafLocalPagesStatus = 'none' | 'downloading' | 'complete';

export interface MushafRecord {
  id: string;
  slug: string;
  schemaVersion?: string;
  title: string;
  titleEn?: string;
  description?: string;
  attribution?: MushafZipManifest['attribution'];
  riwayah: QiraahRiwayah;
  numberingScheme: AyahNumberingScheme;
  pageCount: number;
  standardLinesPerPage: number;
  defaultDimensions: { width: number; height: number };
  pagesDelivery: PagesDeliveryMode;
  release?: MushafReleaseInfo;
  localPagesStatus?: MushafLocalPagesStatus;
  localPagesCount?: number;
  localPagesSizeBytes?: number;
  downloadedAt?: number | null;
  spreadParity: 'odd_right_even_left' | 'page1_solo_left_then_even_right';
  isPageAyahAligned: boolean;
  hasCoverImage: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface Deck {
  id: string;
  title: string;
  description?: string;
  category: ContentCategory;
  mushafId: string;
  partitioningStrategy: PartitionStrategyId;
  partitioningConfig: PartitionConfig;
  dailyNewLimit: number;
  tagIds: string[];
  totalCards: number;
  createdAt: number;
  updatedAt: number;
}

export interface Card {
  id: string;
  deckId: string;
  partitionIndex: number;
  ordinalLabel: string;
  contentRef: CardContentRef;

  schedulingState: CardSchedulingState;
  dueAt: number | null;
  lastReviewedAt: number | null;
  intervalDays: number;
  reviewCount: number;
  lapseCount: number;

  algorithmState: SchedulingAlgorithmState;

  suspendedAt: number | null;
  buriedUntil: number | null;

  createdAt: number;
  updatedAt: number;
}

export interface Tag {
  id: string;
  name: string;
  color: string;
  createdAt: number;
}

export type MushafBookmarkKind = 'page' | 'ayah';

export interface MushafBookmark {
  id: string;
  mushafId: string;
  kind: MushafBookmarkKind;
  canonicalPage: number;
  surah?: number;
  ayah?: number;
  surahNameAr?: string;
  label?: string;
  createdAt: number;
}

export type AppLanguage = 'ar';

export type ThemeMode = 'light' | 'dark' | 'system';

export type MushafDiskCacheMode = 'disabled' | 'capped';

export interface MushafDiskCacheSettings {
  mode: MushafDiskCacheMode;
  /** Maximum disk cache size in megabytes when mode === 'capped'. */
  maxSizeMb: number;
}

export interface UserSettings {
  id: string;
  language?: AppLanguage;
  themeMode?: ThemeMode;
  mushafCache?: MushafDiskCacheSettings;
  hasSeededBuiltInMushafs?: boolean;
  timezone: string;
  dayRolloverHour: number;
  revealDefaults: {
    mode: 'manual' | 'auto';
    baseMs: number;
    perLineMs: number;
    minMs: number;
    maxMs: number;
    speedMultiplier: number;
  };
  preferredTafseerId?: string;
  preferredReciterId?: string;
  autoPlayRecitationAfterReveal?: boolean;
  autoRecitationSpeed?: number;
  autoRecitationVolume?: number;
  autoRecitationRepeat?: 1 | 2 | 3;
  updatedAt: number;
}
