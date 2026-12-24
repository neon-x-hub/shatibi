'use client';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import * as Select from '@radix-ui/react-select';
import {
  Bookmark,
  BookMarked,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { MushafPageRenderPayload } from '@/domain/content/providers';
import { MushafBookmark, MushafRecord } from '@/domain/deck/entities';
import { CanonicalAyahMask } from '@/domain/quran/mask-schema';
import { buildUnifiedSlabSvgPath } from '@/domain/quran/mask-slab';
import { AyahPortion } from '@/domain/quran/types';
import {
  BrandLoadingState,
  MushafPageShimmer,
} from '@/presentation/design-system/LoadingShimmer';
import { AyahInfoSidePanel } from './AyahInfoSidePanel';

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

interface SpreadState {
  rightPage: MushafPageRenderPayload | null;
  leftPage: MushafPageRenderPayload | null;
}

const spreadCache = new Map<string, SpreadState>();

export function clearMushafSpreadCache(): void {
  spreadCache.clear();
}

function normalizeSpreadAnchor(page: number, maxPage: number): number {
  const clamped = Math.max(1, Math.min(maxPage, Math.round(page) || 1));
  return clamped % 2 === 1 ? clamped : clamped - 1;
}

interface LoadedImageMeta {
  w: number;
  h: number;
}

interface LeafSurfaceProps {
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

function MushafLeafSurface({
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
}: LeafSurfaceProps) {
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

  // Every page fills 100% width and height of the fixed canonical leaf container so pages with
  // varying remote dimensions normalize seamlessly while keeping SVG/raster art & masks aligned 1:1.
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
                {/* Exact SVG Gooey Filter adapted from gooey.html in page user-space */}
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

                // Split-ayah interactive paths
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

                // Full-ayah in examination mode
                if (examRule) {
                  const isRevealed = examRule.status === 'revealed';
                  if (gooeyMasks && !isRevealed) {
                    // Rendered in Gooey Layer 2 above so adjacent masks fuse & fade smoothly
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

                // Normal preview / outside-card interactive Ayah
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

            {/* Layer 2: Gooey Liquid Green Mask Group (keeps paths mounted so opacity 1 -> 0 melts smoothly!) */}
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

export function MushafSpreadViewer({
  mushaf,
  mode,
  currentPage,
  onPageChange,
  surahOptions = [],
  hizbOptions = [],
  examinationMaskMap,
  activeRecitingAyahKey = null,
  gooeyMasks = true,
  toolbarStartSlot,
  bottomDockSlot,
}: MushafSpreadViewerProps) {
  const spreadRightPage = normalizeSpreadAnchor(currentPage, mushaf.pageCount);
  const [spread, setSpread] = useState<SpreadState>({ rightPage: null, leftPage: null });
  const [loading, setLoading] = useState<boolean>(true);
  const [loadedUrls, setLoadedUrls] = useState<Record<string, LoadedImageMeta>>({});
  const [flipDirection, setFlipDirection] = useState<'idle' | 'next' | 'prev'>('idle');
  const [selectedAyahKey, setSelectedAyahKey] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<MushafBookmark[]>([]);
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const [bookmarkLabel, setBookmarkLabel] = useState('');
  const prevAnchorRef = useRef<number>(spreadRightPage);

  const markUrlLoaded = useCallback(
    (url: string, naturalWidth = 0, naturalHeight = 0) => {
      if (!url) return;
      setLoadedUrls((prev) => {
        const existing = prev[url];
        if (existing && (existing.w === naturalWidth || naturalWidth === 0)) {
          return prev;
        }
        return { ...prev, [url]: { w: naturalWidth, h: naturalHeight } };
      });
    },
    []
  );

  const fetchSpread = useCallback(
    async (anchorOddPage: number): Promise<SpreadState> => {
      const cacheKey = `${mushaf.id}:${anchorOddPage}`;
      const existing = spreadCache.get(cacheKey);
      if (existing) return existing;

      const res = await fetch(`/api/mushafs/${mushaf.id}/pages/${anchorOddPage}?spread=true`);
      if (!res.ok) throw new Error('Failed to load spread');
      const data = (await res.json()) as SpreadState;
      spreadCache.set(cacheKey, data);

      if (typeof window !== 'undefined') {
        if (data.rightPage?.imageUrl) {
          const imgR = new window.Image();
          imgR.src = data.rightPage.imageUrl;
        }
        if (data.leftPage?.imageUrl) {
          const imgL = new window.Image();
          imgL.src = data.leftPage.imageUrl;
        }
      }
      return data;
    },
    [mushaf.id]
  );

  useEffect(() => {
    if (prevAnchorRef.current !== spreadRightPage) {
      setFlipDirection(spreadRightPage > prevAnchorRef.current ? 'next' : 'prev');
      prevAnchorRef.current = spreadRightPage;
      const timer = setTimeout(() => setFlipDirection('idle'), 240);
      return () => clearTimeout(timer);
    }
  }, [spreadRightPage]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    fetchSpread(spreadRightPage)
      .then((data) => {
        if (cancelled) return;
        setSpread(data);
        setLoading(false);

        if (spreadRightPage + 2 <= mushaf.pageCount) {
          fetchSpread(spreadRightPage + 2).catch(() => {});
        }
        if (spreadRightPage - 2 >= 1) {
          fetchSpread(spreadRightPage - 2).catch(() => {});
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fetchSpread, mushaf.pageCount, spreadRightPage]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (spreadRightPage + 2 <= mushaf.pageCount) {
          onPageChange(spreadRightPage + 2);
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (spreadRightPage - 2 >= 1) {
          onPageChange(spreadRightPage - 2);
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [mushaf.pageCount, onPageChange, spreadRightPage]);

  const concealedAyahKeys = useMemo(() => {
    const s = new Set<string>();
    if (mode === 'examination' && examinationMaskMap) {
      for (const [key, rule] of examinationMaskMap.entries()) {
        if (rule.status === 'concealed' || rule.status === 'concealed_next') {
          s.add(key);
        }
      }
    }
    return s;
  }, [examinationMaskMap, mode]);

  const selectedTarget = useMemo(() => {
    if (!selectedAyahKey) return null;
    if (concealedAyahKeys.has(selectedAyahKey)) return null;
    const [surahStr, ayahStr] = selectedAyahKey.split(':');
    return {
      surah: Number(surahStr),
      ayah: Number(ayahStr),
      scheme: mushaf.numberingScheme,
    };
  }, [concealedAyahKeys, mushaf.numberingScheme, selectedAyahKey]);

  const selectedAyahPage = useMemo(() => {
    if (!selectedAyahKey) return spreadRightPage;
    if (spread.rightPage?.mask.ayahs.some((a) => a.ayah_key === selectedAyahKey)) {
      return spread.rightPage.canonicalPage;
    }
    if (spread.leftPage?.mask.ayahs.some((a) => a.ayah_key === selectedAyahKey)) {
      return spread.leftPage.canonicalPage;
    }
    return spreadRightPage;
  }, [selectedAyahKey, spread.leftPage, spread.rightPage, spreadRightPage]);

  useEffect(() => {
    if (mode !== 'preview') return;
    let cancelled = false;
    fetch(`/api/mushafs/${mushaf.id}/bookmarks`)
      .then((r) => (r.ok ? r.json() : { bookmarks: [] }))
      .then((data: { bookmarks?: MushafBookmark[] }) => {
        if (!cancelled) setBookmarks(data.bookmarks ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [mode, mushaf.id]);

  const pageBookmarksMap = useMemo(() => {
    const map = new Map<number, MushafBookmark>();
    for (const b of bookmarks) {
      if (b.kind === 'page') map.set(b.canonicalPage, b);
    }
    return map;
  }, [bookmarks]);

  const ayahBookmarksMap = useMemo(() => {
    const map = new Map<string, MushafBookmark>();
    for (const b of bookmarks) {
      if (b.kind === 'ayah' && b.surah && b.ayah) {
        map.set(`${b.surah}:${b.ayah}`, b);
      }
    }
    return map;
  }, [bookmarks]);

  const upsertBookmarkLocal = useCallback((saved: MushafBookmark) => {
    setBookmarks((prev) => {
      const idx = prev.findIndex((x) => x.id === saved.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = saved;
        return next;
      }
      return [saved, ...prev];
    });
  }, []);

  const deleteBookmark = useCallback(
    async (bookmarkId: string) => {
      setBookmarks((prev) => prev.filter((b) => b.id !== bookmarkId));
      await fetch(`/api/mushafs/${mushaf.id}/bookmarks/${bookmarkId}`, {
        method: 'DELETE',
      }).catch(() => {});
    },
    [mushaf.id]
  );

  const togglePageBookmark = useCallback(
    async (canonicalPage: number, label?: string) => {
      const cleanLabel = label?.trim();
      const existing = pageBookmarksMap.get(canonicalPage);
      if (existing && !cleanLabel) {
        await deleteBookmark(existing.id);
        return;
      }
      const res = await fetch(`/api/mushafs/${mushaf.id}/bookmarks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'page',
          canonicalPage,
          ...(cleanLabel ? { label: cleanLabel } : {}),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { bookmark: MushafBookmark };
        upsertBookmarkLocal(data.bookmark);
      }
    },
    [deleteBookmark, mushaf.id, pageBookmarksMap, upsertBookmarkLocal]
  );

  const toggleAyahBookmark = useCallback(
    async (surah: number, ayah: number, canonicalPage: number, label?: string) => {
      const cleanLabel = label?.trim();
      const existing = ayahBookmarksMap.get(`${surah}:${ayah}`);
      if (existing && !cleanLabel) {
        await deleteBookmark(existing.id);
        return;
      }
      const res = await fetch(`/api/mushafs/${mushaf.id}/bookmarks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'ayah',
          canonicalPage,
          surah,
          ayah,
          ...(cleanLabel ? { label: cleanLabel } : {}),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { bookmark: MushafBookmark };
        upsertBookmarkLocal(data.bookmark);
      }
    },
    [ayahBookmarksMap, deleteBookmark, mushaf.id, upsertBookmarkLocal]
  );

  const handleAyahClick = useCallback(
    (ayahMask: CanonicalAyahMask, clickedPortion?: AyahPortion) => {
      const key = ayahMask.ayah_key;
      if (mode === 'examination' && examinationMaskMap) {
        const rule = examinationMaskMap.get(key);
        if (rule && (rule.status === 'concealed' || rule.status === 'concealed_next')) {
          if (rule.portion === 'full' || !clickedPortion || rule.portion === clickedPortion) {
            return;
          }
        }
      }
      setSelectedAyahKey((prev) => (prev === key ? null : key));
    },
    [examinationMaskMap, mode]
  );

  const activeSurahOnRight = spread.rightPage?.mask.ayahs[0]?.surah_number;

  return (
    <div className="mushaf-workspace">
      {/* Top Player Control Bar */}
      <div className="mushaf-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          {toolbarStartSlot ?? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <span
                style={{
                  fontWeight: 800,
                  fontSize: 15.5,
                  color: 'var(--primary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {mushaf.title}
              </span>
              <span className="badge" style={{ fontSize: 12, whiteSpace: 'nowrap', flexShrink: 0 }}>
                ص {spreadRightPage} – {Math.min(mushaf.pageCount, spreadRightPage + 1)} من{' '}
                {mushaf.pageCount}
              </span>
            </div>
          )}
        </div>

        {/* Spread Navigation Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ height: 32, padding: '0 8px' }}
            disabled={spreadRightPage <= 1}
            onClick={() => onPageChange(1)}
            title="أول المصحف"
          >
            <ChevronsRight size={16} />
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ height: 32, padding: '0 10px' }}
            disabled={spreadRightPage <= 1}
            onClick={() => onPageChange(Math.max(1, spreadRightPage - 2))}
            title="الصفحتان السابقتان (→)"
          >
            <ChevronRight size={16} />
            السابق
          </button>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              background: 'var(--bg)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-sm)',
              padding: '0 8px',
              height: 32,
            }}
          >
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>صفحة</span>
            <input
              type="number"
              min={1}
              max={mushaf.pageCount}
              value={currentPage}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (v >= 1 && v <= mushaf.pageCount) onPageChange(v);
              }}
              style={{
                width: 48,
                border: 0,
                background: 'transparent',
                textAlign: 'center',
                fontWeight: 700,
                fontSize: 13.5,
                outline: 'none',
              }}
            />
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            style={{ height: 32, padding: '0 10px' }}
            disabled={spreadRightPage + 2 > mushaf.pageCount}
            onClick={() => onPageChange(Math.min(mushaf.pageCount, spreadRightPage + 2))}
            title="الصفحتان التاليتان (←)"
          >
            التالي
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ height: 32, padding: '0 8px' }}
            disabled={spreadRightPage + 2 > mushaf.pageCount}
            onClick={() => onPageChange(mushaf.pageCount)}
            title="آخر المصحف"
          >
            <ChevronsLeft size={16} />
          </button>
        </div>

        {/* Quick Jump Selectors (Surah & Hizb) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {surahOptions.length > 0 && (
            <Select.Root
              dir="rtl"
              value={activeSurahOnRight ? String(activeSurahOnRight) : ''}
              onValueChange={(val) => {
                const sNum = Number(val);
                const found = surahOptions.find((s) => s.number === sNum);
                if (found) onPageChange(found.startPage);
              }}
            >
              <Select.Trigger
                aria-label="الانتقال إلى سورة"
                className="select-field radix-select-trigger"
                style={{ height: 32, padding: '2px 10px', width: 160, fontSize: 13 }}
              >
                <Select.Value placeholder="اختر سورة..." />
                <Select.Icon asChild>
                  <ChevronDown size={14} color="var(--muted)" style={{ flexShrink: 0 }} />
                </Select.Icon>
              </Select.Trigger>

              <Select.Portal>
                <Select.Content
                  className="radix-select-content"
                  position="popper"
                  sideOffset={6}
                  style={{ minWidth: 210, maxHeight: 320, overflowY: 'auto' }}
                >
                  <Select.Viewport>
                    {surahOptions.map((s) => (
                      <Select.Item
                        key={s.number}
                        value={String(s.number)}
                        className="radix-select-item"
                        style={{ justifyContent: 'space-between' }}
                      >
                        <Select.ItemText>
                          {s.number}. سورة {s.nameAr}
                        </Select.ItemText>
                        <Select.ItemIndicator asChild>
                          <Check size={14} color="var(--primary)" style={{ flexShrink: 0 }} />
                        </Select.ItemIndicator>
                      </Select.Item>
                    ))}
                  </Select.Viewport>
                </Select.Content>
              </Select.Portal>
            </Select.Root>
          )}

          {hizbOptions.length > 0 && (
            <Select.Root
              dir="rtl"
              value=""
              onValueChange={(val) => {
                const hNum = Number(val);
                const found = hizbOptions.find((h) => h.hizb === hNum);
                if (found && found.canonicalPage >= 1) {
                  onPageChange(found.canonicalPage);
                }
              }}
            >
              <Select.Trigger
                aria-label="الانتقال إلى حزب"
                className="select-field radix-select-trigger"
                style={{ height: 32, padding: '2px 10px', width: 170, fontSize: 13 }}
              >
                <Select.Value placeholder="انتقال إلى الحزب..." />
                <Select.Icon asChild>
                  <ChevronDown size={14} color="var(--muted)" style={{ flexShrink: 0 }} />
                </Select.Icon>
              </Select.Trigger>

              <Select.Portal>
                <Select.Content
                  className="radix-select-content"
                  position="popper"
                  sideOffset={6}
                  style={{ minWidth: 240, maxHeight: 320, overflowY: 'auto' }}
                >
                  <Select.Viewport>
                    {hizbOptions.map((h) => (
                      <Select.Item
                        key={h.hizb}
                        value={String(h.hizb)}
                        className="radix-select-item"
                      >
                        <Select.ItemText>{h.labelAr}</Select.ItemText>
                      </Select.Item>
                    ))}
                  </Select.Viewport>
                </Select.Content>
              </Select.Portal>
            </Select.Root>
          )}

          {mode === 'preview' && (
            <Popover.Root open={bookmarksOpen} onOpenChange={setBookmarksOpen}>
              <Popover.Trigger asChild>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 32, padding: '0 10px', fontSize: 13 }}
                  title="إدارة العلامات المحفوظة"
                >
                  <Bookmark
                    size={14}
                    color={bookmarks.length > 0 ? 'var(--accent)' : 'currentColor'}
                    fill={bookmarks.length > 0 ? 'var(--accent)' : 'none'}
                  />
                  <span>العلامات</span>
                  {bookmarks.length > 0 && (
                    <span
                      style={{
                        fontSize: 11.5,
                        fontWeight: 700,
                        padding: '1px 6px',
                        borderRadius: 999,
                        background: 'var(--elevated)',
                        color: 'var(--primary)',
                      }}
                    >
                      {bookmarks.length}
                    </span>
                  )}
                </button>
              </Popover.Trigger>

              <Popover.Portal>
                <Popover.Content
                  className="radix-popover-content"
                  align="end"
                  sideOffset={8}
                  dir="rtl"
                  style={{ width: 310, padding: 12 }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 10,
                    }}
                  >
                    <span style={{ fontWeight: 800, fontSize: 13.5, color: 'var(--primary)' }}>
                      علامات المصحف
                    </span>
                    <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                      {bookmarks.length} محفوظة
                    </span>
                  </div>

                  {/* Quick-add for active spread pages / selected ayah */}
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      padding: 8,
                      marginBottom: 10,
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <input
                      type="text"
                      className="input-field"
                      placeholder="ملاحظة قصيرة (اختياري)..."
                      value={bookmarkLabel}
                      onChange={(e) => setBookmarkLabel(e.target.value)}
                      maxLength={60}
                      style={{ height: 30, fontSize: 12.5, padding: '4px 9px' }}
                    />
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {spread.rightPage && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ height: 28, padding: '0 8px', fontSize: 12, flex: 1 }}
                          onClick={async () => {
                            await togglePageBookmark(
                              spread.rightPage!.canonicalPage,
                              bookmarkLabel
                            );
                            setBookmarkLabel('');
                          }}
                        >
                          <Plus size={13} />
                          ص {spread.rightPage.canonicalPage}
                        </button>
                      )}
                      {spread.leftPage && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ height: 28, padding: '0 8px', fontSize: 12, flex: 1 }}
                          onClick={async () => {
                            await togglePageBookmark(
                              spread.leftPage!.canonicalPage,
                              bookmarkLabel
                            );
                            setBookmarkLabel('');
                          }}
                        >
                          <Plus size={13} />
                          ص {spread.leftPage.canonicalPage}
                        </button>
                      )}
                      {selectedTarget && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ height: 28, padding: '0 8px', fontSize: 12, width: '100%' }}
                          onClick={async () => {
                            await toggleAyahBookmark(
                              selectedTarget.surah,
                              selectedTarget.ayah,
                              selectedAyahPage,
                              bookmarkLabel
                            );
                            setBookmarkLabel('');
                          }}
                        >
                          <BookMarked size={13} color="var(--accent)" />
                          حفظ الآية {selectedTarget.surah}:{selectedTarget.ayah}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Saved marks list */}
                  {bookmarks.length === 0 ? (
                    <div
                      style={{
                        textAlign: 'center',
                        padding: '14px 8px',
                        fontSize: 12.5,
                        color: 'var(--muted)',
                      }}
                    >
                      لا توجد علامات محفوظة لهذا المصحف بعد.
                    </div>
                  ) : (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                        maxHeight: 240,
                        overflowY: 'auto',
                      }}
                    >
                      {bookmarks.map((b) => (
                        <div
                          key={b.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            padding: '6px 8px',
                            borderRadius: 'var(--radius-sm)',
                            border: '1px solid var(--border-subtle)',
                            background: 'var(--surface)',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onPageChange(b.canonicalPage);
                              if (b.kind === 'ayah' && b.surah && b.ayah) {
                                setSelectedAyahKey(`${b.surah}:${b.ayah}`);
                              }
                              setBookmarksOpen(false);
                            }}
                            style={{
                              flex: 1,
                              minWidth: 0,
                              border: 0,
                              background: 'transparent',
                              padding: 0,
                              textAlign: 'right',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                            }}
                          >
                            {b.kind === 'ayah' ? (
                              <BookMarked
                                size={14}
                                color="var(--accent)"
                                style={{ flexShrink: 0 }}
                              />
                            ) : (
                              <Bookmark
                                size={14}
                                color="var(--primary)"
                                style={{ flexShrink: 0 }}
                              />
                            )}
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  fontSize: 13,
                                  fontWeight: 700,
                                  color: 'var(--text)',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {b.kind === 'ayah'
                                  ? `${b.surahNameAr ? `سورة ${b.surahNameAr}` : `سورة ${b.surah}`} • الآية ${b.ayah}`
                                  : `صفحة ${b.canonicalPage}`}
                              </div>
                              {(b.kind === 'ayah' || b.label) && (
                                <div
                                  style={{
                                    fontSize: 11.5,
                                    color: 'var(--muted)',
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                  }}
                                >
                                  {b.kind === 'ayah' ? `ص ${b.canonicalPage}` : ''}
                                  {b.kind === 'ayah' && b.label ? ' • ' : ''}
                                  {b.label ?? ''}
                                </div>
                              )}
                            </div>
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={() => deleteBookmark(b.id)}
                            style={{
                              width: 26,
                              height: 26,
                              padding: 0,
                              color: 'var(--muted)',
                              flexShrink: 0,
                            }}
                            aria-label="حذف العلامة"
                            title="حذف العلامة"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>
          )}

          {mode === 'preview' && (
            <span
              style={{
                fontSize: 12,
                color: 'var(--muted)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <Sparkles size={13} color="var(--accent)" />
              انقر أي آية للتفسير والتلاوة
            </span>
          )}
        </div>
      </div>

      {/* Main Open Two-Page Book Spread */}
      <div className="mushaf-stage-area">
        {loading && !spread.rightPage ? (
          <BrandLoadingState text="جاري فتح صفحات المصحف الشريف..." size="md" />
        ) : (
          <div className="mushaf-book-frame" data-flipping={flipDirection}>
            <MushafLeafSurface
              payload={spread.rightPage}
              mushaf={mushaf}
              side="right"
              mode={mode}
              loadedUrls={loadedUrls}
              markUrlLoaded={markUrlLoaded}
              examinationMaskMap={examinationMaskMap}
              concealedAyahKeys={concealedAyahKeys}
              selectedAyahKey={selectedAyahKey}
              activeRecitingAyahKey={activeRecitingAyahKey}
              gooeyMasks={gooeyMasks}
              ayahBookmarksMap={ayahBookmarksMap}
              pageBookmarksMap={pageBookmarksMap}
              onAyahClick={handleAyahClick}
              onTogglePageBookmark={togglePageBookmark}
            />
            <MushafLeafSurface
              payload={spread.leftPage}
              mushaf={mushaf}
              side="left"
              mode={mode}
              loadedUrls={loadedUrls}
              markUrlLoaded={markUrlLoaded}
              examinationMaskMap={examinationMaskMap}
              concealedAyahKeys={concealedAyahKeys}
              selectedAyahKey={selectedAyahKey}
              activeRecitingAyahKey={activeRecitingAyahKey}
              gooeyMasks={gooeyMasks}
              ayahBookmarksMap={ayahBookmarksMap}
              pageBookmarksMap={pageBookmarksMap}
              onAyahClick={handleAyahClick}
              onTogglePageBookmark={togglePageBookmark}
            />
          </div>
        )}
      </div>

      {/* Sliding Side Panel for Tafseer / Tilawah / Mutashabihat */}
      <AyahInfoSidePanel
        mushafId={mushaf.id}
        target={selectedTarget}
        onClose={() => setSelectedAyahKey(null)}
        concealedAyahKeys={concealedAyahKeys}
        onJumpToPage={(page, highlightKey) => {
          onPageChange(page);
          if (highlightKey) setSelectedAyahKey(highlightKey);
        }}
        isBookmarked={
          mode === 'preview' && selectedTarget
            ? ayahBookmarksMap.has(`${selectedTarget.surah}:${selectedTarget.ayah}`)
            : false
        }
        onToggleBookmark={
          mode === 'preview' && selectedTarget
            ? () =>
                toggleAyahBookmark(
                  selectedTarget.surah,
                  selectedTarget.ayah,
                  selectedAyahPage
                )
            : undefined
        }
      />

      {bottomDockSlot}
    </div>
  );
}
