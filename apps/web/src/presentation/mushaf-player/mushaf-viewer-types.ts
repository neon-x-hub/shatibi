import React from 'react';
import { MushafPageRenderPayload } from '@/domain/content/providers';
import { AyahPortion } from '@/domain/quran/types';
import { MushafRecord } from '@/domain/deck/entities';

export interface MaskedAyahRule {
  portion: AyahPortion; // 'full' | 'first_part' | 'second_part'
  status: 'concealed' | 'concealed_next' | 'revealed';
}

export interface SurahNavOption {
  number: number;
  nameAr: string;
  startPage: number;
}

export interface HizbNavOption {
  hizb: number;
  juz: number;
  canonicalPage: number;
  labelAr: string;
}

export interface MushafSpreadViewerProps {
  mushaf: MushafRecord;
  mode: 'preview' | 'examination';
  currentPage: number;
  onPageChange: (nextPage: number) => void;
  surahOptions?: SurahNavOption[];
  hizbOptions?: HizbNavOption[];
  /**
   * Map from `ayahKey` ("surah:ayah") to its examination mask rule.
   * Used only when `mode === 'examination'`.
   */
  examinationMaskMap?: ReadonlyMap<string, MaskedAyahRule>;
  /** Optional `ayahKey` currently playing automatic recitation in examination mode. */
  activeRecitingAyahKey?: string | null;
  /** Enables the SVG Gooey liquid-merging green mask effect (default: true). */
  gooeyMasks?: boolean;
  toolbarStartSlot?: React.ReactNode;
  bottomDockSlot?: React.ReactNode;
}

export interface SpreadState {
  rightPage: MushafPageRenderPayload | null;
  leftPage: MushafPageRenderPayload | null;
}

export interface LoadedImageMeta {
  w: number;
  h: number;
}

export interface MushafSearchHit {
  matchType: 'page' | 'reference' | 'surah' | 'ayah';
  surah: number;
  ayah: number;
  surahNameAr: string;
  canonicalPage: number;
  textAr: string;
}

export function normalizeSpreadAnchor(page: number, maxPage: number): number {
  const clamped = Math.max(1, Math.min(maxPage, Math.round(page) || 1));
  return clamped % 2 === 1 ? clamped : clamped - 1;
}
