'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Check, FolderPlus, Plus, Tag as TagIcon } from 'lucide-react';
import { MushafRecord, Tag } from '@/domain/deck/entities';
import {
  DivisionUnit,
  PartitionConfig,
  PartitionStrategyId,
} from '@/domain/deck/partitioning';
import { RIWAYAH_LABELS_AR, SCHEME_LABELS_AR } from '@/domain/quran/types';
import { BrandLoadingState } from '@/presentation/design-system/LoadingShimmer';
import { DeckExplainerModal } from '@/presentation/decks/DeckExplainerModal';

const STRATEGY_OPTIONS: Array<{
  id: PartitionStrategyId;
  title: string;
  desc: string;
}> = [
  {
    id: 'thumun',
    title: 'أثمان ورش (ومضاعفاتها)',
    desc: 'تقسيم ورش المعتمد: ثُمن، ربع، حزب، أو جزء (٤٨٠ ثُمُناً للمصحف).',
  },
  {
    id: 'hafs_rub',
    title: 'أرباع حفص (دون أثمان)',
    desc: 'تقسيم حفص القياسي: ربع، حزب، أو جزء (أصغر وحدة: الربع — ٢٤٠ ربعاً).',
  },
  {
    id: 'hafs_rub_warsh_thumun',
    title: 'أرباع حفص + أثمان ورش',
    desc: 'حدود الأرباع والأحزاب لحفص مع الاستعانة بأثمان ورش لمضاعفة الدقة.',
  },
  {
    id: 'ayah_count',
    title: 'التقسيم بعدد الآيات',
    desc: 'تحديد عدد ثابت من الآيات لكل بطاقة ضمن المصحف أو نطاق سور/أحزاب.',
  },
  {
    id: 'page',
    title: 'التقسيم بصفحات المصحف',
    desc: 'تحديد صفحة أو أكثر يومياً وفق التخطيط الفعلي لهذا المصحف.',
  },
];

function DeckCreationInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedMushafId = searchParams.get('mushafId');

  const [mushafs, setMushafs] = useState<MushafRecord[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [loading, setLoading] = useState(true);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [mushafId, setMushafId] = useState('');

  // Strategy & unit state
  const [strategy, setStrategy] = useState<PartitionStrategyId>('thumun');
  const [strategyTouched, setStrategyTouched] = useState(false);
  const [divisionUnit, setDivisionUnit] = useState<DivisionUnit>('thumun');

  // Range state
  const [hizbScopeMode, setHizbScopeMode] = useState<'full' | 'hizb_range'>('full');
  const [fromHizb, setFromHizb] = useState(1);
  const [toHizb, setToHizb] = useState(60);

  // Ayah count state
  const [ayahsPerCard, setAyahsPerCard] = useState(10);
  const [ayahRangeMode, setAyahRangeMode] = useState<'full' | 'surah_range' | 'hizb_range'>('full');
  const [fromSurah, setFromSurah] = useState(1);
  const [toSurah, setToSurah] = useState(114);

  // Page state
  const [pagesPerCard, setPagesPerCard] = useState(1);
  const [pageScopeMode, setPageScopeMode] = useState<'full' | 'page_range'>('full');
  const [fromPage, setFromPage] = useState(1);
  const [toPage, setToPage] = useState(606);

  // Live preview
  const [preview, setPreview] = useState<{
    cardCount: number;
    firstLabel: string | null;
    lastLabel: string | null;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [dailyNewLimit, setDailyNewLimit] = useState(2);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);

  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState('emerald');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedMushaf = useMemo(
    () => mushafs.find((m) => m.id === mushafId) ?? null,
    [mushafs, mushafId]
  );

  useEffect(() => {
    Promise.all([
      fetch('/api/mushafs').then((r) => r.json()),
      fetch('/api/tags').then((r) => r.json()),
    ])
      .then(([mData, tData]) => {
        const mList: MushafRecord[] = mData.mushafs ?? [];
        setMushafs(mList);
        setTags(tData.tags ?? []);
        const chosen =
          (preselectedMushafId && mList.find((m) => m.id === preselectedMushafId)) || mList[0];
        if (chosen) {
          setMushafId(chosen.id);
          setToPage(chosen.pageCount);
          if (chosen.riwayah === 'hafs_asim' || chosen.riwayah === 'shubah_asim') {
            setStrategy('hafs_rub');
            setDivisionUnit('rub');
          }
        }
      })
      .finally(() => setLoading(false));
  }, [preselectedMushafId]);

  const handleSelectMushaf = (m: MushafRecord) => {
    setMushafId(m.id);
    setToPage((prev) => Math.min(m.pageCount, Math.max(1, prev === selectedMushaf?.pageCount ? m.pageCount : prev)));
    setFromPage((prev) => Math.min(m.pageCount, Math.max(1, prev)));
    if (!strategyTouched) {
      if (m.riwayah === 'hafs_asim' || m.riwayah === 'shubah_asim') {
        setStrategy('hafs_rub');
        setDivisionUnit('rub');
      } else {
        setStrategy('thumun');
        setDivisionUnit('thumun');
      }
    }
  };

  const handleSelectStrategy = (next: PartitionStrategyId) => {
    setStrategyTouched(true);
    setStrategy(next);
    if (next === 'hafs_rub' && divisionUnit === 'thumun') {
      setDivisionUnit('rub');
    } else if ((next === 'thumun' || next === 'hafs_rub_warsh_thumun') && divisionUnit !== 'thumun' && divisionUnit !== 'rub' && divisionUnit !== 'hizb' && divisionUnit !== 'juz') {
      setDivisionUnit('thumun');
    }
  };

  const partitioningConfig: PartitionConfig = useMemo(() => {
    const startH = Math.max(1, Math.min(60, fromHizb));
    const endH = Math.max(startH, Math.min(60, toHizb));

    switch (strategy) {
      case 'thumun':
        return {
          strategy: 'thumun',
          unit: divisionUnit,
          fromHizb: hizbScopeMode === 'full' ? 1 : startH,
          toHizb: hizbScopeMode === 'full' ? 60 : endH,
        };
      case 'hafs_rub':
        return {
          strategy: 'hafs_rub',
          unit: divisionUnit === 'thumun' ? 'rub' : divisionUnit,
          fromHizb: hizbScopeMode === 'full' ? 1 : startH,
          toHizb: hizbScopeMode === 'full' ? 60 : endH,
        };
      case 'hafs_rub_warsh_thumun':
        return {
          strategy: 'hafs_rub_warsh_thumun',
          unit: divisionUnit,
          fromHizb: hizbScopeMode === 'full' ? 1 : startH,
          toHizb: hizbScopeMode === 'full' ? 60 : endH,
        };
      case 'ayah_count': {
        const fsNum = Math.max(1, Math.min(114, fromSurah));
        const tsNum = Math.max(fsNum, Math.min(114, toSurah));
        return {
          strategy: 'ayah_count',
          ayahsPerCard: Math.max(1, Math.min(300, ayahsPerCard)),
          rangeMode: ayahRangeMode,
          ...(ayahRangeMode === 'surah_range' ? { fromSurah: fsNum, toSurah: tsNum } : {}),
          ...(ayahRangeMode === 'hizb_range' ? { fromHizb: startH, toHizb: endH } : {}),
        };
      }
      case 'page': {
        const maxP = selectedMushaf?.pageCount ?? 606;
        const fp = Math.max(1, Math.min(maxP, fromPage));
        const tp = Math.max(fp, Math.min(maxP, toPage));
        return {
          strategy: 'page',
          pagesPerCard: Math.max(1, Math.min(30, pagesPerCard)),
          fromPage: pageScopeMode === 'full' ? 1 : fp,
          toPage: pageScopeMode === 'full' ? maxP : tp,
        };
      }
    }
  }, [
    ayahRangeMode,
    ayahsPerCard,
    divisionUnit,
    fromHizb,
    fromPage,
    fromSurah,
    hizbScopeMode,
    pageScopeMode,
    pagesPerCard,
    selectedMushaf?.pageCount,
    strategy,
    toHizb,
    toPage,
    toSurah,
  ]);

  useEffect(() => {
    if (!mushafId) return;
    let cancelled = false;
    setPreviewLoading(true);
    setPreviewError(null);
    const timer = setTimeout(() => {
      fetch('/api/decks/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mushafId, partitioningConfig }),
      })
        .then(async (r) => {
          const data = await r.json().catch(() => null);
          if (!r.ok) {
            throw new Error(data?.error || 'تعذّر حساب عدد البطاقات.');
          }
          return data;
        })
        .then((data) => {
          if (!cancelled && data) setPreview(data);
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setPreview(null);
            setPreviewError(err instanceof Error ? err.message : 'تعذّر حساب عدد البطاقات.');
          }
        })
        .finally(() => {
          if (!cancelled) setPreviewLoading(false);
        });
    }, 140);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mushafId, partitioningConfig]);

  const fallbackCardCount = useMemo(() => {
    const startH = Math.max(1, Math.min(60, fromHizb));
    const endH = Math.max(startH, Math.min(60, toHizb));
    const hizbs = hizbScopeMode === 'full' ? 60 : endH - startH + 1;
    if (strategy === 'thumun' || strategy === 'hafs_rub_warsh_thumun') {
      const perHizb =
        divisionUnit === 'thumun'
          ? 8
          : divisionUnit === 'rub'
          ? 4
          : divisionUnit === 'hizb'
          ? 1
          : 0.5;
      return Math.ceil(hizbs * perHizb);
    }
    if (strategy === 'hafs_rub') {
      const unit = divisionUnit === 'thumun' ? 'rub' : divisionUnit;
      const perHizb = unit === 'rub' ? 4 : unit === 'hizb' ? 1 : 0.5;
      return Math.ceil(hizbs * perHizb);
    }
    if (strategy === 'page') {
      const maxP = selectedMushaf?.pageCount ?? 604;
      const fp = pageScopeMode === 'full' ? 1 : Math.max(1, Math.min(maxP, fromPage));
      const tp = pageScopeMode === 'full' ? maxP : Math.max(fp, Math.min(maxP, toPage));
      return Math.ceil((tp - fp + 1) / Math.max(1, pagesPerCard));
    }
    return 0;
  }, [
    divisionUnit,
    fromHizb,
    fromPage,
    hizbScopeMode,
    pageScopeMode,
    pagesPerCard,
    selectedMushaf?.pageCount,
    strategy,
    toHizb,
    toPage,
  ]);

  const estimatedCardCount = preview?.cardCount ?? fallbackCardCount;

  const handleCreateTag = async () => {
    const clean = newTagName.trim();
    if (!clean) return;
    const res = await fetch('/api/tags', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: clean, color: newTagColor }),
    });
    if (res.ok) {
      const { tag } = (await res.json()) as { tag: Tag };
      setTags((prev) => (prev.some((t) => t.id === tag.id) ? prev : [...prev, tag]));
      setSelectedTagIds((prev) => (prev.includes(tag.id) ? prev : [...prev, tag.id]));
      setNewTagName('');
    }
  };

  const toggleTag = (id: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!title.trim()) {
      setErrorMsg('يرجى إدخال اسم الورد القرآني.');
      return;
    }
    if (!mushafId) {
      setErrorMsg('يرجى اختيار المصحف المرتبط بالورد.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/decks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || undefined,
          mushafId,
          partitioningConfig,
          dailyNewLimit,
          tagIds: selectedTagIds,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'تعذّر إنشاء الورد.');
        return;
      }

      router.push(`/decks/${data.deck.id}/play`);
    } catch {
      setErrorMsg('حدث خطأ أثناء الاتصال بالخادم.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className="page-container">
        <BrandLoadingState text="جاري تحميل إعدادات إنشاء الورد..." />
      </main>
    );
  }

  const isDivisionStrategy =
    strategy === 'thumun' || strategy === 'hafs_rub' || strategy === 'hafs_rub_warsh_thumun';

  const unitChoices: Array<{ id: DivisionUnit; label: string }> =
    strategy === 'hafs_rub'
      ? [
          { id: 'rub', label: 'رُبع الحزب (٢٤٠)' },
          { id: 'hizb', label: 'حزب كامل (٦٠)' },
          { id: 'juz', label: 'جزء كامل (٣٠)' },
        ]
      : [
          { id: 'thumun', label: 'ثُمُن الحزب (٤٨٠)' },
          { id: 'rub', label: 'رُبع الحزب (٢٤٠)' },
          { id: 'hizb', label: 'حزب كامل (٦٠)' },
          { id: 'juz', label: 'جزء كامل (٣٠)' },
        ];

  return (
    <main className="page-container" style={{ maxWidth: 840 }}>
      <div style={{ marginBottom: 24 }}>
        <Link href="/" style={{ fontSize: 13.5, color: 'var(--muted)' }}>
          ← العودة إلى اللوحة الرئيسية
        </Link>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            margin: '8px 0 6px 0',
          }}
        >
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 800, color: 'var(--primary)' }}>
            إنشاء ورد حفظ قرآني جديد
          </h1>
          <DeckExplainerModal triggerLabel="كيف يعمل؟" />
        </div>
        <p style={{ margin: 0, color: 'var(--muted)', fontSize: 15 }}>
          اختر المصحف الشريف، طريقة التقسيم (أثمان ورش، أرباع حفص، عدد الآيات، أو الصفحات)، ومعدل
          الإدخال اليومي.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="surface-card" style={{ padding: 26 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          {/* 1. Deck Name & Description */}
          <div>
            <label
              htmlFor="deck-title"
              style={{ display: 'block', fontWeight: 700, marginBottom: 6, fontSize: 15 }}
            >
              ١. اسم الورد / الختمة *
            </label>
            <input
              id="deck-title"
              type="text"
              className="input-field"
              placeholder="مثال: ختمة التمكين — مصحف حفص أو ورش"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div>
            <label
              htmlFor="deck-desc"
              style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 14 }}
            >
              وصف اختياري
            </label>
            <input
              id="deck-desc"
              type="text"
              className="input-field"
              placeholder="ملاحظات حول هدف الورد أو أوقات المراجعة..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          {/* 2. Mushaf Selection */}
          <div>
            <label style={{ display: 'block', fontWeight: 700, marginBottom: 8, fontSize: 15 }}>
              ٢. اختيار المصحف الشريف *
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
              {mushafs.map((m) => {
                const active = m.id === mushafId;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectMushaf(m)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: 12,
                      borderRadius: 'var(--radius-md)',
                      border: active ? '2px solid var(--primary)' : '1px solid var(--border)',
                      background: active ? 'var(--elevated)' : 'var(--bg)',
                      textAlign: 'right',
                    }}
                  >
                    <img
                      src={`/api/mushafs/${m.id}/cover`}
                      alt=""
                      style={{
                        width: 48,
                        height: 68,
                        objectFit: 'cover',
                        borderRadius: 6,
                        border: '1px solid var(--border)',
                      }}
                    />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 800, fontSize: 15.5, color: 'var(--text)' }}>
                        {m.title}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 2 }}>
                        {RIWAYAH_LABELS_AR[m.riwayah]}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                        {SCHEME_LABELS_AR[m.numberingScheme]} • {m.pageCount} ص
                      </div>
                    </div>
                    {active && <Check size={18} color="var(--primary)" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Partitioning Strategy */}
          <div
            style={{
              padding: 16,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <div style={{ fontWeight: 700, fontSize: 15 }}>
              ٣. استراتيجية تقسيم الورد
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
                gap: 10,
              }}
            >
              {STRATEGY_OPTIONS.map((opt) => {
                const active = strategy === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectStrategy(opt.id)}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-sm)',
                      border: active ? '2px solid var(--primary)' : '1px solid var(--border)',
                      background: active ? 'var(--elevated)' : 'var(--surface)',
                      textAlign: 'right',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                        fontWeight: 800,
                        fontSize: 13.5,
                        color: active ? 'var(--primary)' : 'var(--text)',
                      }}
                    >
                      <span>{opt.title}</span>
                      {active && <Check size={15} color="var(--primary)" />}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.55 }}>
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Division-based strategies: unit + Hizb range */}
            {isDivisionStrategy && (
              <>
                <div>
                  <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 6 }}>
                    حجم كل بطاقة:
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {unitChoices.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        className={`btn ${divisionUnit === u.id ? 'btn-primary' : 'btn-secondary'}`}
                        style={{ height: 34, fontSize: 13 }}
                        onClick={() => setDivisionUnit(u.id)}
                      >
                        {u.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 6 }}>
                    النطاق المطلوب:
                  </div>
                  <div style={{ display: 'flex', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className={`btn ${hizbScopeMode === 'full' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ height: 34, fontSize: 13 }}
                      onClick={() => setHizbScopeMode('full')}
                    >
                      المصحف كاملاً (٦٠ حزباً)
                    </button>
                    <button
                      type="button"
                      className={`btn ${hizbScopeMode === 'hizb_range' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ height: 34, fontSize: 13 }}
                      onClick={() => setHizbScopeMode('hizb_range')}
                    >
                      تخصيص نطاق الأحزاب
                    </button>
                  </div>

                  {hizbScopeMode === 'hizb_range' && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                      <div>
                        <label style={{ display: 'block', fontSize: 12.5, color: 'var(--muted)', marginBottom: 4 }}>
                          من الحزب (١ – ٦٠):
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={60}
                          className="input-field"
                          value={fromHizb}
                          onChange={(e) => setFromHizb(Math.max(1, Math.min(60, Number(e.target.value) || 1)))}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: 12.5, color: 'var(--muted)', marginBottom: 4 }}>
                          إلى الحزب (١ – ٦٠):
                        </label>
                        <input
                          type="number"
                          min={fromHizb}
                          max={60}
                          className="input-field"
                          value={toHizb}
                          onChange={(e) => setToHizb(Math.max(fromHizb, Math.min(60, Number(e.target.value) || 60)))}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Ayah Count strategy */}
            {strategy === 'ayah_count' && (
              <>
                <div>
                  <label style={{ display: 'block', fontSize: 13, color: 'var(--muted)', marginBottom: 6 }}>
                    عدد الآيات في كل بطاقة (١ – ٣٠٠):
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={300}
                    className="input-field"
                    style={{ width: 140 }}
                    value={ayahsPerCard}
                    onChange={(e) =>
                      setAyahsPerCard(Math.max(1, Math.min(300, Number(e.target.value) || 1)))
                    }
                  />
                </div>

                <div>
                  <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 6 }}>
                    نطاق التقسيم:
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                    <button
                      type="button"
                      className={`btn ${ayahRangeMode === 'full' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ height: 34, fontSize: 13 }}
                      onClick={() => setAyahRangeMode('full')}
                    >
                      المصحف كاملاً
                    </button>
                    <button
                      type="button"
                      className={`btn ${ayahRangeMode === 'surah_range' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ height: 34, fontSize: 13 }}
                      onClick={() => setAyahRangeMode('surah_range')}
                    >
                      نطاق سور (١ – ١١٤)
                    </button>
                    <button
                      type="button"
                      className={`btn ${ayahRangeMode === 'hizb_range' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ height: 34, fontSize: 13 }}
                      onClick={() => setAyahRangeMode('hizb_range')}
                    >
                      نطاق أحزاب (١ – ٦٠)
                    </button>
                  </div>

                  {ayahRangeMode === 'surah_range' && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                      <div>
                        <label style={{ display: 'block', fontSize: 12.5, color: 'var(--muted)', marginBottom: 4 }}>
                          من السورة (١ – ١١٤):
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={114}
                          className="input-field"
                          value={fromSurah}
                          onChange={(e) => setFromSurah(Math.max(1, Math.min(114, Number(e.target.value) || 1)))}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: 12.5, color: 'var(--muted)', marginBottom: 4 }}>
                          إلى السورة (١ – ١١٤):
                        </label>
                        <input
                          type="number"
                          min={fromSurah}
                          max={114}
                          className="input-field"
                          value={toSurah}
                          onChange={(e) => setToSurah(Math.max(fromSurah, Math.min(114, Number(e.target.value) || 114)))}
                        />
                      </div>
                    </div>
                  )}

                  {ayahRangeMode === 'hizb_range' && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                      <div>
                        <label style={{ display: 'block', fontSize: 12.5, color: 'var(--muted)', marginBottom: 4 }}>
                          من الحزب (١ – ٦٠):
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={60}
                          className="input-field"
                          value={fromHizb}
                          onChange={(e) => setFromHizb(Math.max(1, Math.min(60, Number(e.target.value) || 1)))}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: 12.5, color: 'var(--muted)', marginBottom: 4 }}>
                          إلى الحزب (١ – ٦٠):
                        </label>
                        <input
                          type="number"
                          min={fromHizb}
                          max={60}
                          className="input-field"
                          value={toHizb}
                          onChange={(e) => setToHizb(Math.max(fromHizb, Math.min(60, Number(e.target.value) || 60)))}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Page-based strategy */}
            {strategy === 'page' && (
              <>
                <div>
                  <label style={{ display: 'block', fontSize: 13, color: 'var(--muted)', marginBottom: 6 }}>
                    عدد الصفحات في كل بطاقة (١ – ٣٠):
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    className="input-field"
                    style={{ width: 140 }}
                    value={pagesPerCard}
                    onChange={(e) =>
                      setPagesPerCard(Math.max(1, Math.min(30, Number(e.target.value) || 1)))
                    }
                  />
                </div>

                <div>
                  <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 6 }}>
                    نطاق الصفحات:
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                    <button
                      type="button"
                      className={`btn ${pageScopeMode === 'full' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ height: 34, fontSize: 13 }}
                      onClick={() => setPageScopeMode('full')}
                    >
                      المصحف كاملاً ({selectedMushaf?.pageCount ?? 604} صفحة)
                    </button>
                    <button
                      type="button"
                      className={`btn ${pageScopeMode === 'page_range' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ height: 34, fontSize: 13 }}
                      onClick={() => setPageScopeMode('page_range')}
                    >
                      تخصيص نطاق الصفحات
                    </button>
                  </div>

                  {pageScopeMode === 'page_range' && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                      <div>
                        <label style={{ display: 'block', fontSize: 12.5, color: 'var(--muted)', marginBottom: 4 }}>
                          من الصفحة (١ – {selectedMushaf?.pageCount ?? 604}):
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={selectedMushaf?.pageCount ?? 606}
                          className="input-field"
                          value={fromPage}
                          onChange={(e) =>
                            setFromPage(
                              Math.max(1, Math.min(selectedMushaf?.pageCount ?? 606, Number(e.target.value) || 1))
                            )
                          }
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: 12.5, color: 'var(--muted)', marginBottom: 4 }}>
                          إلى الصفحة (١ – {selectedMushaf?.pageCount ?? 604}):
                        </label>
                        <input
                          type="number"
                          min={fromPage}
                          max={selectedMushaf?.pageCount ?? 606}
                          className="input-field"
                          value={toPage}
                          onChange={(e) =>
                            setToPage(
                              Math.max(
                                fromPage,
                                Math.min(selectedMushaf?.pageCount ?? 606, Number(e.target.value) || 1)
                              )
                            )
                          }
                        />
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            <div
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--surface)',
                border: '1px solid var(--border-subtle)',
                fontSize: 13.5,
                color: 'var(--primary)',
                fontWeight: 600,
              }}
            >
              {previewLoading ? (
                'جاري حساب البطاقات...'
              ) : previewError ? (
                <span style={{ color: 'var(--danger)' }}>{previewError}</span>
              ) : (
                <>
                  سيتم توليد <strong>{estimatedCardCount}</strong> بطاقة مستقلة
                  {preview?.firstLabel && (
                    <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 500, marginTop: 4 }}>
                      البداية: {preview.firstLabel}
                      {preview.lastLabel && preview.lastLabel !== preview.firstLabel
                        ? ` ← النهاية: ${preview.lastLabel}`
                        : ''}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* 4. Daily New Learning Rate */}
          <div>
            <label
              htmlFor="daily-limit"
              style={{ display: 'block', fontWeight: 700, marginBottom: 6, fontSize: 15 }}
            >
              ٤. معدل البطاقات الجديدة يومياً
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
              <input
                id="daily-limit"
                type="number"
                min={0}
                max={500}
                className="input-field"
                style={{ width: 130 }}
                value={dailyNewLimit}
                onChange={(e) => setDailyNewLimit(Math.max(0, Number(e.target.value) || 0))}
              />
              <span style={{ fontSize: 13.5, color: 'var(--muted)' }}>
                {dailyNewLimit > 0 && estimatedCardCount > 0
                  ? `بمعدل ${dailyNewLimit} بطاقة/يوم، تُختم مرحلة الإدخال الأولي خلال ${Math.ceil(
                      estimatedCardCount / dailyNewLimit
                    )} يوماً تقريباً (المراجعات المستحقة تُجدول تلقائياً دون سقف).`
                  : dailyNewLimit === 0
                  ? '٠ بطاقة جديدة يومياً (مراجعة البطاقات السابقة فقط).'
                  : 'حدد نطاقاً صالحاً لحساب المدة.'}
              </span>
            </div>
          </div>

          {/* 5. Reusable Tags */}
          <div>
            <label style={{ display: 'block', fontWeight: 700, marginBottom: 8, fontSize: 15 }}>
              ٥. الوسوم التنظيمية (اختياري)
            </label>

            {tags.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                {tags.map((t) => {
                  const active = selectedTagIds.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      className="badge"
                      onClick={() => toggleTag(t.id)}
                      style={{
                        padding: '5px 12px',
                        background: active ? 'var(--primary)' : 'var(--bg)',
                        color: active ? '#FBF9F4' : 'var(--text)',
                        borderColor: active ? 'var(--primary)' : 'var(--border)',
                      }}
                    >
                      <TagIcon size={12} />
                      {t.name}
                    </button>
                  );
                })}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="text"
                className="input-field"
                style={{ width: 220 }}
                placeholder="أضف وسماً جديداً..."
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
              />
              <select
                className="select-field"
                style={{ width: 130 }}
                value={newTagColor}
                onChange={(e) => setNewTagColor(e.target.value)}
              >
                <option value="emerald">أخضر زمردي</option>
                <option value="amber">ذهبي</option>
                <option value="teal">فيروزي</option>
                <option value="crimson">ياقوتي</option>
              </select>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleCreateTag}
                disabled={!newTagName.trim()}
              >
                <Plus size={15} />
                إضافة الوسم
              </button>
            </div>
          </div>

          {errorMsg && (
            <div
              style={{
                padding: 12,
                borderRadius: 8,
                background: 'var(--danger-soft)',
                color: 'var(--danger)',
                fontWeight: 600,
              }}
            >
              {errorMsg}
            </div>
          )}

          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 10,
              paddingTop: 10,
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            <Link href="/" className="btn btn-secondary">
              إلغاء
            </Link>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || previewLoading || estimatedCardCount === 0}
            >
              <FolderPlus size={16} />
              {submitting
                ? `جاري توليد ${estimatedCardCount} بطاقة...`
                : `إنشاء الورد (${estimatedCardCount} بطاقة)`}
            </button>
          </div>
        </div>
      </form>
    </main>
  );
}

export default function DeckCreationPage() {
  return (
    <Suspense
      fallback={
        <main className="page-container">
          <BrandLoadingState text="جاري تحميل النموذج..." />
        </main>
      }
    >
      <DeckCreationInner />
    </Suspense>
  );
}
