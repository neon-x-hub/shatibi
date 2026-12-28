'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Select from '@radix-ui/react-select';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';
import { MushafBookmark } from '@/domain/deck/entities';
import { CanonicalAyahMask } from '@/domain/quran/mask-schema';
import { AyahPortion } from '@/domain/quran/types';
import { BrandLoadingState } from '@/presentation/design-system/LoadingShimmer';
import { AyahInfoSidePanel } from './AyahInfoSidePanel';
import { MushafBookmarksPopover } from './MushafBookmarksPopover';
import { MushafLeafSurface } from './MushafLeafSurface';
import { MushafSearchBox } from './MushafSearchBox';
import {
  HizbNavOption,
  LoadedImageMeta,
  MaskedAyahRule,
  MushafSpreadViewerProps,
  SpreadState,
  SurahNavOption,
  normalizeSpreadAnchor,
} from './mushaf-viewer-types';

export type {
  HizbNavOption,
  MaskedAyahRule,
  MushafSpreadViewerProps,
  SurahNavOption,
};

const spreadCache = new Map<string, SpreadState>();

export function clearMushafSpreadCache(): void {
  spreadCache.clear();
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

        {/* Quick Jump Selectors (Surah & Hizb) + Search & Bookmarks (Preview only) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {mode === 'preview' && (
            <MushafSearchBox
              mushafId={mushaf.id}
              onSelectResult={(res) => {
                onPageChange(res.canonicalPage);
                if (res.matchType === 'ayah' || res.matchType === 'reference') {
                  setSelectedAyahKey(`${res.surah}:${res.ayah}`);
                } else {
                  setSelectedAyahKey(null);
                }
              }}
            />
          )}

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
            <MushafBookmarksPopover
              bookmarks={bookmarks}
              rightPageNumber={spread.rightPage?.canonicalPage}
              leftPageNumber={spread.leftPage?.canonicalPage}
              selectedTarget={selectedTarget}
              selectedAyahPage={selectedAyahPage}
              onTogglePageBookmark={togglePageBookmark}
              onToggleAyahBookmark={toggleAyahBookmark}
              onDeleteBookmark={deleteBookmark}
              onSelectBookmark={(b) => {
                onPageChange(b.canonicalPage);
                if (b.kind === 'ayah' && b.surah && b.ayah) {
                  setSelectedAyahKey(`${b.surah}:${b.ayah}`);
                }
              }}
            />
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
