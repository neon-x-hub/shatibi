import {
  AyahLineSegment,
  CanonicalAyahMask,
  CanonicalMushafPageMask,
  ContentBounds,
  PageDimensions,
  RawAyahMask,
  RawMushafPageMask,
  SplitAyahPortionGeometry,
  ThumunMarker,
} from '@/domain/quran/mask-schema';
import {
  MaskValidationIssue,
  MushafMaskValidationReport,
  MushafMaskValidator,
  SurahCountMismatch,
} from '@/domain/quran/mask-validator';
import { MushafZipManifest } from '@/domain/quran/mushaf-manifest';
import { SurahMetadata } from '@/domain/quran/reference-service';
import { computeLineLengthUnits } from '@/domain/scheduling/reveal-timing';

function buildSvgPathFromSegments(segments: AyahLineSegment[]): string {
  return segments
    .map((s) => {
      const [x1, y1, x2, y2] = s.pixel_rect;
      return `M ${x1} ${y1} L ${x2} ${y1} L ${x2} ${y2} L ${x1} ${y2} Z`;
    })
    .join(' ');
}

function buildNormalizedSvgPathFromSegments(
  segments: AyahLineSegment[],
  dims: PageDimensions
): string {
  const { width, height } = dims;
  return segments
    .map((s) => {
      const [x1, y1, x2, y2] = s.pixel_rect;
      const nx1 = (x1 / width).toFixed(4);
      const ny1 = (y1 / height).toFixed(4);
      const nx2 = (x2 / width).toFixed(4);
      const ny2 = (y2 / height).toFixed(4);
      return `M ${nx1} ${ny1} L ${nx2} ${ny1} L ${nx2} ${ny2} L ${nx1} ${ny2} Z`;
    })
    .join(' ');
}

/**
 * Splits a mid-ayah hollow-Thumun verse mask at `(thumunMarker.line, thumunMarker.cx)`
 * into exact `first_part` (before/including hollow ring) and `second_part` (after hollow ring).
 */
export function computeThumunSplitPortions(
  ayah: RawAyahMask,
  thumun: ThumunMarker,
  dims: PageDimensions,
  bounds: ContentBounds
): { first_part: SplitAyahPortionGeometry; second_part: SplitAyahPortionGeometry } | undefined {
  if (!ayah.segments || ayah.segments.length === 0) return undefined;

  const firstSegments: AyahLineSegment[] = [];
  const secondSegments: AyahLineSegment[] = [];
  const lineWidth = Math.max(1, bounds.x_max - bounds.x_min);
  const edgeSnapPx = 0.05 * lineWidth;

  for (const seg of ayah.segments) {
    if (seg.line < thumun.line) {
      firstSegments.push(seg);
    } else if (seg.line > thumun.line) {
      secondSegments.push(seg);
    } else {
      // Split along the marker's left boundary on `thumun.line` (RTL: right -> left)
      const [pxLeft, pyTop, pxRight, pyBottom] = seg.pixel_rect;
      const markerLeftEdge = Math.max(pxLeft, Math.min(pxRight, Math.round(thumun.cx - thumun.w / 2)));
      const remainingLeftPx = markerLeftEdge - pxLeft;

      if (remainingLeftPx <= edgeSnapPx) {
        // Marker sits at the left end of the line -> entire line belongs to first_part
        firstSegments.push(seg);
      } else {
        const splitPct = Math.max(
          0,
          Math.min(100, ((markerLeftEdge - bounds.x_min) / lineWidth) * 100)
        );
        const splitNorm = Math.round((markerLeftEdge / dims.width) * 10000) / 10000;

        if (pxRight - markerLeftEdge >= 12) {
          firstSegments.push({
            ...seg,
            end_pct: Math.round(splitPct * 1000) / 1000,
            x_left_norm: splitNorm,
            pixel_rect: [markerLeftEdge, pyTop, pxRight, pyBottom],
          });
        }

        secondSegments.push({
          ...seg,
          start_pct: Math.round(splitPct * 1000) / 1000,
          x_right_norm: splitNorm,
          pixel_rect: [pxLeft, pyTop, markerLeftEdge, pyBottom],
        });
      }
    }
  }

  if (firstSegments.length === 0 || secondSegments.length === 0) {
    return undefined;
  }

  return {
    first_part: {
      segments: firstSegments,
      svg_path: buildSvgPathFromSegments(firstSegments),
      normalized_svg_path: buildNormalizedSvgPathFromSegments(firstSegments, dims),
      line_length_units: computeLineLengthUnits(firstSegments),
    },
    second_part: {
      segments: secondSegments,
      svg_path: buildSvgPathFromSegments(secondSegments),
      normalized_svg_path: buildNormalizedSvgPathFromSegments(secondSegments, dims),
      line_length_units: computeLineLengthUnits(secondSegments),
    },
  };
}

export class CanonicalMushafMaskValidator implements MushafMaskValidator {
  constructor(private readonly surahCatalogProvider: (scheme: MushafZipManifest['numberingScheme']) => SurahMetadata[]) {}

