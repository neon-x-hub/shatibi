'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Calendar, Clock, Flame, Layers, Play, RotateCcw, TrendingUp } from 'lucide-react';
import { Card, Deck, MushafRecord } from '@/domain/deck/entities';
import { getDeckUnitLabels } from '@/domain/deck/partitioning';
import {
  ALL_CARD_BUCKETS,
  CARD_BUCKET_LABELS_AR,
  DeckStatistics,
  EffectiveCardBucket,
} from '@/domain/statistics/types';
import { BrandLoadingState } from '@/presentation/design-system/LoadingShimmer';

const BUCKET_COLORS: Record<EffectiveCardBucket, string> = {
  new: 'var(--state-new)',
  learning: 'var(--state-learning)',
  relearning: 'var(--state-relearning)',
  young: 'var(--state-young)',
  mature: 'var(--state-mature)',
  suspended: 'var(--state-suspended)',
  buried: 'var(--state-buried)',
};

const HEATMAP_COLORS = [
  'var(--heatmap-0)',
  'var(--heatmap-1)',
  'var(--heatmap-2)',
  'var(--heatmap-3)',
  'var(--heatmap-4)',
] as const;

export default function DeckStatisticsPage() {
  const params = useParams<{ id: string }>();
  const deckId = params.id;

  const [stats, setStats] = useState<DeckStatistics | null>(null);
  const [deck, setDeck] = useState<Deck | null>(null);
  const [mushaf, setMushaf] = useState<MushafRecord | null>(null);
  const [suspendedCards, setSuspendedCards] = useState<Card[]>([]);
  const [forecastDays, setForecastDays] = useState<number>(30);
  const [hoveredDay, setHoveredDay] = useState<{ dateKey: string; count: number } | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [statsRes, suspRes] = await Promise.all([
        fetch(`/api/decks/${deckId}/stats?forecastDays=${forecastDays}`, { cache: 'no-store' }),
        fetch(`/api/decks/${deckId}/cards?suspendedOnly=true`, { cache: 'no-store' }),
      ]);
      if (statsRes.ok) {
        const sData = await statsRes.json();
        setStats(sData.stats);
        setDeck(sData.deck);
        setMushaf(sData.mushaf);
      }
      if (suspRes.ok) {
        const cData = await suspRes.json();
        setSuspendedCards(cData.cards ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [deckId, forecastDays]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleUnsuspend = async (cardId: string) => {
    const res = await fetch(`/api/cards/${cardId}/unsuspend`, { method: 'POST' });
    if (res.ok) {
      await loadData();
    }
  };

  // Compute SVG Donut segments
  const donutSegments = useMemo(() => {
    if (!stats || stats.distribution.totalCards === 0) return [];
    const total = stats.distribution.totalCards;
    const radius = 68;
    const circumference = 2 * Math.PI * radius;
    let cumulativeFraction = 0;

    return ALL_CARD_BUCKETS.map((bucket) => {
      const count = stats.distribution.buckets[bucket].count;
      const fraction = count / total;
      const dashLength = fraction * circumference;
      const dashOffset = -cumulativeFraction * circumference;
      cumulativeFraction += fraction;
      return {
        bucket,
        count,
        dashLength,
        dashOffset,
        circumference,
        color: BUCKET_COLORS[bucket],
      };
    }).filter((s) => s.count > 0);
  }, [stats]);

  // Group 365-day calendar into 53 weekly columns of 7 days
  const calendarWeeks = useMemo(() => {
    if (!stats) return [];
    const days = stats.activityCalendar;
    const weeks: Array<typeof days> = [];
    for (let i = 0; i < days.length; i += 7) {
      weeks.push(days.slice(i, i + 7));
    }
    return weeks;
  }, [stats]);

  if (loading && !stats) {
    return (
      <main className="page-container">
        <BrandLoadingState text="جاري احتساب إحصائيات الورد وسجل المراجعات..." />
      </main>
    );
  }

  if (!stats || !deck) {
    return (
      <main className="page-container">
        <div className="surface-card" style={{ padding: 24, color: 'var(--danger)' }}>
          لم يُعثر على بيانات الورد المطلوب.
        </div>
      </main>
    );
  }

  const maxForecastCount = Math.max(1, ...stats.futureDue.map((d) => d.dueCount));
  const studyMinutesToday = Math.max(
    0,
    Math.round(stats.today.totalStudyDurationMs / 60_000)
  );
  const unit = getDeckUnitLabels(deck.partitioningConfig);

  return (
    <main className="page-container">
      {/* Header */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: 16,
          marginBottom: 24,
        }}
      >
        <div>
          <Link href="/" style={{ fontSize: 13.5, color: 'var(--muted)' }}>
            ← العودة إلى اللوحة الرئيسية
          </Link>
          <h1 style={{ margin: '6px 0 4px 0', fontSize: 28, fontWeight: 800, color: 'var(--primary)' }}>
            إحصائيات «{deck.title}»
          </h1>
          <p style={{ margin: 0, color: 'var(--muted)', fontSize: 14.5 }}>
            {mushaf ? `${mushaf.title} • ` : ''}تاريخ اليوم الدراسي: {stats.studyDayKey}
          </p>
        </div>

        <Link href={`/decks/${deck.id}/play`} className="btn btn-primary" style={{ height: 42 }}>
          <Play size={16} />
          متابعة التسميع والمراجعة
        </Link>
      </div>

      {/* 1. Daily Activity KPI Cards */}
      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: 16,
          marginBottom: 24,
        }}
      >
        <div className="surface-card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--muted)', fontSize: 13.5 }}>
            <TrendingUp size={16} color="var(--state-new)" />
            {unit.plural} جديدة أُدخلت اليوم
          </div>
          <div style={{ fontSize: 32, fontWeight: 800, color: 'var(--state-new)', marginTop: 6 }}>
            {stats.today.newLearnedCount}
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>
            من أصل السقف اليومي ({deck.dailyNewLimit} {unit.singular}/يوم)
          </div>
        </div>

        <div className="surface-card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--muted)', fontSize: 13.5 }}>
            <Flame size={16} color="var(--primary)" />
            مراجعات مكتملة اليوم
          </div>
          <div style={{ fontSize: 32, fontWeight: 800, color: 'var(--primary)', marginTop: 6 }}>
            {stats.today.reviewsCompletedCount}
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>محسوبة من سجل المراجعات الفعلي</div>
        </div>

        <div className="surface-card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--muted)', fontSize: 13.5 }}>
            <Clock size={16} color="var(--accent)" />
            زمن التسميع اليوم
          </div>
          <div style={{ fontSize: 32, fontWeight: 800, color: 'var(--text)', marginTop: 6 }}>
            {studyMinutesToday} <span style={{ fontSize: 15, fontWeight: 600 }}>دقيقة</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>إجمالي وقت التفاعل مع البطاقات</div>
        </div>

        <div className="surface-card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--muted)', fontSize: 13.5 }}>
            <Layers size={16} color="var(--secondary)" />
            إجمالي بطاقات الورد
          </div>
          <div style={{ fontSize: 32, fontWeight: 800, color: 'var(--secondary)', marginTop: 6 }}>
            {stats.distribution.totalCards}
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>{unit.singular} في هذا الورد</div>
        </div>
      </section>

      {/* 2. Future Due Cards Bar Chart + Card State Donut */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))',
          gap: 22,
          marginBottom: 24,
        }}
      >
        {/* Future Due Forecast */}
        <section className="surface-card" style={{ padding: 22 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 18,
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>
                توقعات المراجعات القادمة
              </h2>
              <p style={{ margin: '2px 0 0 0', fontSize: 13, color: 'var(--muted)' }}>
                عدد البطاقات المجدولة للاستحقاق خلال الأيام المقبلة
              </p>
            </div>

            <select
              aria-label="مدى التوقعات"
              className="select-field"
              style={{ width: 120, height: 34, padding: '2px 8px', fontSize: 13 }}
              value={forecastDays}
              onChange={(e) => setForecastDays(Number(e.target.value) || 30)}
            >
              <option value={14}>١٤ يوماً</option>
              <option value={30}>٣٠ يوماً</option>
              <option value={60}>٦٠ يوماً</option>
            </select>
          </div>

          <div
            style={{
              height: 220,
              display: 'flex',
              alignItems: 'flex-end',
              gap: 4,
              padding: '18px 8px 8px 8px',
              background: 'var(--bg)',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            {stats.futureDue.map((bar, idx) => {
              const heightPct = bar.dueCount === 0 ? 3 : Math.max(8, (bar.dueCount / maxForecastCount) * 100);
              return (
                <div
                  key={bar.dateKey}
                  title={`${bar.dateKey}: ${bar.dueCount} بطاقة مستحقة`}
                  style={{
                    flex: 1,
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'flex-end',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  {bar.dueCount > 0 && forecastDays <= 30 && (
                    <span style={{ fontSize: 10, color: 'var(--muted)', fontWeight: 700 }}>
                      {bar.dueCount}
                    </span>
                  )}
                  <div
                    style={{
                      width: '100%',
                      maxWidth: 22,
                      height: `${heightPct}%`,
                      borderRadius: '4px 4px 2px 2px',
                      background:
                        bar.dueCount === 0
                          ? 'var(--elevated)'
                          : idx === 0
                          ? 'var(--accent)'
                          : 'var(--primary)',
                      transition: 'height 220ms var(--ease-out)',
                    }}
                  />
                </div>
              );
            })}
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 12,
              color: 'var(--muted)',
              marginTop: 8,
            }}
          >
            <span>اليوم ({stats.futureDue[0]?.dateKey})</span>
            <span>{stats.futureDue[stats.futureDue.length - 1]?.dateKey}</span>
          </div>
        </section>

        {/* Card State Distribution (Mutually Exclusive Donut + Table) */}
        <section className="surface-card" style={{ padding: 22 }}>
          <h2 style={{ margin: '0 0 4px 0', fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>
            توزيع حالات البطاقات
          </h2>
          <p style={{ margin: '0 0 16px 0', fontSize: 13, color: 'var(--muted)' }}>
            توزيع حصري غير متداخل لجميع بطاقات الورد ({stats.distribution.totalCards} بطاقة = ١٠٠٪)
          </p>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '180px 1fr',
              alignItems: 'center',
              gap: 18,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <svg width="170" height="170" viewBox="0 0 170 170">
                <circle
                  cx="85"
                  cy="85"
                  r="68"
                  fill="none"
                  stroke="var(--elevated)"
                  strokeWidth="22"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.bucket}
                    cx="85"
                    cy="85"
                    r="68"
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="22"
                    strokeDasharray={`${seg.dashLength} ${seg.circumference}`}
                    strokeDashoffset={seg.dashOffset}
                    transform="rotate(-90 85 85)"
                  />
                ))}
                <text
                  x="85"
                  y="81"
                  textAnchor="middle"
                  style={{ fontSize: 22, fontWeight: 800, fill: 'var(--text)' }}
                >
                  {stats.distribution.totalCards}
                </text>
                <text
                  x="85"
                  y="101"
                  textAnchor="middle"
                  style={{ fontSize: 12, fill: 'var(--muted)' }}
                >
                  إجمالي {unit.definitePlural}
                </text>
              </svg>
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--muted)' }}>
                  <th style={{ textAlign: 'right', paddingBottom: 6 }}>الحالة</th>
                  <th style={{ textAlign: 'left', paddingBottom: 6 }}>البطاقات</th>
                  <th style={{ textAlign: 'left', paddingBottom: 6 }}>النسبة</th>
                </tr>
              </thead>
              <tbody>
                {ALL_CARD_BUCKETS.map((bucket) => {
                  const row = stats.distribution.buckets[bucket];
                  return (
                    <tr key={bucket} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                      <td style={{ padding: '5px 0', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: 3,
                            background: BUCKET_COLORS[bucket],
                            display: 'inline-block',
                          }}
                        />
                        {CARD_BUCKET_LABELS_AR[bucket]}
                      </td>
                      <td style={{ textAlign: 'left', fontWeight: 700 }}>{row.count}</td>
                      <td style={{ textAlign: 'left', color: 'var(--muted)' }}>
                        {row.percentage.toFixed(2)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* 3. Review Activity Calendar (52-Week Contribution Heatmap) */}
      <section className="surface-card" style={{ padding: 22, marginBottom: 24 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 14,
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Calendar size={18} color="var(--primary)" />
                سجل المواظبة والنشاط السنوي
              </span>
            </h2>
            <p style={{ margin: '2px 0 0 0', fontSize: 13, color: 'var(--muted)' }}>
              كثافة المراجعات اليومية خلال الـ ٣٦٥ يوماً الماضية
            </p>
          </div>

          <div style={{ fontSize: 13, color: 'var(--primary)', fontWeight: 700, minHeight: 20 }}>
            {hoveredDay
              ? `${hoveredDay.dateKey}: ${hoveredDay.count} مراجعة مكتملة`
              : 'مرّر المؤشر على أي يوم لعرض عدد المراجعات'}
          </div>
        </div>

        <div style={{ overflowX: 'auto', paddingBottom: 6 }}>
          <div
            dir="ltr"
            style={{
              display: 'inline-flex',
              gap: 3,
              padding: 12,
              background: 'var(--bg)',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            {calendarWeeks.map((week, wIdx) => (
              <div key={wIdx} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                {week.map((day) => (
                  <div
                    key={day.dateKey}
                    onMouseEnter={() =>
                      setHoveredDay({ dateKey: day.dateKey, count: day.reviewCount })
                    }
                    onMouseLeave={() => setHoveredDay(null)}
                    title={`${day.dateKey}: ${day.reviewCount} مراجعة`}
                    style={{
                      width: 13,
                      height: 13,
                      borderRadius: 3,
                      background: HEATMAP_COLORS[day.intensityLevel],
                      border: '1px solid var(--heatmap-cell-border)',
                      cursor: 'pointer',
                    }}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 6,
            marginTop: 10,
            fontSize: 12,
            color: 'var(--muted)',
          }}
        >
          <span>أقل</span>
          {HEATMAP_COLORS.map((col, idx) => (
            <span
              key={idx}
              style={{
                width: 12,
                height: 12,
                borderRadius: 3,
                background: col,
                display: 'inline-block',
                border: '1px solid var(--heatmap-cell-border)',
              }}
            />
          ))}
          <span>أكثر</span>
        </div>
      </section>

      {/* 4. Suspended Cards Reactivation Panel (shown whenever suspended cards exist) */}
      {suspendedCards.length > 0 && (
        <section className="surface-card" style={{ padding: 22 }}>
          <h2 style={{ margin: '0 0 6px 0', fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>
            البطاقات المعلّقة ({suspendedCards.length})
          </h2>
          <p style={{ margin: '0 0 14px 0', fontSize: 13.5, color: 'var(--muted)' }}>
            هذه البطاقات مستبعدة حالياً من جدول المراجعة التلقائي. يمكنك إعادة تفعيل أيٍّ منها في أي
            وقت.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {suspendedCards.map((c) => (
              <div
                key={c.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 14px',
                  borderRadius: 8,
                  background: 'var(--bg)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14.5 }}>{c.ordinalLabel}</div>
                  {c.contentRef.meta?.labelAr && (
                    <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                      {c.contentRef.meta.labelAr}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 32, fontSize: 13 }}
                  onClick={() => handleUnsuspend(c.id)}
                >
                  <RotateCcw size={14} />
                  إعادة تفعيل البطاقة
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
