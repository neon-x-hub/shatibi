'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import * as Popover from '@radix-ui/react-popover';
import {
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Droplets,
  Eye,
  FastForward,
  Loader2,
  Mic,
  MicOff,
  Moon,
  Pause,
  PauseCircle,
  Play,
  Repeat,
  RotateCcw,
  Sparkles,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CustomStudyMode } from '@/application/services';
import { Reciter } from '@/domain/content/providers';
import { Card, Deck, MushafRecord } from '@/domain/deck/entities';
import { AyahPortion, RIWAYAH_LABELS_AR } from '@/domain/quran/types';
import {
  mapMushafRiwayahToTajweedModel,
  TajweedModelRiwayah,
  TajweedRiwayahMapping,
} from '@/domain/recitation/tajweed-model';
import { DueQueueSummary, RatingPreview } from '@/domain/scheduling/engine';
import {
  computeAyahRevealDelayMs,
  DEFAULT_REVEAL_TIMING,
  RevealTimingConfig,
} from '@/domain/scheduling/reveal-timing';
import { ReviewRating } from '@/domain/scheduling/types';
import { BrandLoadingState } from '@/presentation/design-system/LoadingShimmer';
import {
  HizbNavOption,
  MaskedAyahRule,
  MushafSpreadViewer,
  SurahNavOption,
} from '@/presentation/mushaf-player/MushafSpreadViewer';
import { useVoiceAyahReveal } from '@/presentation/mushaf-player/useVoiceAyahReveal';

interface AyahStep {
  stepIndex: number;
  ayahKey: `${number}:${number}`;
  surah: number;
  ayah: number;
  portion: AyahPortion;
  canonicalPage: number;
  lineLengthUnits: number;
  audioUrl?: string | null;
  audioUrlsByReciter?: Record<string, string>;
  expectedSkeletons?: { hafs: string; warsh: string };
}

interface SessionPayload {
  deck: Deck;
  mushaf: MushafRecord;
  queue: DueQueueSummary;
  nextCard: Card | null;
  ratingPreviews: Record<ReviewRating, RatingPreview> | null;
  activeMode: CustomStudyMode;
  resolvedCardRange: {
    startPage: number;
    endPage: number;
    ayahSteps: AyahStep[];
  } | null;
  revealDefaults: RevealTimingConfig & { mode: 'manual' | 'auto' };
  tajweedRiwayahMapping?: TajweedRiwayahMapping;
  reciters?: Reciter[];
  preferredReciterId?: string;
  autoPlayRecitationAfterReveal?: boolean;
  autoRecitationSpeed?: number;
  autoRecitationVolume?: number;
  autoRecitationRepeat?: 1 | 2 | 3;
  reciterNameAr?: string;
}

const RECITATION_SPEEDS = [0.75, 1.0, 1.25, 1.5] as const;
const RECITATION_REPEATS: Array<1 | 2 | 3> = [1, 2, 3];

