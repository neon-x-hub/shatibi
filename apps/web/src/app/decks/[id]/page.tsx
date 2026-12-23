'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import * as Dialog from '@radix-ui/react-dialog';
import {
  BarChart3,
  BookOpen,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Compass,
  Download,
  Edit3,
  ExternalLink,
  Flame,
  Moon,
  PauseCircle,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Tag as TagIcon,
} from 'lucide-react';
import { CustomStudyMode } from '@/application/services';
import { Card, Deck, MushafRecord, Tag } from '@/domain/deck/entities';
import { getDeckUnitLabels } from '@/domain/deck/partitioning';
import { RIWAYAH_LABELS_AR } from '@/domain/quran/types';
import { DueQueueSummary } from '@/domain/scheduling/engine';
import {
  ALL_CARD_BUCKETS,
  CARD_BUCKET_LABELS_AR,
  EffectiveCardBucket,
} from '@/domain/statistics/types';
import { BrandLoadingState } from '@/presentation/design-system/LoadingShimmer';

interface OverviewResponse {
  deck: Deck;
  mushaf: MushafRecord | null;
  tags: Tag[];
  allTags: Tag[];
  plannedQueue: DueQueueSummary['counts'];
  customAvailability: {
    remainingUnseenNew: number;
    reviewableAhead30d: number;
    lapsedOrRelearning: number;
    totalActiveCards: number;
  };
}

interface CardTableRow extends Card {
  effectiveBucket: EffectiveCardBucket;
  startPage: number;
  endPage: number;
}

interface PaginatedCardsResponse {
  items: CardTableRow[];
  page: number;
  pageSize: number;
  totalFiltered: number;
  totalAll: number;
  totalPages: number;
  bucketCounts: Record<EffectiveCardBucket, number>;
}

const BUCKET_STYLES: Record<EffectiveCardBucket, { bg: string; color: string }> = {
  new: { bg: 'rgba(59, 122, 158, 0.13)', color: '#2B6282' },
  learning: { bg: 'rgba(201, 122, 43, 0.15)', color: '#A35C14' },
  relearning: { bg: 'rgba(176, 58, 58, 0.14)', color: '#9E2A2B' },
  young: { bg: 'rgba(59, 114, 85, 0.15)', color: '#2C5E43' },
  mature: { bg: 'rgba(20, 78, 53, 0.16)', color: '#144E35' },
  suspended: { bg: 'rgba(138, 129, 117, 0.18)', color: '#5E574E' },
  buried: { bg: 'rgba(196, 154, 69, 0.2)', color: '#8A661B' },
};