  validateAndEnrich(
    manifest: MushafZipManifest,
    rawPages: RawMushafPageMask[]
  ): {
    report: MushafMaskValidationReport;
    enrichedPages: CanonicalMushafPageMask[];
  } {
    const issues: MaskValidationIssue[] = [];
    const catalog = this.surahCatalogProvider(manifest.numberingScheme);
    const expectedTotalAyahs = catalog.reduce((acc, s) => acc + s.ayahCount, 0);

    if (rawPages.length !== manifest.pageCount) {
      issues.push({
        code: 'PAGE_COUNT_MISMATCH',
        message: `Expected ${manifest.pageCount} mask pages, received ${rawPages.length}.`,
      });
    }

    const detectedCounts = new Array<number>(115).fill(0);
    const firstPageBySurah = new Array<number | null>(115).fill(null);
    const lastPageBySurah = new Array<number | null>(115).fill(null);

    let activeSurah = 0; // Increments across Surah headers (1..114)
    let pendingContinuation: { surah: number; ayah: number; page: number } | null = null;
    const enrichedPages: CanonicalMushafPageMask[] = [];

    for (let i = 0; i < rawPages.length; i++) {
      const canonicalPage = i + 1;
      const rawPage = rawPages[i];

      if (
        !rawPage.dimensions ||
        rawPage.dimensions.width <= 0 ||
        rawPage.dimensions.height <= 0
      ) {
        issues.push({
          code: 'INVALID_DIMENSIONS',
          canonicalPage,
          message: `Invalid page dimensions on page ${canonicalPage}.`,
        });
      }

      const headers = [...(rawPage.headers ?? [])].sort((a, b) => a.start_line - b.start_line);
      const rawAyahs = rawPage.ayahs ?? [];

      // Enrich headers with their target surah_number
      const enrichedHeaders = headers.map((h, hIdx) => {
        const targetSurah = activeSurah + hIdx + 1;
        const meta = catalog[targetSurah - 1];
        return {
          ...h,
          surah_number: targetSurah <= 114 ? targetSurah : undefined,
          surah_name_ar: meta?.nameAr,
        };
      });

      const enrichedAyahs: CanonicalAyahMask[] = [];

      for (let aIdx = 0; aIdx < rawAyahs.length; aIdx++) {
        const a = rawAyahs[aIdx];

        if (!a.svg_path || a.svg_path.trim().length === 0) {
          issues.push({
            code: 'EMPTY_SVG_PATH',
            canonicalPage,
            ayahIndex: a.ayah_index,
            message: `Empty svg_path on page ${canonicalPage}, ayah_index ${a.ayah_index}.`,
          });
        }

        for (const seg of a.segments ?? []) {
          if (
            seg.x_left_norm < -0.001 ||
            seg.x_right_norm > 1.001 ||
            seg.x_left_norm >= seg.x_right_norm ||
            seg.y_top_norm < -0.001 ||
            seg.y_bottom_norm > 1.001 ||
            seg.y_top_norm >= seg.y_bottom_norm
          ) {
            issues.push({
              code: 'BOUNDS_OUT_OF_RANGE',
              canonicalPage,
              ayahIndex: a.ayah_index,
              message: `Out-of-range segment normalized coordinates on page ${canonicalPage}, ayah_index ${a.ayah_index}.`,
            });
          }
          if (seg.start_pct <= seg.end_pct) {
            issues.push({
              code: 'SEGMENT_RTL_INVERTED',
              canonicalPage,
              ayahIndex: a.ayah_index,
              message: `RTL segment start_pct (${seg.start_pct}) <= end_pct (${seg.end_pct}) on page ${canonicalPage}.`,
            });
          }
        }

        if (!a.is_continuation_to_next_page && !a.marker) {
          issues.push({
            code: 'MARKER_MISSING_ON_COMPLETED_AYAH',
            canonicalPage,
            ayahIndex: a.ayah_index,
            message: `Completed ayah missing marker on page ${canonicalPage}, ayah_index ${a.ayah_index}.`,
          });
        }

        if (a.is_continuation_to_next_page) {
          if (aIdx !== rawAyahs.length - 1 || canonicalPage === rawPages.length) {
            issues.push({
              code: 'DANGLING_PAGE_CONTINUATION',
              canonicalPage,
              ayahIndex: a.ayah_index,
              message: `Continuation flag set on non-terminal ayah on page ${canonicalPage}.`,
            });
          }
          if (a.marker !== null) {
            issues.push({
              code: 'MARKER_PRESENT_ON_CONTINUATION',
              canonicalPage,
              ayahIndex: a.ayah_index,
              message: `Continuation segment on page ${canonicalPage} must have marker: null.`,
            });
          }
        }

        let surahNumber: number;
        let ayahNumber: number;
        let isContinuationFromPrev = false;

        if (pendingContinuation && aIdx === 0) {
          surahNumber = pendingContinuation.surah;
          ayahNumber = pendingContinuation.ayah;
          isContinuationFromPrev = true;
          if (!a.is_continuation_to_next_page) {
            detectedCounts[surahNumber] = ayahNumber;
            pendingContinuation = null;
          }
        } else {
          if (pendingContinuation && aIdx > 0) {
            pendingContinuation = null;
          }
          const refLineZeroBased = (a.marker ? a.marker.line : a.end_line) - 1;
          let passedHeaders = 0;
          for (const h of headers) {
            if (refLineZeroBased >= h.end_line) {
              passedHeaders++;
            }
          }

          if (headers.length > 0 || activeSurah > 0) {
            surahNumber = activeSurah + passedHeaders;
          } else if (a.surah_number) {
            surahNumber = a.surah_number;
          } else {
            surahNumber = 1;
          }

          if (surahNumber < 1 || surahNumber > 114) {
            issues.push({
              code: 'SURAH_HEADER_COUNT_MISMATCH',
              canonicalPage,
              ayahIndex: a.ayah_index,
              message: `Computed surah number ${surahNumber} out of 1..114 range on page ${canonicalPage}.`,
            });
            surahNumber = Math.max(1, Math.min(114, surahNumber));
          }

          const nextAyahNum = detectedCounts[surahNumber] + 1;
          ayahNumber = nextAyahNum;

          if (a.surah_number !== undefined && a.surah_number !== surahNumber) {
            issues.push({
              code: 'EXPLICIT_TAG_CONFLICT',
              canonicalPage,
              ayahIndex: a.ayah_index,
              message: `Explicit surah_number ${a.surah_number} conflicts with header-derived ${surahNumber}.`,
            });
          }
          if (a.ayah_number !== undefined && a.ayah_number !== ayahNumber) {
            issues.push({
              code: 'EXPLICIT_TAG_CONFLICT',
              canonicalPage,
              ayahIndex: a.ayah_index,
              message: `Explicit ayah_number ${a.ayah_number} conflicts with sequential ${ayahNumber} in Surah ${surahNumber}.`,
            });
          }

          if (a.is_continuation_to_next_page) {
            pendingContinuation = { surah: surahNumber, ayah: ayahNumber, page: canonicalPage };
          } else {
            detectedCounts[surahNumber] = ayahNumber;
          }
        }

        if (firstPageBySurah[surahNumber] === null) {
          firstPageBySurah[surahNumber] = canonicalPage;
        }
        lastPageBySurah[surahNumber] = canonicalPage;

        const surahMeta = catalog[surahNumber - 1];
        const lineLengthUnits = computeLineLengthUnits(a.segments ?? []);
        const splitPortions =
          a.has_thumun && a.thumun_marker
            ? computeThumunSplitPortions(a, a.thumun_marker, rawPage.dimensions, rawPage.content_bounds)
            : undefined;

        enrichedAyahs.push({
          ...a,
          surah_number: surahNumber,
          ayah_number: ayahNumber,
          surah_name_ar: surahMeta?.nameAr ?? a.surah_name_ar ?? '',
          surah_name_en: surahMeta?.nameEn ?? a.surah_name_en ?? '',
          ayah_key: `${surahNumber}:${ayahNumber}`,
          is_continuation_from_prev_page: isContinuationFromPrev,
          line_length_units: lineLengthUnits,
          ...(splitPortions ? { thumun_split_portions: splitPortions } : {}),
        });
      }

      activeSurah += headers.length;

      enrichedPages.push({
        ...rawPage,
        canonical_page_number: canonicalPage,
        headers: enrichedHeaders,
        ayahs: enrichedAyahs,
      });
    }

    if (pendingContinuation) {
      issues.push({
        code: 'DANGLING_PAGE_CONTINUATION',
        canonicalPage: pendingContinuation.page,
        message: `Unclosed page continuation at end of Mushaf (Surah ${pendingContinuation.surah}:${pendingContinuation.ayah}).`,
      });
    }

    const surahMismatches: SurahCountMismatch[] = [];
    let totalSurahsDetected = 0;
    let totalCompletedAyahs = 0;

    for (let s = 1; s <= 114; s++) {
      const detected = detectedCounts[s];
      const expected = catalog[s - 1]?.ayahCount ?? 0;
      if (detected > 0) totalSurahsDetected++;
      totalCompletedAyahs += detected;

      if (detected !== expected) {
        surahMismatches.push({
          surahNumber: s,
          surahNameAr: catalog[s - 1]?.nameAr ?? `Surah ${s}`,
          expectedCount: expected,
          detectedCount: detected,
          firstPage: firstPageBySurah[s],
          lastPage: lastPageBySurah[s],
        });
      }
    }

    if (surahMismatches.length > 0) {
      issues.push({
        code: 'SURAH_AYAH_COUNT_MISMATCH',
        message: `${surahMismatches.length} Surah(s) did not match canonical ${manifest.numberingScheme} verse counts.`,
      });
    }

    return {
      report: {
        valid: issues.length === 0 && surahMismatches.length === 0,
        numberingScheme: manifest.numberingScheme,
        totalPagesChecked: rawPages.length,
        totalSurahsDetected,
        totalCompletedAyahs,
        expectedTotalAyahs,
        surahMismatches,
        issues,
      },
      enrichedPages,
    };
  }
}