const CUSTOM_MODE_LABELS_AR: Record<CustomStudyMode, string> = {
  planned: 'الجدول اليومي',
  extra_new: 'دراسة مخصّصة: زيادة الجدُد',
  review_ahead: 'دراسة مخصّصة: مراجعة استباقية',
  lapsed: 'دراسة مخصّصة: البطاقات المتعثّرة',
  hizb_cram: 'دراسة مخصّصة: تسميع نطاق أحزاب',
};

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function DeckPlaygroundInner() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const deckId = params.id;
  const queryString = searchParams.toString();

  const [session, setSession] = useState<SessionPayload | null>(null);
  const [surahs, setSurahs] = useState<SurahNavOption[]>([]);
  const [hizbs, setHizbs] = useState<HizbNavOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [revealedCount, setRevealedCount] = useState(0);
  const [revelationMode, setRevelationMode] = useState<'manual' | 'auto' | 'voice'>('manual');
  const [autoRunning, setAutoRunning] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState(1.0);
  const [tajweedRiwayah, setTajweedRiwayah] = useState<TajweedModelRiwayah>('warsh');
  const [tajweedRiwayahManuallySet, setTajweedRiwayahManuallySet] = useState(false);
  const [gooeyMasks, setGooeyMasks] = useState(true);
  const [autoRecite, setAutoRecite] = useState(false);
  const [selectedReciterId, setSelectedReciterId] = useState<string>('yassin-al-jazaery-warsh');
  const [reciteSpeed, setReciteSpeed] = useState<number>(1.0);
  const [reciteVolume, setReciteVolume] = useState<number>(1.0);
  const [reciteMuted, setReciteMuted] = useState<boolean>(false);
  const [reciteRepeat, setReciteRepeat] = useState<1 | 2 | 3>(1);
  const [isRecitationPlaying, setIsRecitationPlaying] = useState(false);
  const [recitingAyahKey, setRecitingAyahKey] = useState<string | null>(null);
  const [submittingAction, setSubmittingAction] = useState(false);

  const cardStartMsRef = useRef<number>(Date.now());
  const idempotencyKeyRef = useRef<string>(makeUuid());
  const revealedCountRef = useRef<number>(0);
  const revelationModeRef = useRef<'manual' | 'auto' | 'voice'>('manual');
  const tajweedRiwayahManuallySetRef = useRef<boolean>(false);
  const autoReciteRef = useRef<boolean>(false);
  const selectedReciterIdRef = useRef<string>('yassin-al-jazaery-warsh');
  const reciteSpeedRef = useRef<number>(1.0);
  const reciteVolumeRef = useRef<number>(1.0);
  const reciteMutedRef = useRef<boolean>(false);
  const reciteRepeatRef = useRef<1 | 2 | 3>(1);
  const completedRepeatsRef = useRef<number>(0);
  const settingsHydratedRef = useRef<boolean>(false);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const playRequestIdRef = useRef<number>(0);

  const patchUserSettings = useCallback((patch: Record<string, unknown>) => {
    fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }).catch(() => {});
  }, []);

  const resolveStepAudioUrl = useCallback(
    (step: AyahStep | undefined, overrideReciterId?: string): string | null => {
      if (!step) return null;
      const rId = overrideReciterId ?? selectedReciterIdRef.current;
      if (rId && step.audioUrlsByReciter?.[rId]) {
        return step.audioUrlsByReciter[rId];
      }
      return step.audioUrl ?? null;
    },
    []
  );

  const stopRecitation = useCallback(() => {
    playRequestIdRef.current += 1;
    completedRepeatsRef.current = 0;
    const el = audioPlayerRef.current;
    if (el) {
      el.pause();
      try {
        el.currentTime = 0;
      } catch {
        // Ignore if media metadata hasn't initialized yet
      }
    }
    setIsRecitationPlaying(false);
    setRecitingAyahKey(null);
  }, []);

  const playStepAudio = useCallback(
    (step: AyahStep | undefined, overrideReciterId?: string) => {
      const targetUrl = resolveStepAudioUrl(step, overrideReciterId);
      if (!step || !targetUrl) {
        setIsRecitationPlaying(false);
        setRecitingAyahKey(null);
        return;
      }
      const el = audioPlayerRef.current;
      if (!el) {
        setIsRecitationPlaying(false);
        setRecitingAyahKey(null);
        return;
      }

      const reqId = ++playRequestIdRef.current;
      completedRepeatsRef.current = 0;
      el.pause();
      if (el.getAttribute('src') !== targetUrl) {
        el.setAttribute('src', targetUrl);
      }
      el.defaultPlaybackRate = reciteSpeedRef.current;
      el.playbackRate = reciteSpeedRef.current;
      el.volume = reciteVolumeRef.current;
      el.muted = reciteMutedRef.current;
      try {
        el.currentTime = 0;
      } catch {
        // Ignore if media metadata hasn't initialized yet
      }
      setRecitingAyahKey(step.ayahKey);
      setIsRecitationPlaying(true);

      el.play().catch(() => {
        if (playRequestIdRef.current === reqId) {
          setIsRecitationPlaying(false);
          setRecitingAyahKey(null);
        }
      });
    },
    [resolveStepAudioUrl]
  );

  useEffect(() => {
    return () => {
      audioPlayerRef.current?.pause();
    };
  }, []);

  const loadSession = useCallback(async () => {
    stopRecitation();
    setLoading(true);
    setErrorMsg(null);
    try {
      const url = `/api/decks/${deckId}/session${queryString ? `?${queryString}` : ''}`;
      const res = await fetch(url, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذّر تحميل جلسة التسميع.');

      const payload = data as SessionPayload;
      setSession(payload);

      if (!tajweedRiwayahManuallySetRef.current) {
        const mapped =
          payload.tajweedRiwayahMapping ??
          mapMushafRiwayahToTajweedModel(payload.mushaf.riwayah);
        setTajweedRiwayah(mapped.modelRiwayah);
      }

      let effectiveMode = revelationModeRef.current;
      if (!settingsHydratedRef.current) {
        if (payload.revealDefaults) {
          effectiveMode = payload.revealDefaults.mode;
          revelationModeRef.current = effectiveMode;
          setRevelationMode(effectiveMode);
          setSpeedMultiplier(payload.revealDefaults.speedMultiplier || 1.0);
        }
        const initialAutoRecite = Boolean(payload.autoPlayRecitationAfterReveal);
        setAutoRecite(initialAutoRecite);
        autoReciteRef.current = initialAutoRecite;

        if (payload.preferredReciterId) {
          setSelectedReciterId(payload.preferredReciterId);
          selectedReciterIdRef.current = payload.preferredReciterId;
        }
        if (typeof payload.autoRecitationSpeed === 'number') {
          setReciteSpeed(payload.autoRecitationSpeed);
          reciteSpeedRef.current = payload.autoRecitationSpeed;
        }
        if (typeof payload.autoRecitationVolume === 'number') {
          setReciteVolume(payload.autoRecitationVolume);
          reciteVolumeRef.current = payload.autoRecitationVolume;
        }
        if (
          payload.autoRecitationRepeat === 1 ||
          payload.autoRecitationRepeat === 2 ||
          payload.autoRecitationRepeat === 3
        ) {
          setReciteRepeat(payload.autoRecitationRepeat);
          reciteRepeatRef.current = payload.autoRecitationRepeat;
        }

        settingsHydratedRef.current = true;
      }

      fetch(`/api/mushafs/${payload.mushaf.id}`)
        .then((r) => r.json())
        .then((mData) => {
          setSurahs(mData.surahs ?? []);
          setHizbs(mData.hizbs ?? []);
        })
        .catch(() => {});

      if (payload.nextCard && payload.resolvedCardRange) {
        const storageKey = `shatibi:exam:${deckId}:${payload.nextCard.id}`;
        const savedReveal = Number(sessionStorage.getItem(storageKey) || '0');
        const clampedReveal = Math.max(
          0,
          Math.min(payload.resolvedCardRange.ayahSteps.length, savedReveal)
        );
        revealedCountRef.current = clampedReveal;
        setRevealedCount(clampedReveal);

        const targetStep =
          payload.resolvedCardRange.ayahSteps[
            Math.min(clampedReveal, payload.resolvedCardRange.ayahSteps.length - 1)
          ];
        setCurrentPage(targetStep?.canonicalPage ?? payload.resolvedCardRange.startPage);
        setAutoRunning(
          effectiveMode === 'auto' &&
            clampedReveal < payload.resolvedCardRange.ayahSteps.length
        );
        cardStartMsRef.current = Date.now();
        idempotencyKeyRef.current = makeUuid();
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [deckId, queryString, stopRecitation]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const ayahSteps = session?.resolvedCardRange?.ayahSteps ?? [];
  const activeCard = session?.nextCard ?? null;
  const isAllRevealed = activeCard !== null && revealedCount >= ayahSteps.length;
  const nextConcealedStep =
    !isAllRevealed && revealedCount < ayahSteps.length ? ayahSteps[revealedCount] : null;
  const mushafRiwayahMapping = session
    ? session.tajweedRiwayahMapping ?? mapMushafRiwayahToTajweedModel(session.mushaf.riwayah)
    : null;

  useEffect(() => {
    if (!activeCard) return;
    const storageKey = `shatibi:exam:${deckId}:${activeCard.id}`;
    sessionStorage.setItem(storageKey, String(revealedCount));
  }, [activeCard, deckId, revealedCount]);

  const syncSpreadToStep = useCallback(
    (stepIdx: number) => {
      const step = ayahSteps[stepIdx];
      if (!step) return;
      const curAnchor = currentPage % 2 === 1 ? currentPage : currentPage - 1;
      const stepAnchor =
        step.canonicalPage % 2 === 1 ? step.canonicalPage : step.canonicalPage - 1;
      if (curAnchor !== stepAnchor) {
        setCurrentPage(step.canonicalPage);
      }
    },
    [ayahSteps, currentPage]
  );

  const revealNextAyah = useCallback(() => {
    const prev = revealedCountRef.current;
    if (prev >= ayahSteps.length) return;

    const revealedStep = ayahSteps[prev];
    const next = Math.min(ayahSteps.length, prev + 1);
    revealedCountRef.current = next;
    setRevealedCount(next);

    if (next < ayahSteps.length) {
      syncSpreadToStep(next);
    } else if (ayahSteps.length > 0) {
      syncSpreadToStep(ayahSteps.length - 1);
    }

    if (autoReciteRef.current && resolveStepAudioUrl(revealedStep)) {
      playStepAudio(revealedStep);
    } else {
      stopRecitation();
    }
  }, [ayahSteps, playStepAudio, resolveStepAudioUrl, stopRecitation, syncSpreadToStep]);

  const voiceTargetStep = useMemo(() => {
    if (!nextConcealedStep?.expectedSkeletons) return null;
    return {
      ayahKey: nextConcealedStep.ayahKey,
      expectedSkeletons: nextConcealedStep.expectedSkeletons,
    };
  }, [nextConcealedStep]);

  const handleVoiceAyahMatched = useCallback(
    (matchedAyahKey: string) => {
      const idx = revealedCountRef.current;
      const expectedStep = ayahSteps[idx];
      if (!expectedStep || expectedStep.ayahKey !== matchedAyahKey) return;
      revealNextAyah();
    },
    [ayahSteps, revealNextAyah]
  );

  const voiceAi = useVoiceAyahReveal({
    enabled: revelationMode === 'voice' && activeCard !== null && !isAllRevealed,
    riwayah: tajweedRiwayah,
    targetStep: voiceTargetStep,
    pauseForSpeaker: isRecitationPlaying,
    onAyahMatched: handleVoiceAyahMatched,
  });

  const revealAllAyahs = useCallback(() => {
    stopRecitation();
    setAutoRunning(false);
    revealedCountRef.current = ayahSteps.length;
    setRevealedCount(ayahSteps.length);
  }, [ayahSteps.length, stopRecitation]);

  const handleToggleAutoRecite = useCallback(() => {
    const nextVal = !autoReciteRef.current;
    autoReciteRef.current = nextVal;
    setAutoRecite(nextVal);
    if (!nextVal) {
      stopRecitation();
    }
    patchUserSettings({ autoPlayRecitationAfterReveal: nextVal });
  }, [patchUserSettings, stopRecitation]);

  const handleReciterChange = useCallback(
    (nextReciterId: string) => {
      selectedReciterIdRef.current = nextReciterId;
      setSelectedReciterId(nextReciterId);
      patchUserSettings({ preferredReciterId: nextReciterId });

      // If an Ayah is actively reciting, switch immediately to the new reciter
      if (isRecitationPlaying && revealedCountRef.current > 0) {
        const currentRevealedStep = ayahSteps[revealedCountRef.current - 1];
        if (currentRevealedStep) {
          playStepAudio(currentRevealedStep, nextReciterId);
        }
      }
    },
    [ayahSteps, isRecitationPlaying, patchUserSettings, playStepAudio]
  );

  const handleReciteSpeedChange = useCallback(
    (nextRate: number) => {
      reciteSpeedRef.current = nextRate;
      setReciteSpeed(nextRate);
      if (audioPlayerRef.current) {
        audioPlayerRef.current.defaultPlaybackRate = nextRate;
        audioPlayerRef.current.playbackRate = nextRate;
      }
      patchUserSettings({ autoRecitationSpeed: nextRate });
    },
    [patchUserSettings]
  );

  const handleCycleReciteRepeat = useCallback(() => {
    const idx = RECITATION_REPEATS.indexOf(reciteRepeatRef.current);
    const nextRepeat = RECITATION_REPEATS[(idx + 1) % RECITATION_REPEATS.length];
    reciteRepeatRef.current = nextRepeat;
    setReciteRepeat(nextRepeat);
    patchUserSettings({ autoRecitationRepeat: nextRepeat });
  }, [patchUserSettings]);

  const handleReplayLastRevealed = useCallback(() => {
    if (isRecitationPlaying) {
      stopRecitation();
      return;
    }
    if (revealedCountRef.current > 0) {
      const step = ayahSteps[revealedCountRef.current - 1];
      if (step) playStepAudio(step);
    }
  }, [ayahSteps, isRecitationPlaying, playStepAudio, stopRecitation]);

  useEffect(() => {
    if (revelationMode !== 'auto' || !autoRunning || isAllRevealed || !activeCard) {
      return;
    }
    // Wait for the newly revealed Ayah's audio recitation to complete before counting down the next step
    if (autoRecite && isRecitationPlaying) {
      return;
    }
    const currentStep = ayahSteps[revealedCount];
    if (!currentStep) return;

    const baseCfg = session?.revealDefaults ?? DEFAULT_REVEAL_TIMING;
    const delayMs = computeAyahRevealDelayMs(currentStep.lineLengthUnits, {
      ...baseCfg,
      speedMultiplier,
    });

    const timer = setTimeout(() => {
      revealNextAyah();
    }, delayMs);

    return () => clearTimeout(timer);
  }, [
    activeCard,
    autoRecite,
    autoRunning,
    ayahSteps,
    isAllRevealed,
    isRecitationPlaying,
    revealNextAyah,
    revealedCount,
    revelationMode,
    session?.revealDefaults,
    speedMultiplier,
  ]);

  const handleSubmitRating = useCallback(
    async (rating: ReviewRating) => {
      if (!activeCard || submittingAction) return;
      stopRecitation();
      setSubmittingAction(true);
      try {
        const durationMs = Math.max(0, Date.now() - cardStartMsRef.current);
        const res = await fetch('/api/reviews', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
            idempotencyKey: idempotencyKeyRef.current,
            deckId,
            cardId: activeCard.id,
            rating,
            revelationMode: revelationMode === 'voice' ? 'auto' : revelationMode,
            durationMs,
          }),
        });
        if (res.ok) {
          sessionStorage.removeItem(`shatibi:exam:${deckId}:${activeCard.id}`);
          await loadSession();
        }
      } finally {
        setSubmittingAction(false);
      }
    },
    [activeCard, deckId, loadSession, revelationMode, stopRecitation, submittingAction]
  );

  const handleCardAction = async (action: 'suspend' | 'bury') => {
    if (!activeCard || submittingAction) return;
    stopRecitation();
    setSubmittingAction(true);
    try {
      const res = await fetch(`/api/cards/${activeCard.id}/${action}`, { method: 'POST' });
      if (res.ok) {
        sessionStorage.removeItem(`shatibi:exam:${deckId}:${activeCard.id}`);
        await loadSession();
      }
    } finally {
      setSubmittingAction(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA', 'AUDIO'].includes(target.tagName)) return;
      if (target?.closest('[data-radix-popper-content-wrapper]')) return;
      if (!activeCard || submittingAction) return;

      if (!isAllRevealed && (e.code === 'Space' || e.key === 'Enter')) {
        e.preventDefault();
        revealNextAyah();
      } else if (isAllRevealed) {
        if (e.key === '1') handleSubmitRating('again');
        else if (e.key === '2') handleSubmitRating('hard');
        else if (e.key === '3') handleSubmitRating('good');
        else if (e.key === '4') handleSubmitRating('easy');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeCard, handleSubmitRating, isAllRevealed, revealNextAyah, submittingAction]);

  const examinationMaskMap = useMemo(() => {
    const m = new Map<string, MaskedAyahRule>();
    ayahSteps.forEach((step, idx) => {
      const status: MaskedAyahRule['status'] =
        idx < revealedCount
          ? 'revealed'
          : idx === revealedCount
          ? 'concealed_next'
          : 'concealed';
      m.set(step.ayahKey, {
        portion: step.portion,
        status,
      });
    });
    return m;
  }, [ayahSteps, revealedCount]);

  if (loading && !session) {
    return (
      <main className="page-container">
        <BrandLoadingState text="جاري تجهيز ساحة التسميع والمصحف الشريف..." />
      </main>
    );
  }

  if (errorMsg || !session) {
    return (
      <main className="page-container">
        <div className="surface-card" style={{ padding: 24, color: 'var(--danger)' }}>
          {errorMsg || 'تعذّر فتح الجلسة.'}
        </div>
      </main>
    );
  }

  // Queue Complete Screen
  if (!activeCard) {
    const isCustom = session.activeMode && session.activeMode !== 'planned';
    return (
      <main className="page-container" style={{ maxWidth: 680, paddingTop: 56 }}>
        <section
          className="surface-card"
          style={{
            padding: '44px 32px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 14,
          }}
        >
          <CheckCircle2 size={52} color="var(--primary)" />
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800, color: 'var(--primary)' }}>
            {isCustom
              ? 'أتممت جلسة الدراسة المخصّصة بنجاح!'
              : 'أحسنت! أتممت جميع البطاقات المخطّطة لليوم'}
          </h1>
          <p style={{ margin: 0, color: 'var(--muted)', fontSize: 15.5, lineHeight: 1.75 }}>
            يمكنك في أي وقت العودة إلى صفحة الورد لبدء <strong>جلسة دراسة مخصّصة جديدة</strong>{' '}
            (زيادة البطاقات الجديدة، مراجعة استباقية، أو تسميع نطاق أحزاب)، أو استعراض إحصائيات
            التقدّم.
          </p>

          <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
            <Link href={`/decks/${deckId}`} className="btn btn-accent">
              <Sparkles size={16} />
              إعداد دراسة مخصّصة / إدارة الورد
            </Link>
            <Link href={`/decks/${deckId}/stats`} className="btn btn-primary">
              <BarChart3 size={16} />
              عرض إحصائيات الورد
            </Link>
            <Link href={`/mushafs/${session.mushaf.id}`} className="btn btn-secondary">
              تصفح المصحف الحر
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const previews = session.ratingPreviews;

  const toolbarStart = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <Link
        href={`/decks/${deckId}`}
        style={{ fontSize: 13, color: 'var(--muted)', fontWeight: 700 }}
        title="العودة لصفحة الورد والدراسة المخصّصة"
      >
        ← {session.deck.title}
      </Link>
      <span
        className="badge"
        style={{ background: 'var(--primary)', color: '#FBF9F4', fontSize: 12 }}
      >
        {activeCard.ordinalLabel}
      </span>
      {session.activeMode && session.activeMode !== 'planned' && (
        <span className="badge" style={{ background: 'var(--accent-soft)', fontSize: 11.5 }}>
          {CUSTOM_MODE_LABELS_AR[session.activeMode]}
        </span>
      )}
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5 }}>
        <span className="badge" style={{ color: 'var(--state-new)' }}>
          جديد: {session.queue.counts.newAvailable}
        </span>
        <span className="badge" style={{ color: 'var(--state-learning)' }}>
          تعلّم: {session.queue.counts.learning}
        </span>
        <span className="badge" style={{ color: 'var(--primary)' }}>
          مراجعة: {session.queue.counts.review}
        </span>
      </div>

      {/* Live toggle to test Gooey vs Crisp Green Masks */}
      <button
        type="button"
        className="btn btn-ghost"
        style={{
          height: 28,
          padding: '0 8px',
          fontSize: 12,
          color: gooeyMasks ? 'var(--primary)' : 'var(--muted)',
          background: gooeyMasks ? 'var(--elevated)' : 'transparent',
        }}
        onClick={() => setGooeyMasks((g) => !g)}
        title="تبديل تأثير القناع السائل (Gooey Effect) للمقارنة"
      >
        <Droplets size={13} />
        {gooeyMasks ? 'قناع سائل' : 'قناع عادي'}
      </button>

      {/* Quick split-pill toggle + minimal audio popover for Automatic Recitation */}
      <Popover.Root>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            height: 28,
            borderRadius: 'var(--radius-sm)',
            background: autoRecite ? 'var(--elevated)' : 'transparent',
            border: autoRecite ? '1px solid var(--border)' : '1px solid var(--border-subtle)',
            overflow: 'hidden',
          }}
        >
          <button
            type="button"
            className="btn btn-ghost"
            style={{
              height: '100%',
              borderRadius: 0,
              padding: '0 8px',
              fontSize: 12,
              gap: 5,
              color: autoRecite ? 'var(--primary)' : 'var(--muted)',
              background: 'transparent',
            }}
            onClick={handleToggleAutoRecite}
            title={
              autoRecite
                ? 'إيقاف التلاوة التلقائية بعد الكشف'
                : 'تشغيل التلاوة التلقائية فور كشف الآية'
            }
          >
            {autoRecite && !reciteMuted ? <Volume2 size={13} /> : <VolumeX size={13} />}
            <span>تلاوة تلقائية</span>
            {reciteSpeed !== 1 && (
              <span style={{ fontSize: 10.5, opacity: 0.8, fontWeight: 700 }}>
                {reciteSpeed}×
              </span>
            )}
            {isRecitationPlaying && (
              <span
                className="tilawah-eq"
                data-playing="true"
                aria-hidden="true"
                style={{ height: 13, padding: '0 2px', gap: 2 }}
              >
                <span className="tilawah-eq-bar" style={{ width: 2.5, background: 'var(--accent)' }} />
                <span className="tilawah-eq-bar" style={{ width: 2.5, background: 'var(--primary)' }} />
                <span className="tilawah-eq-bar" style={{ width: 2.5, background: 'var(--accent)' }} />
              </span>
            )}
          </button>

          <Popover.Trigger asChild>
            <button
              type="button"
              className="btn btn-ghost"
              aria-label="إعدادات التلاوة التلقائية"
              title="القارئ وسرعة التلاوة والصوت"
              style={{
                height: '100%',
                width: 24,
                padding: 0,
                borderRadius: 0,
                borderRight: '1px solid var(--border-subtle)',
                color: autoRecite ? 'var(--primary)' : 'var(--muted)',
                background: 'transparent',
              }}
            >
              <ChevronDown size={13} />
            </button>
          </Popover.Trigger>
        </div>

        <Popover.Portal>
          <Popover.Content
            dir="rtl"
            side="bottom"
            align="start"
            sideOffset={6}
            className="radix-popover-content"
          >
            {/* Header Row: Toggle + Replay/Pause Last Revealed */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingBottom: 9,
                marginBottom: 10,
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--primary)' }}>
                التلاوة التلقائية
              </span>

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                {revealedCount > 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ height: 25, width: 25, padding: 0 }}
                    onClick={handleReplayLastRevealed}
                    title={isRecitationPlaying ? 'إيقاف التلاوة الحالية' : 'إعادة تلاوة آخر آية مكشوفة'}
                  >
                    {isRecitationPlaying ? <Pause size={12} /> : <RotateCcw size={12} />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleToggleAutoRecite}
                  style={{
                    height: 25,
                    padding: '0 9px',
                    borderRadius: 999,
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: '1px solid var(--border)',
                    background: autoRecite ? 'var(--primary)' : 'var(--bg)',
                    color: autoRecite ? '#FBF9F4' : 'var(--muted)',
                  }}
                >
                  {autoRecite ? 'مفعّلة' : 'متوقفة'}
                </button>
              </div>
            </div>

            {/* Reciter Selector */}
            <div style={{ marginBottom: 10 }}>
              <label
                htmlFor="playground-reciter-select"
                style={{
                  display: 'block',
                  fontSize: 11.5,
                  color: 'var(--muted)',
                  marginBottom: 4,
                  fontWeight: 600,
                }}
              >
                القارئ:
              </label>
              <select
                id="playground-reciter-select"
                className="select-field"
                style={{ height: 32, padding: '2px 8px', fontSize: 12.5 }}
                value={selectedReciterId}
                onChange={(e) => handleReciterChange(e.target.value)}
              >
                {(session.reciters ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nameAr} — {RIWAYAH_LABELS_AR[r.riwayah]}
                  </option>
                ))}
              </select>
            </div>

            {/* Recitation Playback Speed */}
            <div style={{ marginBottom: 11 }}>
              <div
                style={{
                  fontSize: 11.5,
                  color: 'var(--muted)',
                  marginBottom: 5,
                  fontWeight: 600,
                }}
              >
                سرعة التلاوة:
              </div>
              <div
                dir="ltr"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, 1fr)',
                  gap: 4,
                  background: 'var(--bg)',
                  padding: 3,
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {RECITATION_SPEEDS.map((rate) => {
                  const active = reciteSpeed === rate;
                  return (
                    <button
                      key={rate}
                      type="button"
                      className="btn"
                      style={{
                        height: 26,
                        padding: 0,
                        fontSize: 12,
                        fontWeight: active ? 800 : 600,
                        background: active ? 'var(--primary)' : 'transparent',
                        color: active ? '#FBF9F4' : 'var(--text)',
                      }}
                      onClick={() => handleReciteSpeedChange(rate)}
                    >
                      {rate}×
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Footer Row: Repeat & Volume (matching TilawahAudioPlayer minimally) */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                paddingTop: 8,
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              <button
                type="button"
                onClick={handleCycleReciteRepeat}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  height: 26,
                  padding: '0 8px',
                  borderRadius: 999,
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: '1px solid var(--border)',
                  background: reciteRepeat > 1 ? 'var(--accent-soft)' : 'var(--bg)',
                  color: reciteRepeat > 1 ? 'var(--primary)' : 'var(--muted)',
                }}
                title="عدد مرات تكرار الآية عند الكشف"
              >
                <Repeat size={11} />
                تكرار: {reciteRepeat}×
              </button>

              <div dir="ltr" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ height: 26, width: 26, padding: 0 }}
                  onClick={() => {
                    const nextMuted = !reciteMutedRef.current;
                    reciteMutedRef.current = nextMuted;
                    setReciteMuted(nextMuted);
                    if (audioPlayerRef.current) {
                      audioPlayerRef.current.muted = nextMuted;
                    }
                  }}
                  title={reciteMuted ? 'إلغاء كتم الصوت' : 'كتم الصوت'}
                >
                  {reciteMuted || reciteVolume === 0 ? (
                    <VolumeX size={14} />
                  ) : (
                    <Volume2 size={14} />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={reciteMuted ? 0 : reciteVolume}
                  aria-label="مستوى صوت التلاوة التلقائية"
                  className="tilawah-volume-slider"
                  style={{ width: 68 }}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    reciteVolumeRef.current = v;
                    setReciteVolume(v);
                    if (v > 0 && reciteMutedRef.current) {
                      reciteMutedRef.current = false;
                      setReciteMuted(false);
                    }
                    if (audioPlayerRef.current) {
                      audioPlayerRef.current.volume = v;
                      if (v > 0) audioPlayerRef.current.muted = false;
                    }
                  }}
                  onPointerUp={() =>
                    patchUserSettings({ autoRecitationVolume: reciteVolumeRef.current })
                  }
                  onKeyUp={() =>
                    patchUserSettings({ autoRecitationVolume: reciteVolumeRef.current })
                  }
                />
              </div>
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );

  const bottomDock = (
    <div className="playground-dock">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button
          type="button"
          className="btn btn-secondary"
          style={{ height: 34, padding: '0 11px', fontSize: 12.5 }}
          disabled={submittingAction}
          onClick={() => handleCardAction('bury')}
          title="إخفاء البطاقة حتى بداية اليوم الدراسي القادم"
        >
          <Moon size={14} />
          تأجيل للغد
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          style={{ height: 34, padding: '0 11px', fontSize: 12.5 }}
          disabled={submittingAction}
          onClick={() => handleCardAction('suspend')}
          title="استبعاد البطاقة من الجدولة التلقائية مؤقتاً"
        >
          <PauseCircle size={14} />
          تعليق البطاقة
        </button>
        <span style={{ fontSize: 13, color: 'var(--muted)' }}>
          الكشف: <strong>{revealedCount}</strong> / {ayahSteps.length} آية
        </span>
      </div>

      {!isAllRevealed ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {revelationMode === 'manual' ? (
            <>
              <button
                type="button"
                className="btn btn-primary"
                style={{ height: 44, padding: '0 24px', fontSize: 15 }}
                onClick={revealNextAyah}
              >
                <Eye size={17} />
                إظهار الآية التالية (Space)
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ height: 44 }}
                onClick={revealAllAyahs}
              >
                <FastForward size={16} />
                إظهار الكل
              </button>
            </>
          ) : revelationMode === 'auto' ? (
            <>
              <button
                type="button"
                className={`btn ${autoRunning ? 'btn-accent' : 'btn-primary'}`}
                style={{ height: 44, padding: '0 22px', fontSize: 15 }}
                onClick={() => setAutoRunning((r) => !r)}
              >
                {autoRunning ? (
                  <>
                    <Pause size={16} /> إيقاف الكشف التلقائي مؤقتاً
                  </>
                ) : (
                  <>
                    <Play size={16} /> تشغيل الكشف التلقائي
                  </>
                )}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ height: 44 }}
                onClick={revealNextAyah}
              >
                تخطي للآية التالية
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ height: 44 }}
                onClick={revealAllAyahs}
              >
                إظهار الكل
              </button>
            </>
          ) : (
            /* Experimental Voice AI Whole-Ayah Reveal Controls (Hisnlabs/tajweed-v2) */
            <>
              {!voiceAi.micActive ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ height: 44, padding: '0 18px', fontSize: 14.5, gap: 8 }}
                  disabled={
                    voiceAi.modelState === 'downloading' ||
                    voiceAi.modelState === 'initializing'
                  }
                  onClick={() => voiceAi.startListening()}
                >
                  {voiceAi.modelState === 'downloading' ||
                  voiceAi.modelState === 'initializing' ? (
                    <>
                      <Loader2 size={16} className="spin-icon" />
                      <span>
                        {voiceAi.modelState === 'downloading'
                          ? `تحميل النموذج (${voiceAi.downloadPercent}%)`
                          : 'تهيئة الذكاء الاصطناعي...'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Mic size={17} />
                      <span>
                        {voiceAi.isModelCached === false
                          ? 'تشغيل التسميع الصوتي (تحميل ٢٣ م.ب)'
                          : 'بدء التسميع بالصوت'}
                      </span>
                      <span className="voice-exp-tag">تجريبي</span>
                    </>
                  )}
                </button>
              ) : (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 10,
                    height: 44,
                    padding: '0 12px',
                    borderRadius: 'var(--radius-sm)',
                    border:
                      voiceAi.listeningState === 'matched'
                        ? '1.5px solid var(--primary)'
                        : voiceAi.listeningState === 'mismatch'
                        ? '1.5px solid var(--warning)'
                        : '1px solid var(--border)',
                    background:
                      voiceAi.listeningState === 'matched'
                        ? 'var(--elevated)'
                        : voiceAi.listeningState === 'mismatch'
                        ? 'var(--warning-soft)'
                        : 'var(--bg)',
                  }}
                >
                  <button
                    type="button"
                    className={`btn ${
                      voiceAi.listeningState === 'speech' ||
                      voiceAi.listeningState === 'analyzing'
                        ? 'btn-primary voice-mic-live'
                        : 'btn-secondary'
                    }`}
                    style={{
                      height: 30,
                      width: 30,
                      padding: 0,
                      borderRadius: '50%',
                      transform:
                        voiceAi.micLevel > 0.08
                          ? `scale(${1 + Math.min(0.16, voiceAi.micLevel * 0.16)})`
                          : 'scale(1)',
                      transition: 'transform 90ms ease',
                    }}
                    onClick={() => voiceAi.stopListening()}
                    title="إيقاف الميكروفون"
                  >
                    {voiceAi.listeningState === 'analyzing' ? (
                      <Loader2 size={14} className="spin-icon" />
                    ) : (
                      <MicOff size={14} />
                    )}
                  </button>

                  <div style={{ minWidth: 155 }}>
                    <div
                      style={{
                        fontSize: 12.5,
                        fontWeight: 700,
                        color:
                          voiceAi.listeningState === 'mismatch'
                            ? 'var(--warning)'
                            : 'var(--primary)',
                        lineHeight: 1.25,
                      }}
                    >
                      {voiceAi.modelState === 'downloading'
                        ? `جاري تحميل النموذج... ${voiceAi.downloadPercent}%`
                        : voiceAi.modelState === 'initializing'
                        ? 'جاري تجهيز النموذج...'
                        : voiceAi.listeningState === 'paused_speaker'
                        ? 'متوقف أثناء التلاوة التلقائية'
                        : voiceAi.listeningState === 'matched'
                        ? 'أحسنت! تم التحقق من الآية'
                        : voiceAi.listeningState === 'mismatch'
                        ? 'لم تتطابق التلاوة — أعد القراءة'
                        : voiceAi.listeningState === 'analyzing'
                        ? 'جاري مطابقة الآية...'
                        : voiceAi.listeningState === 'speech'
                        ? 'جاري الاستماع لتلاوتك...'
                        : 'اقرأ الآية التالية كاملة...'}
                    </div>
                    <div
                      style={{
                        marginTop: 4,
                        height: 4,
                        borderRadius: 999,
                        background: 'var(--elevated)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          height: '100%',
                          width: `${
                            voiceAi.modelState === 'downloading'
                              ? voiceAi.downloadPercent
                              : voiceAi.ayahProgressPct
                          }%`,
                          background:
                            voiceAi.listeningState === 'matched'
                              ? 'var(--primary)'
                              : 'var(--accent)',
                          transition: 'width 180ms ease',
                        }}
                      />
                    </div>
                  </div>
                </div>
              )}

              {voiceAi.errorMsg && (
                <span style={{ fontSize: 12, color: 'var(--danger)', maxWidth: 220 }}>
                  {voiceAi.errorMsg}
                </span>
              )}

              <button
                type="button"
                className="btn btn-secondary"
                style={{ height: 44 }}
                onClick={() => {
                  voiceAi.resetUtterance();
                  revealNextAyah();
                }}
              >
                <Eye size={15} />
                كشف (Space)
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ height: 44 }}
                onClick={revealAllAyahs}
              >
                إظهار الكل
              </button>
            </>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {(
            [
              { rating: 'again', label: 'إعادة', cls: 'grade-btn-again', keyHint: '1' },
              { rating: 'hard', label: 'صعب', cls: 'grade-btn-hard', keyHint: '2' },
              { rating: 'good', label: 'جيد', cls: 'grade-btn-good', keyHint: '3' },
              { rating: 'easy', label: 'سهل', cls: 'grade-btn-easy', keyHint: '4' },
            ] as const
          ).map((btn) => (
            <button
              key={btn.rating}
              type="button"
              disabled={submittingAction}
              className={`grade-btn ${btn.cls}`}
              onClick={() => handleSubmitRating(btn.rating)}
            >
              <span style={{ fontWeight: 800, fontSize: 14.5 }}>
                {btn.label}{' '}
                <span style={{ fontSize: 11, opacity: 0.65 }}>({btn.keyHint})</span>
              </span>
              <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                {previews?.[btn.rating]?.humanIntervalAr ?? ''}
              </span>
            </button>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div
          style={{
            display: 'inline-flex',
            background: 'var(--bg)',
            padding: 3,
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--border)',
          }}
        >
          <button
            type="button"
            className="btn"
            style={{
              height: 30,
              padding: '0 10px',
              fontSize: 12.5,
              background: revelationMode === 'manual' ? 'var(--primary)' : 'transparent',
              color: revelationMode === 'manual' ? '#FBF9F4' : 'var(--muted)',
            }}
            onClick={() => {
              revelationModeRef.current = 'manual';
              setRevelationMode('manual');
              setAutoRunning(false);
            }}
          >
            يدوي
          </button>
          <button
            type="button"
            className="btn"
            style={{
              height: 30,
              padding: '0 10px',
              fontSize: 12.5,
              background: revelationMode === 'auto' ? 'var(--primary)' : 'transparent',
              color: revelationMode === 'auto' ? '#FBF9F4' : 'var(--muted)',
            }}
            onClick={() => {
              revelationModeRef.current = 'auto';
              setRevelationMode('auto');
              if (!isAllRevealed) setAutoRunning(true);
            }}
          >
            <Timer size={13} />
            تلقائي
          </button>
          <button
            type="button"
            className="btn"
            style={{
              height: 30,
              padding: '0 9px',
              fontSize: 12.5,
              gap: 5,
              background: revelationMode === 'voice' ? 'var(--primary)' : 'transparent',
              color: revelationMode === 'voice' ? '#FBF9F4' : 'var(--muted)',
            }}
            onClick={() => {
              revelationModeRef.current = 'voice';
              setRevelationMode('voice');
              setAutoRunning(false);
            }}
            title="الكشف التلقائي للآية كاملة بعد التلاوة بالذكاء الاصطناعي (Hisnlabs/tajweed-v2)"
          >
            <Mic size={13} />
            <span>بالصوت</span>
            <span
              style={{
                fontSize: 9.5,
                fontWeight: 800,
                padding: '1px 5px',
                borderRadius: 999,
                background:
                  revelationMode === 'voice'
                    ? 'rgba(251, 249, 244, 0.2)'
                    : 'var(--accent-soft)',
                color: revelationMode === 'voice' ? '#F0CE7E' : 'var(--primary)',
              }}
            >
              تجريبي
            </span>
          </button>
        </div>

        {revelationMode === 'auto' && (
          <select
            aria-label="سرعة الكشف التلقائي"
            className="select-field"
            style={{ height: 36, width: 92, padding: '2px 8px', fontSize: 12.5 }}
            value={speedMultiplier}
            onChange={(e) => setSpeedMultiplier(Number(e.target.value) || 1.0)}
          >
            <option value={0.75}>0.75×</option>
            <option value={1}>1.0×</option>
            <option value={1.5}>1.5×</option>
            <option value={2}>2.0×</option>
          </select>
        )}

        {revelationMode === 'voice' && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              background: 'var(--bg)',
              padding: 3,
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border)',
              gap: 2,
            }}
            title={
              mushafRiwayahMapping
                ? `يُضبط تلقائياً حسب رواية المصحف (${
                    mushafRiwayahMapping.modelRiwayah === 'warsh' ? 'ورش' : 'حفص'
                  })${tajweedRiwayahManuallySet ? ' — معدّل يدوياً' : ''}`
                : 'تبديل رواية النموذج بين حفص وورش'
            }
          >
            {(['hafs', 'warsh'] as const).map((rw) => {
              const active = tajweedRiwayah === rw;
              const isMushafMatch = mushafRiwayahMapping?.modelRiwayah === rw;
              return (
                <button
                  key={rw}
                  type="button"
                  className="btn"
                  style={{
                    height: 30,
                    padding: '0 9px',
                    fontSize: 12,
                    fontWeight: active ? 800 : 600,
                    background: active ? 'var(--accent-soft)' : 'transparent',
                    color: active ? 'var(--primary)' : 'var(--muted)',
                    border: active
                      ? '1px solid rgba(196, 154, 69, 0.45)'
                      : '1px solid transparent',
                  }}
                  onClick={() => {
                    tajweedRiwayahManuallySetRef.current = true;
                    setTajweedRiwayahManuallySet(true);
                    setTajweedRiwayah(rw);
                    voiceAi.resetUtterance();
                  }}
                >
                  {rw === 'hafs' ? 'حفص' : 'ورش'}
                  {isMushafMatch && (
                    <span style={{ fontSize: 10, opacity: 0.75 }}>•</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  const nextPreloadAudioUrl =
    autoRecite && revealedCount < ayahSteps.length
      ? resolveStepAudioUrl(ayahSteps[revealedCount], selectedReciterId)
      : null;

  return (
    <>
      {/* Persistent HTML5 <audio> (no crossOrigin so EveryAyah plays without CORS issues) */}
      <audio
        ref={audioPlayerRef}
        preload="auto"
        style={{ display: 'none' }}
        onLoadedMetadata={(e) => {
          e.currentTarget.playbackRate = reciteSpeedRef.current;
          e.currentTarget.volume = reciteVolumeRef.current;
          e.currentTarget.muted = reciteMutedRef.current;
        }}
        onEnded={(e) => {
          const el = e.currentTarget;
          const nextCount = completedRepeatsRef.current + 1;
          if (nextCount < reciteRepeatRef.current) {
            completedRepeatsRef.current = nextCount;
            el.currentTime = 0;
            el.playbackRate = reciteSpeedRef.current;
            el.play().catch(() => {
              setIsRecitationPlaying(false);
              setRecitingAyahKey(null);
            });
            return;
          }
          completedRepeatsRef.current = 0;
          setIsRecitationPlaying(false);
          setRecitingAyahKey(null);
        }}
        onError={() => {
          completedRepeatsRef.current = 0;
          setIsRecitationPlaying(false);
          setRecitingAyahKey(null);
        }}
      />
      {nextPreloadAudioUrl && (
        <audio
          key={`preload-${nextPreloadAudioUrl}`}
          src={nextPreloadAudioUrl}
          preload="auto"
          muted
          style={{ display: 'none' }}
        />
      )}
      <MushafSpreadViewer
        mushaf={session.mushaf}
        mode="examination"
        currentPage={currentPage}
        onPageChange={setCurrentPage}
        surahOptions={surahs}
        hizbOptions={hizbs}
        examinationMaskMap={examinationMaskMap}
        activeRecitingAyahKey={recitingAyahKey}
        gooeyMasks={gooeyMasks}
        toolbarStartSlot={toolbarStart}
        bottomDockSlot={bottomDock}
      />
    </>
  );
}

export default function DeckPlaygroundPage() {
  return (
    <Suspense
      fallback={
        <main className="page-container">
          <BrandLoadingState text="جاري تحميل الجلسة..." />
        </main>
      }
    >
      <DeckPlaygroundInner />
    </Suspense>
  );
}
