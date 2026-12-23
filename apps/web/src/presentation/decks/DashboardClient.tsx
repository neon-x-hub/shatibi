'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as Dialog from '@radix-ui/react-dialog';
import {
  BarChart3,
  BookOpen,
  Clock,
  Download,
  Flame,
  FolderPlus,
  Play,
  Search,
  Sparkles,
  Tag as TagIcon,
  Trash2,
  Upload,
} from 'lucide-react';
import { DeckSummaryItem } from '@/application/services';
import { MushafRecord, Tag } from '@/domain/deck/entities';
import { getDeckUnitLabels } from '@/domain/deck/partitioning';
import { RIWAYAH_LABELS_AR } from '@/domain/quran/types';
import { DeckExplainerModal } from './DeckExplainerModal';
import { DeckImportModal } from './DeckImportModal';

function formatLastReviewedLabel(activity: DeckSummaryItem['activity']): string {
  if (!activity.lastReviewedAt) return 'لم يُسمَّع بعد';
  if (activity.studiedToday) return 'آخر تسميع: اليوم';

  const diffDays = Math.floor((Date.now() - activity.lastReviewedAt) / 86_400_000);
  if (diffDays <= 1) return 'آخر تسميع: أمس';
  if (diffDays <= 10) return `آخر تسميع: منذ ${diffDays} أيام`;
  return `آخر تسميع: ${new Date(activity.lastReviewedAt).toLocaleDateString('ar-DZ', {
    month: 'short',
    day: 'numeric',
  })}`;
}

const TAG_COLORS: Record<string, { bg: string; text: string }> = {
  emerald: { bg: 'rgba(20, 78, 53, 0.12)', text: '#144E35' },
  amber: { bg: 'rgba(196, 154, 69, 0.2)', text: '#8C681E' },
  teal: { bg: 'rgba(40, 100, 120, 0.14)', text: '#286478' },
  crimson: { bg: 'rgba(158, 42, 43, 0.12)', text: '#9E2A2B' },
};

export interface DashboardClientProps {
  initialDecks: DeckSummaryItem[];
  mushafs: MushafRecord[];
  tags: Tag[];
  dailyStreak: {
    currentStreak: number;
    studiedToday: boolean;
  };
}