function formatDueDateAr(dueAt: number | null, bucket: EffectiveCardBucket): string {
  if (bucket === 'suspended') return 'معلّقة';
  if (dueAt === null) return 'غير مدروسة بعد';
  const now = Date.now();
  const diffMs = dueAt - now;
  if (diffMs <= 0) return 'مستحقة الآن';
  const diffHours = diffMs / 3_600_000;
  if (diffHours < 24) {
    const h = Math.max(1, Math.round(diffHours));
    return `بعد ${h} ساعة`;
  }
  const dt = new Date(dueAt);
  return dt.toLocaleDateString('ar-DZ', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export default function DeckHubPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const deckId = params.id;

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [cardsData, setCardsData] = useState<PaginatedCardsResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingCards, setLoadingCards] = useState(true);

  // Custom Study Builder State
  const [customMode, setCustomMode] = useState<Exclude<CustomStudyMode, 'planned'>>('extra_new');
  const [extraNewCount, setExtraNewCount] = useState(3);
  const [aheadDays, setAheadDays] = useState(3);
  const [fromHizb, setFromHizb] = useState(1);
  const [toHizb, setToHizb] = useState(5);

  // Cards Table Query State
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [bucketFilter, setBucketFilter] = useState<EffectiveCardBucket | 'all'>('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  // Edit Deck Modal State
  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editDailyLimit, setEditDailyLimit] = useState(2);
  const [editTagIds, setEditTagIds] = useState<string[]>([]);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState('emerald');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(searchInput);
      setPage(1);
    }, 240);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const res = await fetch(`/api/decks/${deckId}`, { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as OverviewResponse;
        setOverview(data);
        setEditTitle(data.deck.title);
        setEditDesc(data.deck.description ?? '');
        setEditDailyLimit(data.deck.dailyNewLimit);
        setEditTagIds(data.deck.tagIds ?? []);
      }
    } finally {
      setLoadingOverview(false);
    }
  }, [deckId]);

  const fetchCards = useCallback(async () => {
    setLoadingCards(true);
    try {
      const sp = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        bucket: bucketFilter,
        q: debouncedQuery,
      });
      const res = await fetch(`/api/decks/${deckId}/cards?${sp.toString()}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        setCardsData((await res.json()) as PaginatedCardsResponse);
      }
    } finally {
      setLoadingCards(false);
    }
  }, [bucketFilter, debouncedQuery, deckId, page, pageSize]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  useEffect(() => {
    fetchCards();
  }, [fetchCards]);

  const handleLaunchCustomStudy = () => {
    const since = Date.now();
    const sp = new URLSearchParams({
      mode: customMode,
      since: String(since),
    });
    if (customMode === 'extra_new') {
      sp.set('extraNew', String(Math.max(1, extraNewCount)));
    } else if (customMode === 'review_ahead') {
      sp.set('aheadDays', String(Math.max(1, aheadDays)));
    } else if (customMode === 'hizb_cram') {
      sp.set('fromHizb', String(Math.max(1, Math.min(60, fromHizb))));
      sp.set('toHizb', String(Math.max(fromHizb, Math.min(60, toHizb))));
    }
    router.push(`/decks/${deckId}/play?${sp.toString()}`);
  };

  const handleCreateTag = async () => {
    const clean = newTagName.trim();
    if (!clean || !overview) return;
    const res = await fetch('/api/tags', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: clean, color: newTagColor }),
    });
    if (res.ok) {
      const { tag } = (await res.json()) as { tag: Tag };
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              allTags: prev.allTags.some((t) => t.id === tag.id)
                ? prev.allTags
                : [...prev.allTags, tag],
            }
          : prev
      );
      setEditTagIds((prev) => (prev.includes(tag.id) ? prev : [...prev, tag.id]));
      setNewTagName('');
    }
  };

  const handleSaveDeckEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTitle.trim()) {
      setEditError('اسم الورد لا يمكن أن يكون فارغاً.');
      return;
    }
    setSavingEdit(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/decks/${deckId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editTitle.trim(),
          description: editDesc.trim(),
          dailyNewLimit: editDailyLimit,
          tagIds: editTagIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEditError(data.error || 'تعذّر حفظ التعديلات.');
        return;
      }
      setEditOpen(false);
      await fetchOverview();
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRowCardAction = async (
    cardId: string,
    action: 'suspend' | 'unsuspend' | 'bury' | 'unbury'
  ) => {
    const res = await fetch(`/api/cards/${cardId}/${action}`, { method: 'POST' });
    if (res.ok) {
      await Promise.all([fetchCards(), fetchOverview()]);
    }
  };

  if (loadingOverview && !overview) {
    return (
      <main className="page-container">
        <BrandLoadingState text="جاري تحميل تفاصيل الورد والبطاقات..." />
      </main>
    );
  }

  if (!overview) {
    return (
      <main className="page-container">
        <div className="surface-card" style={{ padding: 24, color: 'var(--danger)' }}>
          لم يُعثر على الورد المطلوب.
        </div>
      </main>
    );
  }

  const { deck, mushaf, tags, allTags, plannedQueue, customAvailability } = overview;
  const totalPlannedToday =
    plannedQueue.learning + plannedQueue.review + plannedQueue.newAvailable;

  const canLaunchCustom =
    (customMode === 'extra_new' && customAvailability.remainingUnseenNew > 0) ||
    (customMode === 'review_ahead' && customAvailability.reviewableAhead30d > 0) ||
    (customMode === 'lapsed' && customAvailability.lapsedOrRelearning > 0) ||
    (customMode === 'hizb_cram' && customAvailability.totalActiveCards > 0);

  return (
    <main className="page-container">
      {/* Top Deck Header & Edit Trigger */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 16,
          marginBottom: 24,
        }}
      >
        <div>
          <Link href="/" style={{ fontSize: 13.5, color: 'var(--muted)' }}>
            ← العودة إلى اللوحة الرئيسية
          </Link>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6, flexWrap: 'wrap' }}>
            <h1 style={{ margin: 0, fontSize: 28, fontWeight: 800, color: 'var(--primary)' }}>
              {deck.title}
            </h1>
            {mushaf && (
              <span className="badge">
                {mushaf.title} • {RIWAYAH_LABELS_AR[mushaf.riwayah].split(' ')[0]}
              </span>
            )}
            <span className="badge">
              السقف اليومي: {deck.dailyNewLimit} {getDeckUnitLabels(deck.partitioningConfig).singular}
              /يوم
            </span>
          </div>

          {deck.description && (
            <p style={{ margin: '6px 0 0 0', color: 'var(--muted)', fontSize: 15 }}>
              {deck.description}
            </p>
          )}

          {tags.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
              {tags.map((t) => (
                <span key={t.id} className="badge" style={{ background: 'var(--accent-soft)' }}>
                  <TagIcon size={12} /> {t.name}
                </span>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <a
            href={`/api/decks/${deck.id}/export`}
            download
            className="btn btn-secondary"
          >
            <Download size={15} />
            تصدير (.json)
          </a>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setEditOpen(true)}
          >
            <Edit3 size={15} />
            تعديل بيانات الورد
          </button>
          <Link href={`/decks/${deck.id}/stats`} className="btn btn-secondary">
            <BarChart3 size={15} />
            الإحصائيات
          </Link>
        </div>
      </div>

      {/* Study Launchpad: Planned Daily Study vs. Custom Study */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))',
          gap: 20,
          marginBottom: 28,
        }}
      >
        {/* Left/Right Card 1: Planned Study */}
        <section
          className="surface-card"
          style={{
            padding: 24,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 18,
            borderTop: '4px solid var(--primary)',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: 'var(--primary)' }}>
                الدراسة المخطّطة لليوم
              </h2>
              <span className="badge">الجدول المعتاد</span>
            </div>
            <p style={{ margin: '6px 0 16px 0', fontSize: 14, color: 'var(--muted)', lineHeight: 1.65 }}>
              ادرس حصتك اليومية المجدولة تلقائياً وفق خوارزمية التكرار المتباعد وسقف الحفظ اليومي
              المحدّد ({deck.dailyNewLimit} بطاقات جديدة).
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
              <div
                style={{
                  padding: '12px 10px',
                  borderRadius: 10,
                  background: 'var(--bg)',
                  textAlign: 'center',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>جديد متاح اليوم</div>
                <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--state-new)' }}>
                  {plannedQueue.newAvailable}
                </div>
              </div>
              <div
                style={{
                  padding: '12px 10px',
                  borderRadius: 10,
                  background: 'var(--bg)',
                  textAlign: 'center',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>قيد التثبيت</div>
                <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--state-learning)' }}>
                  {plannedQueue.learning}
                </div>
              </div>
              <div
                style={{
                  padding: '12px 10px',
                  borderRadius: 10,
                  background: 'var(--bg)',
                  textAlign: 'center',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>مراجعة مستحقة</div>
                <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--primary)' }}>
                  {plannedQueue.review}
                </div>
              </div>
            </div>
          </div>

          {totalPlannedToday > 0 ? (
            <Link
              href={`/decks/${deck.id}/play`}
              className="btn btn-primary"
              style={{ height: 46, fontSize: 15.5, width: '100%' }}
            >
              <Play size={17} />
              بدء الدراسة المخطّطة ({totalPlannedToday} بطاقة)
            </Link>
          ) : (
            <div
              style={{
                padding: '12px 16px',
                borderRadius: 10,
                background: 'var(--success-soft)',
                color: 'var(--success)',
                fontSize: 14,
                fontWeight: 700,
                textAlign: 'center',
              }}
            >
              أتممت حصة اليوم المخطّطة بالكامل! يمكنك بدء جلسة دراسة مخصّصة من البطاقة المجاورة في أي
              وقت.
            </div>
          )}
        </section>

        {/* Card 2: Custom Study Session Builder */}
        <section
          className="surface-card"
          style={{
            padding: 24,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 16,
            borderTop: '4px solid var(--accent)',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: 'var(--text)' }}>
                دراسة مخصّصة لهذا اليوم
              </h2>
              <span className="badge" style={{ background: 'var(--accent-soft)' }}>
                <Sparkles size={12} /> متاحة دائماً
              </span>
            </div>
            <p style={{ margin: '6px 0 14px 0', fontSize: 14, color: 'var(--muted)', lineHeight: 1.65 }}>
              خصّص جلسة إضافية لزيادة ورد اليوم، المراجعة الاستباقية لأيام قادمة، أو تثبيت الأحزاب
              حتى بعد إتمام حصتك اليومية.
            </p>

            {/* Mode Selector Pills */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 8,
                marginBottom: 14,
              }}
            >
              {(
                [
                  {
                    id: 'extra_new',
                    label: 'زيادة البطاقات الجديدة',
                    icon: Plus,
                  },
                  {
                    id: 'review_ahead',
                    label: 'مراجعة استباقية لأيام قادمة',
                    icon: CalendarClock,
                  },
                  {
                    id: 'lapsed',
                    label: 'مراجعة البطاقات المتعثّرة',
                    icon: Flame,
                  },
                  {
                    id: 'hizb_cram',
                    label: 'تسميع نطاق أحزاب محدّد',
                    icon: Compass,
                  },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = customMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCustomMode(opt.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      padding: '9px 11px',
                      borderRadius: 8,
                      fontSize: 13,
                      fontWeight: active ? 700 : 500,
                      border: active ? '1.5px solid var(--primary)' : '1px solid var(--border)',
                      background: active ? 'var(--elevated)' : 'var(--bg)',
                      color: active ? 'var(--primary)' : 'var(--text)',
                      textAlign: 'right',
                    }}
                  >
                    <Icon size={14} />
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Dynamic Configuration Box */}
            <div
              style={{
                padding: 14,
                borderRadius: 10,
                background: 'var(--bg)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              {customMode === 'extra_new' && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                      عدد الأثمان الجديدة الإضافية لهذه الجلسة:
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                      المتبقي غير المدروس في الورد: {customAvailability.remainingUnseenNew} بطاقة
                    </div>
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, customAvailability.remainingUnseenNew)}
                    className="input-field"
                    style={{ width: 90, textAlign: 'center', fontWeight: 700 }}
                    value={extraNewCount}
                    onChange={(e) => setExtraNewCount(Math.max(1, Number(e.target.value) || 1))}
                  />
                </div>
              )}

              {customMode === 'review_ahead' && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                      تقديم مراجعة البطاقات المستحقة خلال (أيام قادمة):
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                      البطاقات المجدولة خلال ٣٠ يوماً قادمة: {customAvailability.reviewableAhead30d}{' '}
                      بطاقة
                    </div>
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    className="input-field"
                    style={{ width: 90, textAlign: 'center', fontWeight: 700 }}
                    value={aheadDays}
                    onChange={(e) => setAheadDays(Math.max(1, Number(e.target.value) || 1))}
                  />
                </div>
              )}

              {customMode === 'lapsed' && (
                <div style={{ fontSize: 13.5 }}>
                  <div style={{ fontWeight: 700 }}>تركيز على المواضع التي سبق التعثّر فيها</div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 3 }}>
                    عدد البطاقات المتعثّرة المتوفرة حالياً:{' '}
                    <strong>{customAvailability.lapsedOrRelearning}</strong> بطاقة.
                  </div>
                </div>
              )}

              {customMode === 'hizb_cram' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 140 }}>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>اختر نطاق الأحزاب للتسميع:</div>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                      يشمل البطاقات النشطة ضمن هذا النطاق بالترتيب المصحفي
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>من</span>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      className="input-field"
                      style={{ width: 70, textAlign: 'center', padding: '6px 8px' }}
                      value={fromHizb}
                      onChange={(e) => setFromHizb(Math.max(1, Number(e.target.value) || 1))}
                    />
                    <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>إلى</span>
                    <input
                      type="number"
                      min={fromHizb}
                      max={60}
                      className="input-field"
                      style={{ width: 70, textAlign: 'center', padding: '6px 8px' }}
                      value={toHizb}
                      onChange={(e) => setToHizb(Math.max(fromHizb, Number(e.target.value) || 60))}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            className="btn btn-accent"
            style={{ height: 46, fontSize: 15.5, width: '100%' }}
            disabled={!canLaunchCustom}
            onClick={handleLaunchCustomStudy}
          >
            <Sparkles size={17} />
            {canLaunchCustom
              ? 'بدء جلسة الدراسة المخصّصة الآن'
              : 'لا توجد بطاقات متوفرة لهذا الخيار حالياً'}
          </button>
        </section>
      </div>

      {/* Paginated Deck Cards Browser Table */}
      <section className="surface-card" style={{ overflow: 'hidden' }}>
        <div
          style={{
            padding: '18px 22px',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800, color: 'var(--text)' }}>
              جدول بطاقات الورد ({cardsData?.totalAll ?? deck.totalCards} بطاقة)
            </h2>
            <p style={{ margin: '2px 0 0 0', fontSize: 13, color: 'var(--muted)' }}>
              تصفّح جميع الأثمان، نطاق آياتها، مواعيد استحقاقها، وحالاتها مع إمكانية التعليق أو
              التأجيل المباشر
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', width: 250 }}>
              <Search
                size={15}
                color="var(--muted)"
                style={{ position: 'absolute', right: 11, top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                type="search"
                className="input-field"
                style={{ height: 36, paddingRight: 34, fontSize: 13.5 }}
                placeholder="بحث بالسورة، الحزب، أو الآية..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>

            <select
              aria-label="تصفية حسب الحالة"
              className="select-field"
              style={{ height: 36, width: 185, padding: '2px 10px', fontSize: 13.5 }}
              value={bucketFilter}
              onChange={(e) => {
                setBucketFilter(e.target.value as EffectiveCardBucket | 'all');
                setPage(1);
              }}
            >
              <option value="all">جميع الحالات ({cardsData?.totalAll ?? deck.totalCards})</option>
              {ALL_CARD_BUCKETS.map((b) => (
                <option key={b} value={b}>
                  {CARD_BUCKET_LABELS_AR[b]} ({cardsData?.bucketCounts[b] ?? 0})
                </option>
              ))}
            </select>

            <select
              aria-label="عدد الصفوف في الصفحة"
              className="select-field"
              style={{ height: 36, width: 115, padding: '2px 10px', fontSize: 13.5 }}
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value) || 20);
                setPage(1);
              }}
            >
              <option value={15}>١٥ / صفحة</option>
              <option value={20}>٢٠ / صفحة</option>
              <option value={50}>٥٠ / صفحة</option>
            </select>
          </div>
        </div>

        {/* Table */}
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr
                style={{
                  background: 'var(--bg)',
                  borderBottom: '1px solid var(--border)',
                  color: 'var(--muted)',
                  fontSize: 13,
                }}
              >
                <th style={{ textAlign: 'right', padding: '11px 18px', whiteSpace: 'nowrap' }}>
                  # / الموضع
                </th>
                <th style={{ textAlign: 'right', padding: '11px 14px' }}>نطاق الآيات ومطلع الثمن</th>
                <th style={{ textAlign: 'right', padding: '11px 14px', whiteSpace: 'nowrap' }}>
                  الصفحة
                </th>
                <th style={{ textAlign: 'right', padding: '11px 14px', whiteSpace: 'nowrap' }}>
                  الحالة
                </th>
                <th style={{ textAlign: 'right', padding: '11px 14px', whiteSpace: 'nowrap' }}>
                  الاستحقاق
                </th>
                <th style={{ textAlign: 'right', padding: '11px 14px', whiteSpace: 'nowrap' }}>
                  الفاصل / المراجعات
                </th>
                <th style={{ textAlign: 'left', padding: '11px 18px', whiteSpace: 'nowrap' }}>
                  إجراءات
                </th>
              </tr>
            </thead>
            <tbody>
              {loadingCards && !cardsData ? (
                <tr>
                  <td colSpan={7}>
                    <BrandLoadingState
                      text="جاري تحميل البطاقات..."
                      size="sm"
                      paddingY="20px"
                    />
                  </td>
                </tr>
              ) : !cardsData || cardsData.items.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: 36, textAlign: 'center', color: 'var(--muted)' }}>
                    لا توجد بطاقات تطابق معايير البحث أو التصفية المحدّدة.
                  </td>
                </tr>
              ) : (
                cardsData.items.map((card) => {
                  const st = BUCKET_STYLES[card.effectiveBucket];
                  const hasMidAyah =
                    card.contentRef.start.anchor === 'from_thumun_marker' ||
                    card.contentRef.end.anchor === 'until_thumun_marker';
                  const spanText = card.contentRef.meta?.labelAr?.replace(/^.*\((.*)\)$/, '$1') ??
                    `${card.contentRef.start.surah}:${card.contentRef.start.ayah} – ${card.contentRef.end.surah}:${card.contentRef.end.ayah}`;

                  return (
                    <tr
                      key={card.id}
                      style={{
                        borderBottom: '1px solid var(--border-subtle)',
                        opacity: card.effectiveBucket === 'suspended' ? 0.68 : 1,
                      }}
                    >
                      <td style={{ padding: '12px 18px', whiteSpace: 'nowrap' }}>
                        <div style={{ fontWeight: 700, color: 'var(--primary)' }}>
                          {card.ordinalLabel}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                          ثُمُن رقم {card.partitionIndex + 1}
                        </div>
                      </td>

                      <td style={{ padding: '12px 14px', maxWidth: 360 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700 }}>{spanText}</span>
                          {hasMidAyah && (
                            <span
                              style={{
                                fontSize: 11,
                                padding: '1px 6px',
                                borderRadius: 4,
                                background: 'var(--accent-soft)',
                                color: 'var(--text)',
                              }}
                            >
                              مقترن بعلامة ثُمُن وسط الآية
                            </span>
                          )}
                        </div>
                        {card.contentRef.meta?.openingSnippetAr && (
                          <div
                            style={{
                              fontSize: 13,
                              color: 'var(--muted)',
                              marginTop: 3,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            ﴿ {card.contentRef.meta.openingSnippetAr} ... ﴾
                          </div>
                        )}
                      </td>

                      <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
                        <Link
                          href={`/mushafs/${deck.mushafId}?page=${card.startPage}`}
                          className="badge"
                          style={{ cursor: 'pointer' }}
                          title="فتح الصفحة في المصحف"
                        >
                          ص {card.startPage}
                          {card.endPage !== card.startPage ? `–${card.endPage}` : ''}
                          <ExternalLink size={11} />
                        </Link>
                      </td>

                      <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '3px 10px',
                            borderRadius: 999,
                            fontSize: 12,
                            fontWeight: 700,
                            background: st.bg,
                            color: st.color,
                          }}
                        >
                          {CARD_BUCKET_LABELS_AR[card.effectiveBucket]}
                        </span>
                      </td>

                      <td style={{ padding: '12px 14px', whiteSpace: 'nowrap', fontSize: 13 }}>
                        {formatDueDateAr(card.dueAt, card.effectiveBucket)}
                      </td>

                      <td style={{ padding: '12px 14px', whiteSpace: 'nowrap', fontSize: 13, color: 'var(--muted)' }}>
                        <div>
                          {card.intervalDays > 0 ? `${card.intervalDays} يوم` : '—'} •{' '}
                          {card.reviewCount} مراجعة
                        </div>
                        {card.lapseCount > 0 && (
                          <div style={{ fontSize: 11.5, color: 'var(--danger)' }}>
                            {card.lapseCount} تعثّر
                          </div>
                        )}
                      </td>

                      <td style={{ padding: '12px 18px', whiteSpace: 'nowrap', textAlign: 'left' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          {card.effectiveBucket === 'buried' ? (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ height: 28, padding: '0 8px', fontSize: 12 }}
                              onClick={() => handleRowCardAction(card.id, 'unbury')}
                            >
                              <RotateCcw size={12} />
                              إلغاء التأجيل
                            </button>
                          ) : (
                            card.suspendedAt === null && (
                              <button
                                type="button"
                                className="btn btn-ghost"
                                style={{ height: 28, padding: '0 8px', fontSize: 12 }}
                                onClick={() => handleRowCardAction(card.id, 'bury')}
                                title="تأجيل للغد"
                              >
                                <Moon size={13} />
                              </button>
                            )
                          )}

                          {card.suspendedAt !== null ? (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ height: 28, padding: '0 8px', fontSize: 12 }}
                              onClick={() => handleRowCardAction(card.id, 'unsuspend')}
                            >
                              <RotateCcw size={12} />
                              تفعيل
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ height: 28, padding: '0 8px', fontSize: 12 }}
                              onClick={() => handleRowCardAction(card.id, 'suspend')}
                              title="تعليق البطاقة"
                            >
                              <PauseCircle size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {cardsData && cardsData.totalFiltered > 0 && (
          <div
            style={{
              padding: '14px 22px',
              background: 'var(--bg)',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <span style={{ fontSize: 13, color: 'var(--muted)' }}>
              عرض {(cardsData.page - 1) * cardsData.pageSize + 1} –{' '}
              {Math.min(cardsData.totalFiltered, cardsData.page * cardsData.pageSize)} من أصل{' '}
              <strong>{cardsData.totalFiltered}</strong> بطاقة
            </span>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ height: 32, padding: '0 8px' }}
                disabled={cardsData.page <= 1}
                onClick={() => setPage(1)}
                title="الصفحة الأولى"
              >
                <ChevronsRight size={15} />
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ height: 32, padding: '0 10px', fontSize: 13 }}
                disabled={cardsData.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronRight size={15} />
                السابق
              </button>

              <span style={{ padding: '0 10px', fontSize: 13.5, fontWeight: 700 }}>
                صفحة {cardsData.page} من {cardsData.totalPages}
              </span>

              <button
                type="button"
                className="btn btn-secondary"
                style={{ height: 32, padding: '0 10px', fontSize: 13 }}
                disabled={cardsData.page >= cardsData.totalPages}
                onClick={() => setPage((p) => Math.min(cardsData.totalPages, p + 1))}
              >
                التالي
                <ChevronLeft size={15} />
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ height: 32, padding: '0 8px' }}
                disabled={cardsData.page >= cardsData.totalPages}
                onClick={() => setPage(cardsData.totalPages)}
                title="الصفحة الأخيرة"
              >
                <ChevronsLeft size={15} />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Edit Deck Information Modal */}
      <Dialog.Root open={editOpen} onOpenChange={setEditOpen}>
        <Dialog.Portal>
          <Dialog.Overlay
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(18, 51, 37, 0.48)',
              zIndex: 70,
            }}
          />
          <Dialog.Content
            dir="rtl"
            className="surface-card"
            style={{
              position: 'fixed',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              width: 520,
              maxWidth: '94vw',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: 26,
              zIndex: 75,
            }}
          >
            <Dialog.Title style={{ margin: '0 0 6px 0', fontSize: 20, fontWeight: 800, color: 'var(--primary)' }}>
              تعديل بيانات وإعدادات الورد
            </Dialog.Title>
            <Dialog.Description style={{ margin: '0 0 18px 0', fontSize: 13.5, color: 'var(--muted)' }}>
              عدّل اسم الورد، الوصف، معدل البطاقات الجديدة يومياً، أو الوسوم المرتبطة به.
            </Dialog.Description>

            <form onSubmit={handleSaveDeckEdit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <label style={{ display: 'block', fontWeight: 700, fontSize: 14, marginBottom: 5 }}>
                  اسم الورد *
                </label>
                <input
                  type="text"
                  className="input-field"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 700, fontSize: 14, marginBottom: 5 }}>
                  الوصف
                </label>
                <textarea
                  rows={2}
                  className="textarea-field"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 700, fontSize: 14, marginBottom: 5 }}>
                  السقف اليومي للبطاقات الجديدة (ثُمُن/يوم)
                </label>
                <input
                  type="number"
                  min={0}
                  max={480}
                  className="input-field"
                  style={{ width: 140 }}
                  value={editDailyLimit}
                  onChange={(e) => setEditDailyLimit(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 700, fontSize: 14, marginBottom: 6 }}>
                  الوسوم
                </label>
                {allTags.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                    {allTags.map((t) => {
                      const active = editTagIds.includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          className="badge"
                          onClick={() =>
                            setEditTagIds((prev) =>
                              prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                            )
                          }
                          style={{
                            background: active ? 'var(--primary)' : 'var(--bg)',
                            color: active ? '#FBF9F4' : 'var(--text)',
                            borderColor: active ? 'var(--primary)' : 'var(--border)',
                          }}
                        >
                          <TagIcon size={11} /> {t.name}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    className="input-field"
                    style={{ flex: 1, minWidth: 160, height: 34, fontSize: 13 }}
                    placeholder="إنشاء وسم جديد..."
                    value={newTagName}
                    onChange={(e) => setNewTagName(e.target.value)}
                  />
                  <select
                    className="select-field"
                    style={{ width: 115, height: 34, padding: '2px 8px', fontSize: 13 }}
                    value={newTagColor}
                    onChange={(e) => setNewTagColor(e.target.value)}
                  >
                    <option value="emerald">زمردي</option>
                    <option value="amber">ذهبي</option>
                    <option value="teal">فيروزي</option>
                    <option value="crimson">ياقوتي</option>
                  </select>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ height: 34, fontSize: 12.5 }}
                    onClick={handleCreateTag}
                    disabled={!newTagName.trim()}
                  >
                    <Plus size={14} /> إضافة
                  </button>
                </div>
              </div>

              {editError && (
                <div
                  style={{
                    padding: 10,
                    borderRadius: 6,
                    background: 'var(--danger-soft)',
                    color: 'var(--danger)',
                    fontSize: 13.5,
                  }}
                >
                  {editError}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <Dialog.Close asChild>
                  <button type="button" className="btn btn-secondary">
                    إلغاء
                  </button>
                </Dialog.Close>
                <button type="submit" className="btn btn-primary" disabled={savingEdit}>
                  {savingEdit ? 'جاري الحفظ...' : 'حفظ التعديلات'}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </main>
  );
}
