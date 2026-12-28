import { CanonicalMushafPageMask } from '../quran/mask-schema';
import { AyahNumberingScheme, QiraahRiwayah, QualifiedAyahRef } from '../quran/types';

export interface MushafPageRenderPayload {
  mushafId: string;
  canonicalPage: number;
  imageUrl: string;
  assetKind?: 'svg' | 'raster';
  mask: CanonicalMushafPageMask;
}

export interface MushafAssetProvider {
  getPagePayload(mushafId: string, canonicalPage: number): Promise<MushafPageRenderPayload>;
  getSpreadPayload(
    mushafId: string,
    canonicalPage: number
  ): Promise<{
    rightPage: MushafPageRenderPayload | null;
    leftPage: MushafPageRenderPayload | null;
  }>;
}

export interface TafseerSource {
  id: string;
  slug: string;
  title: string;
  author?: string;
  languageCode: string;
  languageName: string;
  direction: 'rtl' | 'ltr';
  nativeScheme: AyahNumberingScheme;
}

export interface TafseerEntry {
  sourceId: string;
  languageCode: string;
  direction: 'rtl' | 'ltr';
  requestedRef: QualifiedAyahRef;
  resolvedRefs: QualifiedAyahRef[];
  text: string;
}

export interface TafseerProvider {
  listSources(filter?: { languageCode?: string }): Promise<TafseerSource[]>;
  getCommentary(sourceId: string, ref: QualifiedAyahRef): Promise<TafseerEntry | null>;
}

export interface Reciter {
  id: string;
  nameAr: string;
  nameEn?: string;
  riwayah: QiraahRiwayah;
  nativeScheme: AyahNumberingScheme;
  urlTemplate: string;
}

export interface RecitationProvider {
  listReciters(filter?: { riwayah?: QiraahRiwayah }): Promise<Reciter[]>;
  resolveAyahAudioUrl(
    reciterId: string,
    ref: QualifiedAyahRef
  ): Promise<{
    audioUrl: string;
    isRiwayahExactMatch: boolean;
  } | null>;
}

export interface ConfusableCompetitor {
  ref: QualifiedAyahRef;
  surahNameAr: string;
  textAr: string;
  similarityScore: number;
  sharedNgrams: string[];
  canonicalPageInMushaf?: number;
}

export interface AyahMutashabihatProfile {
  ref: QualifiedAyahRef;
  surahNameAr: string;
  textAr: string;
  confusabilityScore: number;
  tier: 'low' | 'moderate' | 'high' | 'extreme';
  competitors: ConfusableCompetitor[];
}

export interface MutashabihatProvider {
  getProfileForAyah(
    ref: QualifiedAyahRef,
    activeMushafId?: string
  ): Promise<AyahMutashabihatProfile | null>;
}