export function DashboardClient({
  initialDecks,
  mushafs,
  tags,
  dailyStreak,
}: DashboardClientProps) {
  const router = useRouter();
  const [decks, setDecks] = useState<DeckSummaryItem[]>(initialDecks);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMushafId, setSelectedMushafId] = useState<string>('all');
  const [selectedTagId, setSelectedTagId] = useState<string>('all');
  const [deletingDeck, setDeletingDeck] = useState<DeckSummaryItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const filteredDecks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return decks.filter((item) => {
      if (q && !item.deck.title.toLowerCase().includes(q)) return false;
      if (selectedMushafId !== 'all' && item.deck.mushafId !== selectedMushafId) return false;
      if (selectedTagId !== 'all' && !item.deck.tagIds.includes(selectedTagId)) return false;
      return true;
    });
  }, [decks, searchQuery, selectedMushafId, selectedTagId]);

  const globalStats = useMemo(() => {
    let dueReviews = 0;
    let newToday = 0;
    for (const d of decks) {
      dueReviews += d.dueCounts.learning + d.dueCounts.review;
      newToday += d.dueCounts.newAvailable;
    }
    return { dueReviews, newToday };
  }, [decks]);

  const confirmDelete = async () => {
    if (!deletingDeck) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/decks/${deletingDeck.deck.id}`, { method: 'DELETE' });
      if (res.ok) {
        setDecks((prev) => prev.filter((x) => x.deck.id !== deletingDeck.deck.id));
        setDeletingDeck(null);
        router.refresh();
      }
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <main className="page-container">
      {/* Welcome & Global Overview Banner */}
      <section
        className="surface-card"
        style={{
          padding: '24px 28px',
          marginBottom: 24,
          background: 'linear-gradient(125deg, #144E35 0%, #1E6346 65%, #2B7556 100%)',
          color: '#FBF9F4',
          border: 'none',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 20,
        }}
      >
        <div style={{ maxWidth: 620 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            {/* <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12.5,
                padding: '3px 10px',
                borderRadius: 999,
                background: 'rgba(251, 249, 244, 0.14)',
              }}
            >
              <Sparkles size={13} color="#E6C373" />
              الإصدار 0.1.0 • حفظ القرآن الكريم بالتكرار المتباعد
            </div> */}
            <DeckExplainerModal triggerVariant="banner" triggerLabel="كيف يعمل؟" />
          </div>
          <h1 style={{ margin: '0 0 8px 0', fontSize: 28, fontWeight: 800 }}>
            لوحة الأوراد والمراجعة اليومية
          </h1>
          <p style={{ margin: 0, fontSize: 15, opacity: 0.9, lineHeight: 1.7 }}>
            نظّم ختمات الحفظ والمراجعة مباشرةً على صفحات المصحف الشريف، مع جدولة ذكية تضمن رسوخ
            المحفوظ واستدامة الورد اليومي.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
          <div
            style={{
              minWidth: 118,
              padding: '12px 16px',
              borderRadius: 12,
              background: 'rgba(251, 249, 244, 0.11)',
              border: '1px solid rgba(251, 249, 244, 0.18)',
            }}
          >
            <div style={{ fontSize: 12.5, opacity: 0.85 }}>مراجعات مستحقة اليوم</div>
            <div style={{ fontSize: 26, fontWeight: 800 }}>{globalStats.dueReviews}</div>
          </div>
          <div
            style={{
              minWidth: 118,
              padding: '12px 16px',
              borderRadius: 12,
              background: 'rgba(251, 249, 244, 0.11)',
              border: '1px solid rgba(251, 249, 244, 0.18)',
            }}
          >
            <div style={{ fontSize: 12.5, opacity: 0.85 }}>بطاقات جديدة اليوم</div>
            <div style={{ fontSize: 26, fontWeight: 800, color: '#F0CE7E' }}>
              {globalStats.newToday}
            </div>
          </div>
          <div
            style={{
              minWidth: 138,
              padding: '12px 16px',
              borderRadius: 12,
              background: 'rgba(251, 249, 244, 0.11)',
              border: '1px solid rgba(251, 249, 244, 0.18)',
            }}
          >
            <div style={{ fontSize: 12.5, opacity: 0.85, display: 'flex', alignItems: 'center', gap: 5 }}>
              <Flame
                size={14}
                color={dailyStreak.currentStreak > 0 ? '#F0CE7E' : 'rgba(251,249,244,0.75)'}
                fill={dailyStreak.studiedToday ? '#F0CE7E' : 'none'}
              />
              <span>المواظبة اليومية</span>
            </div>
            <div style={{ fontSize: 26, fontWeight: 800, display: 'flex', alignItems: 'baseline', gap: 6 }}>
              <span>{dailyStreak.currentStreak}</span>
              <span style={{ fontSize: 13.5, fontWeight: 600, opacity: 0.9 }}>
                {dailyStreak.currentStreak === 1
                  ? 'يوم'
                  : dailyStreak.currentStreak === 2
                  ? 'يومان'
                  : dailyStreak.currentStreak >= 3 && dailyStreak.currentStreak <= 10
                  ? 'أيام'
                  : 'يوماً'}
              </span>
            </div>
            {/* <div style={{ fontSize: 11, opacity: 0.8, marginTop: 2 }}>
              {dailyStreak.studiedToday
                ? 'تم إنجاز ورد اليوم ✓'
                : dailyStreak.currentStreak > 0
                ? 'راجع اليوم لاستمرار السلسلة'
                : 'ابدأ سلسلتك اليوم'}
            </div> */}
          </div>
        </div>
      </section>

      {/* Quick Actions + Search & Filters Row */}
      <section
        className="surface-card"
        style={{
          padding: 16,
          marginBottom: 24,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', flex: 1, minWidth: 260, gap: 10, flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: '1 1 240px' }}>
            <Search
              size={16}
              color="var(--muted)"
              style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)' }}
            />
            <input
              type="search"
              className="input-field"
              style={{ paddingRight: 36 }}
              placeholder="ابحث باسم الورد أو المجموعة..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <select
            aria-label="تصفية حسب المصحف"
            className="select-field"
            style={{ width: 210 }}
            value={selectedMushafId}
            onChange={(e) => setSelectedMushafId(e.target.value)}
          >
            <option value="all">جميع المصاحف</option>
            {mushafs.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>

          {tags.length > 0 && (
            <select
              aria-label="تصفية حسب الوسم"
              className="select-field"
              style={{ width: 175 }}
              value={selectedTagId}
              onChange={(e) => setSelectedTagId(e.target.value)}
            >
              <option value="all">جميع الوسوم</option>
              {tags.map((t) => (
                <option key={t.id} value={t.id}>
                  # {t.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Link href="/mushafs" className="btn btn-secondary">
            <BookOpen size={15} />
            تصفح المصاحف ({mushafs.length})
          </Link>
          <Link href="/mushafs/new" className="btn btn-secondary">
            <Upload size={15} />
            استيراد مصحف
          </Link>
          <DeckImportModal
            mushafs={mushafs}
            onImported={async () => {
              const res = await fetch('/api/decks', { cache: 'no-store' });
              if (res.ok) {
                const data = await res.json();
                setDecks(data.decks ?? []);
              }
              router.refresh();
            }}
          />
          <Link href="/decks/new" className="btn btn-primary">
            <FolderPlus size={15} />
            إنشاء ورد جديد
          </Link>
        </div>
      </section>

      {/* Deck Listing */}
      {filteredDecks.length === 0 ? (
        <section
          className="surface-card"
          style={{
            padding: '54px 24px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <BookOpen size={40} color="var(--accent)" />
          <h2 style={{ margin: 0, fontSize: 21, fontWeight: 800 }}>
            {decks.length === 0
              ? 'لا توجد أوراد حفظ بعد — ابدأ بإنشاء وردك القرآني الأول'
              : 'لا توجد أوراد تطابق معايير البحث الحالية'}
          </h2>
          <p style={{ margin: 0, maxWidth: 480, color: 'var(--muted)', fontSize: 15 }}>
            يمكنك تقسيم المصحف الشريف إلى ٤٨٠ ثُمناً (أو اختيار نطاق محدد من الأحزاب) وتحديد معدل
            حفظك اليومي ليقوم محرك التكرار المتباعد بجدولتها تلقائياً.
          </p>
          <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
            <Link href="/decks/new" className="btn btn-primary" style={{ height: 42, padding: '0 22px' }}>
              <FolderPlus size={16} />
              إنشاء ورد حفظ قرآني
            </Link>
            {mushafs[0] && (
              <Link
                href={`/mushafs/${mushafs[0].id}`}
                className="btn btn-secondary"
                style={{ height: 42 }}
              >
                <BookOpen size={16} />
                معاينة {mushafs[0].title}
              </Link>
            )}
          </div>
        </section>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(370px, 1fr))',
            gap: 20,
          }}
        >
          {filteredDecks.map((item) => {
            const { deck, mushaf, tags: deckTags, dueCounts, progress, activity } = item;
            const totalActionableToday =
              dueCounts.learning + dueCounts.review + dueCounts.newAvailable;

            return (
              <article
                key={deck.id}
                className="surface-card"
                style={{
                  padding: 20,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, flexWrap: 'wrap' }}>
                      {mushaf && (
                        <span className="badge" style={{ fontSize: 11.5 }}>
                          {mushaf.title} • {RIWAYAH_LABELS_AR[mushaf.riwayah].split(' ')[0]}
                        </span>
                      )}
                      <span
                        className="badge"
                        style={{
                          fontSize: 11.5,
                          background: activity.studiedToday
                            ? 'var(--success-soft)'
                            : activity.lastReviewedAt
                            ? 'var(--elevated)'
                            : 'var(--bg)',
                          color: activity.studiedToday ? 'var(--success)' : 'var(--muted)',
                        }}
                      >
                        <Clock size={11} />
                        {formatLastReviewedLabel(activity)}
                      </span>
                      {activity.streakDays > 0 && (
                        <span
                          className="badge"
                          style={{
                            fontSize: 11.5,
                            background: 'var(--accent-soft)',
                            color: '#8C681E',
                          }}
                        >
                          <Flame size={11} />
                          {activity.streakDays} {activity.streakDays === 1 ? 'يوم' : activity.streakDays === 2 ? 'يومان' : activity.streakDays <= 10 ? 'أيام' : 'يوماً'}
                        </span>
                      )}
                    </div>
                    <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: 'var(--text)' }}>
                      <Link
                        href={`/decks/${deck.id}`}
                        style={{ color: 'inherit' }}
                      >
                        {deck.title}
                      </Link>
                    </h2>
                    {deck.description && (
                      <p style={{ margin: '4px 0 0 0', fontSize: 13.5, color: 'var(--muted)' }}>
                        {deck.description}
                      </p>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                    <a
                      href={`/api/decks/${deck.id}/export`}
                      download
                      className="btn btn-ghost"
                      style={{ height: 32, width: 32, padding: 0, color: 'var(--muted)' }}
                      title="تصدير الورد (.json)"
                      aria-label={`تصدير ورد ${deck.title}`}
                    >
                      <Download size={15} />
                    </a>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ height: 32, width: 32, padding: 0, color: 'var(--muted)' }}
                      onClick={() => setDeletingDeck(item)}
                      title="حذف الورد"
                      aria-label={`حذف ورد ${deck.title}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {deckTags.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {deckTags.map((t) => {
                      const style = TAG_COLORS[t.color] ?? TAG_COLORS.emerald;
                      return (
                        <span
                          key={t.id}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '2px 9px',
                            borderRadius: 999,
                            fontSize: 12,
                            fontWeight: 600,
                            background: style.bg,
                            color: style.text,
                          }}
                        >
                          <TagIcon size={11} />
                          {t.name}
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Progress Bar */}
                <div
                  style={{
                    background: 'var(--bg)',
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 13,
                      marginBottom: 6,
                    }}
                  >
                    <span style={{ color: 'var(--muted)' }}>تقدّم الحفظ</span>
                    <span style={{ fontWeight: 700, color: 'var(--primary)' }}>
                      {progress.learnedCards} / {progress.totalCards}{' '}
                      {getDeckUnitLabels(deck.partitioningConfig).singular} ({progress.percentage}%)
                    </span>
                  </div>
                  <div
                    style={{
                      height: 8,
                      borderRadius: 999,
                      background: 'var(--elevated)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.min(100, progress.percentage)}%`,
                        height: '100%',
                        background: 'linear-gradient(90deg, var(--secondary), var(--primary))',
                        borderRadius: 999,
                        transition: 'width 300ms var(--ease-out)',
                      }}
                    />
                  </div>
                </div>

                {/* Due Counters */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  <div
                    style={{
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'var(--bg)',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>جديد اليوم</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--state-new)' }}>
                      {dueCounts.newAvailable}
                    </div>
                  </div>
                  <div
                    style={{
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'var(--bg)',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>قيد التثبيت</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--state-learning)' }}>
                      {dueCounts.learning}
                    </div>
                  </div>
                  <div
                    style={{
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'var(--bg)',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>مراجعة مستحقة</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--primary)' }}>
                      {dueCounts.review}
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                  <Link
                    href={`/decks/${deck.id}`}
                    className="btn btn-primary"
                    style={{ flex: 1 }}
                  >
                    <Play size={15} />
                    {totalActionableToday > 0
                      ? `فتح الورد والدراسة (${totalActionableToday})`
                      : 'فتح الورد والدراسة المخصّصة'}
                  </Link>
                  <Link
                    href={`/decks/${deck.id}/stats`}
                    className="btn btn-secondary"
                    title="إحصائيات الورد"
                  >
                    <BarChart3 size={15} />
                    الإحصائيات
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Radix Delete Confirmation Dialog */}
      <Dialog.Root open={Boolean(deletingDeck)} onOpenChange={(o) => !o && setDeletingDeck(null)}>
        <Dialog.Portal>
          <Dialog.Overlay
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(18, 51, 37, 0.45)',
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
              width: 420,
              maxWidth: '92vw',
              padding: 24,
              zIndex: 75,
            }}
          >
            <Dialog.Title style={{ margin: '0 0 8px 0', fontSize: 19, fontWeight: 800 }}>
              تأكيد حذف الورد
            </Dialog.Title>
            <Dialog.Description
              style={{ margin: '0 0 20px 0', fontSize: 14.5, color: 'var(--muted)', lineHeight: 1.7 }}
            >
              هل أنت متأكد من حذف ورد «{deletingDeck?.deck.title}»؟ سيتم حذف جميع بطاقاته وسجل
              مراجعاته نهائياً دون المساس بملفات المصحف الشريف.
            </Dialog.Description>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <Dialog.Close asChild>
                <button type="button" className="btn btn-secondary">
                  إلغاء
                </button>
              </Dialog.Close>
              <button
                type="button"
                className="btn"
                style={{ background: 'var(--danger)', color: '#fff' }}
                disabled={isDeleting}
                onClick={confirmDelete}
              >
                {isDeleting ? 'جاري الحذف...' : 'حذف الورد نهائياً'}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </main>
  );
}
