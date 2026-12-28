'use client';

import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Bookmark } from 'lucide-react';
import { MushafPageRenderPayload } from '@/domain/content/providers';
import { MushafBookmark, MushafRecord } from '@/domain/deck/entities';
import { CanonicalAyahMask } from '@/domain/quran/mask-schema';
import { buildUnifiedSlabSvgPath } from '@/domain/quran/mask-slab';
import { AyahPortion } from '@/domain/quran/types';
import { MushafPageShimmer } from '@/presentation/design-system/LoadingShimmer';
import { LoadedImageMeta, MaskedAyahRule } from './mushaf-viewer-types';

export interface MushafLeafSurfaceProps {
  payload: MushafPageRenderPayload | null;
  mushaf: MushafRecord;
  side: 'right' | 'left';
  mode: 'preview' | 'examination';
  loadedUrls: Record<string, LoadedImageMeta>;
  markUrlLoaded: (url: string, naturalWidth?: number, naturalHeight?: number) => void;
  examinationMaskMap?: ReadonlyMap<string, MaskedAyahRule>;
  concealedAyahKeys: ReadonlySet<string>;
  selectedAyahKey: string | null;
  activeRecitingAyahKey: string | null;
  gooeyMasks: boolean;
  ayahBookmarksMap: ReadonlyMap<string, MushafBookmark>;
  pageBookmarksMap: ReadonlyMap<number, MushafBookmark>;
  onAyahClick: (ayahMask: CanonicalAyahMask, clickedPortion?: AyahPortion) => void;
  onTogglePageBookmark: (canonicalPage: number) => void;
}

/**
 * Renders one Mushaf page leaf with normalized aspect scaling, interactive SVG ayah
 * masks, optional gooey liquid concealment layer, and page-level bookmark toggle.
 */
