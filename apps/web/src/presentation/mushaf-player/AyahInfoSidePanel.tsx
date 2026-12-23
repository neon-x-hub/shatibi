'use client';

import React, { useEffect, useMemo, useState } from 'react';
import * as Select from '@radix-ui/react-select';
import * as Tabs from '@radix-ui/react-tabs';
import { Bookmark, BookOpenText, Check, ChevronDown, ExternalLink, GitCompareArrows, Volume2, X } from 'lucide-react';
import {
  AyahMutashabihatProfile,
  Reciter,
  TafseerSource,
} from '@/domain/content/providers';
import {
  AyahNumberingScheme,
  QiraahRiwayah,
  QualifiedAyahRef,
  RIWAYAH_LABELS_AR,
  SCHEME_LABELS_AR,
} from '@/domain/quran/types';
import { BrandLoadingState } from '@/presentation/design-system/LoadingShimmer';
import { TilawahAudioPlayer } from './TilawahAudioPlayer';

interface SelectedAyahTarget {
  surah: number;
  ayah: number;
  scheme: AyahNumberingScheme;
}

interface AyahApiPayload {
  ref: QualifiedAyahRef;
  surahNameAr: string;
  verseTextAr: string;
  tafseerSources: TafseerSource[];
  tafseerResolution: {
    source: TafseerSource;
    kufiRefs: QualifiedAyahRef[];
  } | null;
  reciters: Reciter[];
  activeReciterId?: string;
  audio: {
    audioUrl: string;
    isRiwayahExactMatch: boolean;
    resolvedRef: QualifiedAyahRef;
  } | null;
  mutashabihat: AyahMutashabihatProfile | null;
}

const clientTafseerCache = new Map<string, string>();

const TIER_LABELS: Record<AyahMutashabihatProfile['tier'], { label: string; color: string }> = {
  low: { label: 'تشابه منخفض', color: 'var(--secondary)' },
  moderate: { label: 'تشابه متوسط', color: 'var(--warning)' },
  high: { label: 'تشابه مرتفع', color: '#B85D19' },
  extreme: { label: 'تشابه شديد جداً', color: 'var(--danger)' },
};

export interface AyahInfoSidePanelProps {
  mushafId: string;
  target: SelectedAyahTarget | null;
  onClose: () => void;
  onJumpToPage?: (canonicalPage: number, highlightAyahKey?: string) => void;
  /** In examination mode, any unrevealed card ayah keys are redacted in Mutashabihat! */
  concealedAyahKeys?: ReadonlySet<string>;
  isBookmarked?: boolean;
  onToggleBookmark?: () => void;
}

