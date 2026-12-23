import { CanonicalMushafPageMask, RawMushafPageMask } from './mask-schema';
import { MushafZipManifest } from './mushaf-manifest';

export interface SurahCountMismatch {
  surahNumber: number;
  surahNameAr: string;
  expectedCount: number;
  detectedCount: number;
  firstPage: number | null;
  lastPage: number | null;
}

export type MaskValidationIssueCode =
  | 'PAGE_COUNT_MISMATCH'
  | 'INVALID_DIMENSIONS'
  | 'BOUNDS_OUT_OF_RANGE'
  | 'EMPTY_SVG_PATH'
  | 'SEGMENT_RTL_INVERTED'
  | 'MARKER_MISSING_ON_COMPLETED_AYAH'
  | 'MARKER_PRESENT_ON_CONTINUATION'
  | 'DANGLING_PAGE_CONTINUATION'
  | 'SURAH_HEADER_COUNT_MISMATCH'
  | 'SURAH_AYAH_COUNT_MISMATCH'
  | 'EXPLICIT_TAG_CONFLICT';

export interface MaskValidationIssue {
  code: MaskValidationIssueCode;
  canonicalPage?: number;
  ayahIndex?: number;
  message: string;
}

export interface MushafMaskValidationReport {
  valid: boolean;
  numberingScheme: string;
  totalPagesChecked: number;
  totalSurahsDetected: number;
  totalCompletedAyahs: number;
  expectedTotalAyahs: number;
  surahMismatches: SurahCountMismatch[];
  issues: MaskValidationIssue[];
}

export interface MushafMaskValidator {
  validateAndEnrich(
    manifest: MushafZipManifest,
    rawPages: RawMushafPageMask[]
  ): {
    report: MushafMaskValidationReport;
    enrichedPages: CanonicalMushafPageMask[];
  };
}
