import {
  AyahNumberingScheme,
  MushafAyahLocation,
  QualifiedAyahRef,
  QuranRangeRef,
} from './types';

export interface SurahMetadata {
  number: number;          // 1..114
  nameAr: string;
  nameEn: string;
  ayahCount: number;
  hasBasmalaHeader: boolean;
}

export interface QuranReferenceService {
  getSurahCatalog(scheme: AyahNumberingScheme): SurahMetadata[];
  getTotalAyahCount(scheme: AyahNumberingScheme): number;
  isValidAyah(ref: QualifiedAyahRef): boolean;
  getAyahTextKufi(surah: number, ayah: number): Promise<string | null>;

  mapAyahBetweenSchemes(
    source: QualifiedAyahRef,
    targetScheme: AyahNumberingScheme
  ): QualifiedAyahRef[];

  expandRange(range: QuranRangeRef): QualifiedAyahRef[];

  resolveAyahInMushaf(mushafId: string, ref: QualifiedAyahRef): Promise<MushafAyahLocation | null>;
  resolveRangeInMushaf(
    mushafId: string,
    range: QuranRangeRef
  ): Promise<{
    startPage: number;
    endPage: number;
    ayahLocations: MushafAyahLocation[];
  }>;
}