export function AyahInfoSidePanel({
  mushafId,
  target,
  onClose,
  onJumpToPage,
  concealedAyahKeys,
  isBookmarked = false,
  onToggleBookmark,
}: AyahInfoSidePanelProps) {
  const [activeTab, setActiveTab] = useState<'tafseer' | 'tilawah' | 'mutashabihat'>('tafseer');
  const [selectedTafseerId, setSelectedTafseerId] = useState<string>('38');
  const [selectedReciterId, setSelectedReciterId] = useState<string | null>(null);
  const [payload, setPayload] = useState<AyahApiPayload | null>(null);
  const [tafseerText, setTafseerText] = useState<string>('');
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [loadingTafseer, setLoadingTafseer] = useState(false);
  const [tafseerError, setTafseerError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    let cancelled = false;
    setLoadingMeta(true);

    const reciterParam = selectedReciterId
      ? `&reciterId=${encodeURIComponent(selectedReciterId)}`
      : '';

    fetch(
      `/api/ayah/${target.surah}/${target.ayah}?scheme=${target.scheme}&mushafId=${encodeURIComponent(
        mushafId
      )}&tafseerId=${encodeURIComponent(selectedTafseerId)}${reciterParam}`
    )
      .then((r) => r.json())
      .then((data: AyahApiPayload) => {
        if (cancelled) return;
        setPayload(data);
        if (!selectedReciterId && data.activeReciterId) {
          setSelectedReciterId(data.activeReciterId);
        }
        setLoadingMeta(false);
      })
      .catch(() => {
        if (!cancelled) setLoadingMeta(false);
      });

    return () => {
      cancelled = true;
    };
  }, [mushafId, target, selectedTafseerId, selectedReciterId]);

  // Fetch Tafseer text directly from spa5k/tafsir_api jsDelivr CDN using Kufi-mapped coordinates
  useEffect(() => {
    const resolution = payload?.tafseerResolution;
    if (!resolution) return;

    let cancelled = false;
    const { source, kufiRefs } = resolution;

    async function loadFromCdn() {
      setLoadingTafseer(true);
      setTafseerError(null);
      try {
        const chunks: string[] = [];
        for (const kRef of kufiRefs) {
          const cacheKey = `${source.slug}:${kRef.surah}:${kRef.ayah}`;
          let cached = clientTafseerCache.get(cacheKey);
          if (!cached) {
            const singleUrl = `https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/${source.slug}/${kRef.surah}/${kRef.ayah}.json`;
            const res = await fetch(singleUrl);
            if (res.ok) {
              const json = (await res.json()) as { text?: string };
              cached = json.text?.trim() ?? '';
            } else {
              // Fallback to per-surah file if single-ayah file isn't present for an edition
              const surahUrl = `https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/${source.slug}/${kRef.surah}.json`;
              const sRes = await fetch(surahUrl);
              if (sRes.ok) {
                const sJson = (await sRes.json()) as {
                  ayahs?: Array<{ ayah: number; text: string }>;
                };
                cached = sJson.ayahs?.find((x) => x.ayah === kRef.ayah)?.text?.trim() ?? '';
              }
            }
            if (cached) clientTafseerCache.set(cacheKey, cached);
          }
          if (cached) chunks.push(cached);
        }
        if (!cancelled) {
          setTafseerText(chunks.join('\n\n'));
          if (chunks.length === 0) {
            setTafseerError('لم يُعثر على نص التفسير لهذه الآية في المصدر المحدد.');
          }
        }
      } catch {
        if (!cancelled) {
          setTafseerError('تعذّر الاتصال بخادم التفسير (jsDelivr CDN). تأكد من الاتصال بالإنترنت.');
        }
      } finally {
        if (!cancelled) setLoadingTafseer(false);
      }
    }

    loadFromCdn();
    return () => {
      cancelled = true;
    };
  }, [payload?.tafseerResolution]);

  // Group Tafseer sources by language for clean language sorting
  const sourcesByLanguage = useMemo(() => {
    const map = new Map<string, TafseerSource[]>();
    for (const src of payload?.tafseerSources ?? []) {
      const list = map.get(src.languageName) ?? [];
      list.push(src);
      map.set(src.languageName, list);
    }
    return Array.from(map.entries());
  }, [payload?.tafseerSources]);

  // Group reciters by Riwayah
  const recitersByRiwayah = useMemo(() => {
    const map = new Map<QiraahRiwayah, Reciter[]>();
    for (const reciter of payload?.reciters ?? []) {
      const list = map.get(reciter.riwayah) ?? [];
      list.push(reciter);
      map.set(reciter.riwayah, list);
    }
    return Array.from(map.entries());
  }, [payload?.reciters]);

  if (!target) return null;

  const activeTafseerSource = payload?.tafseerResolution?.source;
  const activeReciter =
    payload?.reciters?.find((r) => r.id === (selectedReciterId ?? payload.activeReciterId)) ??
    payload?.reciters?.[0] ??
    null;
  const activeRiwayahLabelAr = activeReciter
    ? `${RIWAYAH_LABELS_AR[activeReciter.riwayah]} • ${SCHEME_LABELS_AR[activeReciter.nativeScheme]}`
    : 'رواية ورش عن نافع (من طريق الأزرق) • العدّ الكوفي (٦٢٣٦ آية)';

  return (
    <aside className="ayah-side-panel" aria-label="لوحة معلومات الآية">
      {/* Header */}
      <div
        style={{
          padding: '14px 18px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg)',
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <span className="badge" style={{ background: 'var(--primary)', color: '#FBF9F4' }}>
              سورة {payload?.surahNameAr || target.surah} • الآية {target.ayah}
            </span>
          </div>
          {payload?.verseTextAr && (
            <p
              style={{
                margin: 0,
                fontSize: 16.5,
                lineHeight: 1.85,
                color: 'var(--text)',
                fontWeight: 500,
                maxHeight: 112,
                overflowY: 'auto',
              }}
            >
              ﴿ {payload.verseTextAr} ﴾
            </p>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
          {onToggleBookmark && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onToggleBookmark}
              style={{
                padding: 6,
                height: 32,
                width: 32,
                color: isBookmarked ? 'var(--accent)' : 'var(--muted)',
              }}
              aria-label={isBookmarked ? 'إزالة علامة الآية' : 'حفظ علامة على الآية'}
              title={isBookmarked ? 'إزالة علامة الآية' : 'حفظ علامة على الآية'}
            >
              <Bookmark size={17} fill={isBookmarked ? 'currentColor' : 'none'} />
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onClose}
            style={{ padding: 6, height: 32, width: 32 }}
            aria-label="إغلاق اللوحة"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Radix Tabs */}
      <Tabs.Root
        dir="rtl"
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as typeof activeTab)}
        style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}
      >
        <Tabs.List
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            borderBottom: '1px solid var(--border)',
            background: 'var(--surface)',
            padding: '6px 12px',
            gap: 6,
          }}
        >
          <Tabs.Trigger
            value="tafseer"
            className="btn"
            style={{
              height: 34,
              background: activeTab === 'tafseer' ? 'var(--elevated)' : 'transparent',
              color: activeTab === 'tafseer' ? 'var(--primary)' : 'var(--muted)',
              fontWeight: activeTab === 'tafseer' ? 700 : 500,
            }}
          >
            <BookOpenText size={15} />
            التفسير
          </Tabs.Trigger>
          <Tabs.Trigger
            value="tilawah"
            className="btn"
            style={{
              height: 34,
              background: activeTab === 'tilawah' ? 'var(--elevated)' : 'transparent',
              color: activeTab === 'tilawah' ? 'var(--primary)' : 'var(--muted)',
              fontWeight: activeTab === 'tilawah' ? 700 : 500,
            }}
          >
            <Volume2 size={15} />
            التلاوة
          </Tabs.Trigger>
          <Tabs.Trigger
            value="mutashabihat"
            className="btn"
            style={{
              height: 34,
              background: activeTab === 'mutashabihat' ? 'var(--elevated)' : 'transparent',
              color: activeTab === 'mutashabihat' ? 'var(--primary)' : 'var(--muted)',
              fontWeight: activeTab === 'mutashabihat' ? 700 : 500,
            }}
          >
            <GitCompareArrows size={15} />
            المتشابهات
          </Tabs.Trigger>
        </Tabs.List>

        {/* Tab 1: Tafseer */}
        <Tabs.Content
          value="tafseer"
          style={{ flex: 1, overflowY: 'auto', padding: 18, outline: 'none' }}
        >
          <div style={{ marginBottom: 14 }}>
            <label
              htmlFor="tafseer-select"
              style={{ display: 'block', fontSize: 12.5, color: 'var(--muted)', marginBottom: 6 }}
            >
              اختر كتاب التفسير (مصنّف حسب اللغة):
            </label>
            <Select.Root
              dir="rtl"
              value={selectedTafseerId}
              onValueChange={setSelectedTafseerId}
            >
              <Select.Trigger
                id="tafseer-select"
                className="select-field radix-select-trigger"
                aria-label="اختر كتاب التفسير"
              >
                <Select.Value placeholder="اختر التفسير..." />
                <Select.Icon asChild>
                  <ChevronDown size={15} color="var(--muted)" style={{ flexShrink: 0 }} />
                </Select.Icon>
              </Select.Trigger>

              <Select.Portal>
                <Select.Content
                  className="radix-select-content"
                  position="popper"
                  sideOffset={6}
                  style={{
                    width: 'var(--radix-select-trigger-width)',
                    maxHeight: 280,
                    overflowY: 'auto',
                  }}
                >
                  <Select.Viewport>
                    {sourcesByLanguage.map(([langName, list], groupIdx) => (
                      <React.Fragment key={langName}>
                        {groupIdx > 0 && <Select.Separator className="radix-select-separator" />}
                        <Select.Group>
                          <Select.Label className="radix-select-label">
                            اللغة: {langName}
                          </Select.Label>
                          {list.map((src) => (
                            <Select.Item
                              key={src.id}
                              value={src.id}
                              className="radix-select-item"
                              style={{ justifyContent: 'space-between' }}
                            >
                              <Select.ItemText>{src.title}</Select.ItemText>
                              <Select.ItemIndicator asChild>
                                <Check size={14} color="var(--primary)" style={{ flexShrink: 0 }} />
                              </Select.ItemIndicator>
                            </Select.Item>
                          ))}
                        </Select.Group>
                      </React.Fragment>
                    ))}
                  </Select.Viewport>
                </Select.Content>
              </Select.Portal>
            </Select.Root>
          </div>

          {activeTafseerSource && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 12,
                fontSize: 12.5,
                color: 'var(--muted)',
              }}
            >
              <span>المؤلف / الجهة: {activeTafseerSource.author}</span>
              <span className="badge">{activeTafseerSource.languageName}</span>
            </div>
          )}

          {loadingMeta || loadingTafseer ? (
            <BrandLoadingState text="جاري تحميل التفسير..." size="sm" />
          ) : tafseerError ? (
            <div
              style={{
                padding: 14,
                borderRadius: 8,
                background: 'var(--warning-soft)',
                color: 'var(--warning)',
                fontSize: 14,
              }}
            >
              {tafseerError}
            </div>
          ) : (
            <div
              dir={activeTafseerSource?.direction ?? 'rtl'}
              style={{
                fontSize: 15.5,
                lineHeight: 1.95,
                color: 'var(--text)',
                whiteSpace: 'pre-line',
                background: 'var(--bg)',
                padding: 16,
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              {tafseerText}
            </div>
          )}
        </Tabs.Content>

        {/* Tab 2: Tilawah */}
        <Tabs.Content
          value="tilawah"
          style={{ flex: 1, overflowY: 'auto', padding: 18, outline: 'none' }}
        >
          {payload?.reciters && payload.reciters.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <label
                htmlFor="reciter-select"
                style={{ display: 'block', fontSize: 12.5, color: 'var(--muted)', marginBottom: 6 }}
              >
                اختر القارئ:
              </label>
              <Select.Root
                dir="rtl"
                value={activeReciter?.id ?? ''}
                onValueChange={(nextId) => {
                  setSelectedReciterId(nextId);
                  fetch('/api/settings', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ preferredReciterId: nextId }),
                  }).catch(() => {});
                }}
              >
                <Select.Trigger
                  id="reciter-select"
                  className="select-field radix-select-trigger"
                  aria-label="اختر القارئ"
                >
                  <Select.Value placeholder="اختر القارئ..." />
                  <Select.Icon asChild>
                    <ChevronDown size={15} color="var(--muted)" style={{ flexShrink: 0 }} />
                  </Select.Icon>
                </Select.Trigger>

                <Select.Portal>
                  <Select.Content
                    className="radix-select-content"
                    position="popper"
                    sideOffset={6}
                    style={{
                      width: 'var(--radix-select-trigger-width)',
                      maxHeight: 280,
                      overflowY: 'auto',
                    }}
                  >
                    <Select.Viewport>
                      {recitersByRiwayah.map(([riwayah, list], groupIdx) => (
                        <React.Fragment key={riwayah}>
                          {groupIdx > 0 && <Select.Separator className="radix-select-separator" />}
                          <Select.Group>
                            <Select.Label className="radix-select-label">
                              {RIWAYAH_LABELS_AR[riwayah]}
                            </Select.Label>
                            {list.map((r) => (
                              <Select.Item
                                key={r.id}
                                value={r.id}
                                className="radix-select-item"
                                style={{ justifyContent: 'space-between' }}
                              >
                                <Select.ItemText>{r.nameAr}</Select.ItemText>
                                <Select.ItemIndicator asChild>
                                  <Check size={14} color="var(--primary)" style={{ flexShrink: 0 }} />
                                </Select.ItemIndicator>
                              </Select.Item>
                            ))}
                          </Select.Group>
                        </React.Fragment>
                      ))}
                    </Select.Viewport>
                  </Select.Content>
                </Select.Portal>
              </Select.Root>
            </div>
          )}

          <TilawahAudioPlayer
            audioUrl={payload?.audio?.audioUrl ?? null}
            reciterNameAr={activeReciter?.nameAr ?? 'القارئ ياسين الجزائري'}
            riwayahLabelAr={activeRiwayahLabelAr}
            isRiwayahMatch={payload?.audio?.isRiwayahExactMatch ?? true}
            surahNameAr={payload?.surahNameAr}
            ayahNumber={target.ayah}
          />

          <p
            style={{
              marginTop: 14,
              fontSize: 12.5,
              color: 'var(--muted)',
              lineHeight: 1.75,
              textAlign: 'center',
            }}
          >
            يمكنك تفعيل خيار <strong>تكرار الآية</strong> (٣ مرات، ٥ مرات، أو تكرار مستمر) لتثبيت
            النطق والضبط أثناء الحفظ.
          </p>
        </Tabs.Content>

        {/* Tab 3: Mutashabihat (quran-confscore) */}
        <Tabs.Content
          value="mutashabihat"
          style={{ flex: 1, overflowY: 'auto', padding: 18, outline: 'none' }}
        >
          {loadingMeta ? (
            <BrandLoadingState text="جاري تحليل المتشابهات اللفظية..." size="sm" />
          ) : !payload?.mutashabihat ? (
            <div style={{ color: 'var(--muted)', fontSize: 14 }}>لا تتوفر بيانات متشابهات.</div>
          ) : (
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg)',
                  border: '1px solid var(--border-subtle)',
                  marginBottom: 14,
                }}
              >
                <div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>مؤشر التشابه اللفظي D(A)</div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--primary)' }}>
                    {payload.mutashabihat.confusabilityScore.toFixed(1)}
                  </div>
                </div>
                <span
                  className="badge"
                  style={{
                    color: TIER_LABELS[payload.mutashabihat.tier].color,
                    borderColor: TIER_LABELS[payload.mutashabihat.tier].color,
                  }}
                >
                  {TIER_LABELS[payload.mutashabihat.tier].label}
                </span>
              </div>

              {payload.mutashabihat.competitors.length === 0 ? (
                <div
                  style={{
                    padding: 16,
                    borderRadius: 8,
                    background: 'var(--bg)',
                    color: 'var(--muted)',
                    fontSize: 14,
                    textAlign: 'center',
                  }}
                >
                  لا توجد آيات أخرى تشترك مع هذه الآية في تراكيب لفظية متشابهة (آية منفردة).
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {payload.mutashabihat.competitors.map((comp) => {
                    const compKey = `${comp.ref.surah}:${comp.ref.ayah}`;
                    const isConcealedInExam = concealedAyahKeys?.has(compKey) ?? false;

                    return (
                      <div
                        key={compKey}
                        className="surface-card"
                        style={{ padding: 13, background: 'var(--bg)' }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            marginBottom: 6,
                          }}
                        >
                          <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--primary)' }}>
                            سورة {comp.surahNameAr} • الآية {comp.ref.ayah}
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                              التقارب: {comp.similarityScore}
                            </span>
                            {comp.canonicalPageInMushaf && onJumpToPage && !isConcealedInExam && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ height: 26, padding: '0 8px', fontSize: 12 }}
                                onClick={() => onJumpToPage(comp.canonicalPageInMushaf!, compKey)}
                              >
                                ص {comp.canonicalPageInMushaf}
                                <ExternalLink size={12} />
                              </button>
                            )}
                          </div>
                        </div>

                        {isConcealedInExam ? (
                          <div
                            style={{
                              fontSize: 13,
                              color: 'var(--muted)',
                              fontStyle: 'italic',
                              padding: '6px 0',
                            }}
                          >
                            (نص الآية مخفي لأنها تقع ضمن الجزء غير المكشوف من بطاقة الاختبار الحالية)
                          </div>
                        ) : (
                          <>
                            <p
                              style={{
                                margin: '0 0 8px 0',
                                fontSize: 15,
                                lineHeight: 1.8,
                                color: 'var(--text)',
                              }}
                            >
                              ﴿ {comp.textAr} ﴾
                            </p>
                            {comp.sharedNgrams.length > 0 && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                                {comp.sharedNgrams.slice(0, 4).map((ng, idx) => (
                                  <span
                                    key={idx}
                                    style={{
                                      fontSize: 11.5,
                                      padding: '2px 8px',
                                      borderRadius: 4,
                                      background: 'var(--accent-soft)',
                                      color: 'var(--text)',
                                    }}
                                  >
                                    «{ng}»
                                  </span>
                                ))}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </Tabs.Content>
      </Tabs.Root>
    </aside>
  );
}