export function MushafLeafSurface({
  payload,
  mushaf,
  side,
  mode,
  loadedUrls,
  markUrlLoaded,
  examinationMaskMap,
  concealedAyahKeys,
  selectedAyahKey,
  activeRecitingAyahKey,
  gooeyMasks,
  ayahBookmarksMap,
  pageBookmarksMap,
  onAyahClick,
  onTogglePageBookmark,
}: MushafLeafSurfaceProps) {
  const leafRef = useRef<HTMLDivElement | null>(null);
  const [leafSize, setLeafSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  useLayoutEffect(() => {
    const el = leafRef.current;
    if (!el) return;

    const updateSize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setLeafSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };

    updateSize();

    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => updateSize());
    ro.observe(el);
    return () => ro.disconnect();
  }, [payload?.canonicalPage]);

  const unifiedPaths = useMemo(() => {
    if (!payload) return null;
    const map = new Map<string, { full: string; firstPart?: string; secondPart?: string }>();
    for (const ayah of payload.mask.ayahs) {
      map.set(ayah.ayah_key, {
        full: buildUnifiedSlabSvgPath(ayah.segments, ayah.svg_path),
        firstPart: ayah.thumun_split_portions
          ? buildUnifiedSlabSvgPath(
              ayah.thumun_split_portions.first_part.segments,
              ayah.thumun_split_portions.first_part.svg_path
            )
          : undefined,
        secondPart: ayah.thumun_split_portions
          ? buildUnifiedSlabSvgPath(
              ayah.thumun_split_portions.second_part.segments,
              ayah.thumun_split_portions.second_part.svg_path
            )
          : undefined,
      });
    }
    return map;
  }, [payload]);

  const canonicalW =
    mushaf.defaultDimensions.width > 0 ? mushaf.defaultDimensions.width : 1488;
  const canonicalH =
    mushaf.defaultDimensions.height > 0 ? mushaf.defaultDimensions.height : 2207;

  if (!payload) {
    return (
      <div
        className={`mushaf-leaf-column ${
          side === 'right' ? 'mushaf-leaf-column-right' : ''
        }`}
      >
        <div
          className={`mushaf-leaf mushaf-leaf-${side}`}
          style={{
            aspectRatio: `${canonicalW} / ${canonicalH}`,
            color: 'var(--muted)',
          }}
        >
          —
        </div>
        <div className="mushaf-leaf-footer">—</div>
      </div>
    );
  }

  const { width, height } = payload.mask.dimensions;
  const gooeyFilterId = `ayah-gooey-${side}`;
  const imgMeta = payload.imageUrl ? loadedUrls[payload.imageUrl] : undefined;
  const isImgLoaded = Boolean(imgMeta);
  const pageRatio =
    imgMeta && imgMeta.w > 0 && imgMeta.h > 0
      ? imgMeta.w / imgMeta.h
      : width > 0 && height > 0
      ? width / height
      : canonicalW / canonicalH;

  let innerStyle: React.CSSProperties = { width: '100%', height: '100%' };
  if (leafSize.width > 0 && leafSize.height > 0) {
    const leafRatio = leafSize.width / leafSize.height;
    const baseW = leafRatio >= pageRatio ? leafSize.height * pageRatio : leafSize.width;
    const baseH = leafRatio >= pageRatio ? leafSize.height : leafSize.width / pageRatio;
    const scaleX = leafSize.width / baseW;
    const scaleY = leafSize.height / baseH;
    const needsScale = Math.abs(scaleX - 1) >= 0.002 || Math.abs(scaleY - 1) >= 0.002;
    if (needsScale) {
      innerStyle = {
        width: baseW,
        height: baseH,
        transform: `scale(${scaleX}, ${scaleY})`,
        transformOrigin: 'center center',
      };
    }
  }

  return (
    <div
      className={`mushaf-leaf-column ${
        side === 'right' ? 'mushaf-leaf-column-right' : ''
      }`}
    >
      <div
        ref={leafRef}
        className={`mushaf-leaf mushaf-leaf-${side}`}
        style={{ aspectRatio: `${canonicalW} / ${canonicalH}` }}
      >
        <MushafPageShimmer visible={!isImgLoaded} />

        <div className="mushaf-leaf-inner" style={innerStyle}>
          <img
            ref={(el) => {
              if (el && el.complete && el.naturalWidth > 0) {
                markUrlLoaded(payload.imageUrl, el.naturalWidth, el.naturalHeight);
              }
            }}
            src={payload.imageUrl}
            data-asset-kind={
              payload.assetKind ??
              (payload.imageUrl.toLowerCase().includes('.svg') ||
              mushaf.slug.startsWith('kfqc-')
                ? 'svg'
                : 'raster')
            }
            alt={`صفحة المصحف ${payload.canonicalPage}`}
            className="mushaf-page-img"
            draggable={false}
            onLoad={(e) => {
              const img = e.currentTarget;
              markUrlLoaded(payload.imageUrl, img.naturalWidth, img.naturalHeight);
            }}
            onError={() => markUrlLoaded(payload.imageUrl)}
            style={{
              objectFit: 'fill',
              opacity: isImgLoaded ? 1 : 0,
              transition: 'opacity 240ms var(--ease-out)',
            }}
          />

          <svg
            className="mushaf-svg-overlay"
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio="none"
            style={{
              opacity: isImgLoaded ? 1 : 0,
              transition: 'opacity 240ms var(--ease-out)',
            }}
          >
            {mode === 'examination' && gooeyMasks && (
              <defs>
                <filter
                  id={gooeyFilterId}
                  filterUnits="userSpaceOnUse"
                  x="0"
                  y="0"
                  width={width}
                  height={height}
                  colorInterpolationFilters="sRGB"
                >
                  <feGaussianBlur in="SourceGraphic" stdDeviation="15" result="blur" />
                  <feColorMatrix
                    in="blur"
                    mode="matrix"
                    values="
                      1 0 0 0 0
                      0 1 0 0 0
                      0 0 1 0 0
                      0 0 0 25 -10
                    "
                    result="goo"
                  />
                  <feComposite in="SourceGraphic" in2="goo" operator="atop" />
                </filter>
              </defs>
            )}

            {/* Layer 1: Interactive hover & click paths for visible / already-revealed Ayahs */}
            <g>
              {payload.mask.ayahs.map((ayah) => {
                const key = ayah.ayah_key;
                const slab = unifiedPaths?.get(key);
                const fullD = slab?.full ?? ayah.svg_path;
                const isSelected = selectedAyahKey === key && !concealedAyahKeys.has(key);
                const isReciting = activeRecitingAyahKey === key && !concealedAyahKeys.has(key);
                const examRule =
                  mode === 'examination' ? examinationMaskMap?.get(key) : undefined;

                if (
                  examRule &&
                  examRule.portion !== 'full' &&
                  ayah.thumun_split_portions
                ) {
                  const targetPart = examRule.portion;
                  const otherPart: AyahPortion =
                    targetPart === 'first_part' ? 'second_part' : 'first_part';
                  const targetPath =
                    targetPart === 'first_part'
                      ? slab?.firstPart ?? ayah.thumun_split_portions.first_part.svg_path
                      : slab?.secondPart ?? ayah.thumun_split_portions.second_part.svg_path;
                  const otherPath =
                    otherPart === 'first_part'
                      ? slab?.firstPart ?? ayah.thumun_split_portions.first_part.svg_path
                      : slab?.secondPart ?? ayah.thumun_split_portions.second_part.svg_path;
                  const isTargetRevealed = examRule.status === 'revealed';

                  return (
                    <g key={`inter-${payload.canonicalPage}-${ayah.ayah_index}`}>
                      <path
                        d={otherPath}
                        fill="transparent"
                        className={`ayah-mask-interactive ${
                          isSelected ? 'ayah-mask-selected' : ''
                        }`}
                        onClick={() => onAyahClick(ayah, otherPart)}
                      />
                      {(!gooeyMasks || isTargetRevealed) && (
                        <path
                          d={targetPath}
                          className={
                            isTargetRevealed
                              ? `ayah-mask-revealed ayah-mask-interactive ${
                                  isReciting ? 'ayah-mask-reciting' : ''
                                } ${isSelected ? 'ayah-mask-selected' : ''}`
                              : examRule.status === 'concealed_next'
                              ? 'ayah-mask-concealed-next'
                              : 'ayah-mask-concealed'
                          }
                          onClick={() => onAyahClick(ayah, targetPart)}
                        />
                      )}
                    </g>
                  );
                }

                if (examRule) {
                  const isRevealed = examRule.status === 'revealed';
                  if (gooeyMasks && !isRevealed) {
                    return null;
                  }
                  const cls = isRevealed
                    ? `ayah-mask-revealed ayah-mask-interactive ${
                        isReciting ? 'ayah-mask-reciting' : ''
                      } ${isSelected ? 'ayah-mask-selected' : ''}`
                    : examRule.status === 'concealed_next'
                    ? 'ayah-mask-concealed-next'
                    : 'ayah-mask-concealed';

                  return (
                    <path
                      key={`inter-${payload.canonicalPage}-${ayah.ayah_index}`}
                      d={fullD}
                      className={cls}
                      onClick={() => onAyahClick(ayah, 'full')}
                    />
                  );
                }

                const isBookmarked =
                  mode === 'preview' && ayahBookmarksMap.has(ayah.ayah_key);
                return (
                  <path
                    key={`inter-${payload.canonicalPage}-${ayah.ayah_index}`}
                    d={fullD}
                    fill="transparent"
                    className={`ayah-mask-interactive ${
                      isSelected
                        ? 'ayah-mask-selected'
                        : isBookmarked
                        ? 'ayah-mask-bookmarked'
                        : ''
                    }`}
                    onClick={() => onAyahClick(ayah)}
                  />
                );
              })}
            </g>

            {/* Layer 2: Gooey Liquid Green Mask Group */}
            {mode === 'examination' && gooeyMasks && examinationMaskMap && (
              <g filter={`url(#${gooeyFilterId})`}>
                {payload.mask.ayahs.map((ayah) => {
                  const examRule = examinationMaskMap.get(ayah.ayah_key);
                  if (!examRule) return null;

                  const slab = unifiedPaths?.get(ayah.ayah_key);
                  const dPath =
                    examRule.portion === 'first_part' && ayah.thumun_split_portions
                      ? slab?.firstPart ?? ayah.thumun_split_portions.first_part.svg_path
                      : examRule.portion === 'second_part' && ayah.thumun_split_portions
                      ? slab?.secondPart ?? ayah.thumun_split_portions.second_part.svg_path
                      : slab?.full ?? ayah.svg_path;

                  const isConcealed =
                    examRule.status === 'concealed' || examRule.status === 'concealed_next';
                  const blobCls =
                    examRule.status === 'concealed_next'
                      ? 'ayah-mask-gooey-blob-next'
                      : 'ayah-mask-gooey-blob';

                  return (
                    <path
                      key={`goo-${payload.canonicalPage}-${ayah.ayah_index}`}
                      d={dPath}
                      className={blobCls}
                      style={{
                        opacity: isConcealed ? 1 : 0,
                        pointerEvents: isConcealed ? 'auto' : 'none',
                        cursor: isConcealed ? 'not-allowed' : 'pointer',
                      }}
                    />
                  );
                })}
              </g>
            )}
          </svg>
        </div>
      </div>

      {/* Dedicated non-overlapping bottom page-number bar */}
      <div className="mushaf-leaf-footer" aria-label={`صفحة ${payload.canonicalPage}`}>
        <span>{payload.canonicalPage}</span>
        {mode === 'preview' && (
          <button
            type="button"
            className="mushaf-leaf-bookmark-btn"
            data-active={pageBookmarksMap.has(payload.canonicalPage) ? 'true' : 'false'}
            onClick={() => onTogglePageBookmark(payload.canonicalPage)}
            aria-label={
              pageBookmarksMap.has(payload.canonicalPage)
                ? `إزالة علامة الصفحة ${payload.canonicalPage}`
                : `حفظ علامة على الصفحة ${payload.canonicalPage}`
            }
            title={
              pageBookmarksMap.has(payload.canonicalPage)
                ? 'إزالة علامة الصفحة'
                : 'حفظ علامة على هذه الصفحة'
            }
          >
            <Bookmark
              size={13}
              fill={pageBookmarksMap.has(payload.canonicalPage) ? 'currentColor' : 'none'}
            />
          </button>
        )}
      </div>
    </div>
  );
}
