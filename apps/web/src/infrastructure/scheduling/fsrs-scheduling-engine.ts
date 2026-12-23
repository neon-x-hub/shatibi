import {
  computeStudyDayBounds,
  formatArabicInterval,
  StudyDayPolicy,
} from '@/domain/common/time';
import { Card } from '@/domain/deck/entities';
import {
  DueQueueSummary,
  GradeCardInput,
  GradeCardOutput,
  RatingPreview,
  SchedulingEngine,
} from '@/domain/scheduling/engine';
import {
  CardSchedulingState,
  FsrsAlgorithmState,
  ReviewEvent,
  ReviewRating,
} from '@/domain/scheduling/types';

// Standard FSRS-5 default weights (w0..w18)
const W = [
  0.40255, 1.18385, 3.173, 15.69105,
  7.1949, 0.5345, 1.4604, 0.0046,
  1.54575, 0.1192, 1.01925,
  1.9395, 0.11, 0.29605, 2.2698,
  0.2315, 2.9898,
  0.51655, 0.6621,
] as const;

const DECAY = -0.5;
const FACTOR = 19 / 81; // (0.9^(1/-0.5) - 1)
const REQUEST_RETENTION = 0.9;
const MATURE_THRESHOLD_DAYS = 21;

const RATING_NUM: Record<ReviewRating, 1 | 2 | 3 | 4> = {
  again: 1,
  hard: 2,
  good: 3,
  easy: 4,
};

function clampDifficulty(d: number): number {
  return Math.max(1, Math.min(10, Math.round(d * 10000) / 10000));
}

function clampStability(s: number): number {
  return Math.max(0.1, Math.round(s * 10000) / 10000);
}

function initStability(g: 1 | 2 | 3 | 4): number {
  return clampStability(W[g - 1]);
}

function initDifficulty(g: 1 | 2 | 3 | 4): number {
  return clampDifficulty(W[4] - Math.exp(W[5] * (g - 1)) + 1);
}

function nextDifficulty(d: number, g: 1 | 2 | 3 | 4): number {
  const deltaD = -W[6] * (g - 3);
  const dPrime = d + deltaD * ((10 - d) / 9);
  const meanReverted = W[7] * initDifficulty(4) + (1 - W[7]) * dPrime;
  return clampDifficulty(meanReverted);
}

function retrievability(elapsedDays: number, stability: number): number {
  if (stability <= 0 || elapsedDays <= 0) return 1;
  return Math.pow(1 + (FACTOR * elapsedDays) / stability, DECAY);
}

function nextRecallStability(d: number, s: number, r: number, g: 2 | 3 | 4): number {
  const hardPenalty = g === 2 ? W[15] : 1;
  const easyBonus = g === 4 ? W[16] : 1;
  const inc =
    Math.exp(W[8]) *
    (11 - d) *
    Math.pow(s, -W[9]) *
    (Math.exp((1 - r) * W[10]) - 1) *
    hardPenalty *
    easyBonus;
  return clampStability(s * (1 + inc));
}

function nextForgetStability(d: number, s: number, r: number): number {
  const sMin = s / Math.exp(W[17] * W[18]);
  const sForget =
    W[11] *
    Math.pow(d, -W[12]) *
    (Math.pow(s + 1, W[13]) - 1) *
    Math.exp((1 - r) * W[14]);
  return clampStability(Math.min(sMin, sForget));
}

function stabilityToIntervalDays(s: number): number {
  const raw = (s / FACTOR) * (Math.pow(REQUEST_RETENTION, 1 / DECAY) - 1);
  return Math.max(1, Math.round(raw));
}

function classifyGraduatedState(intervalDays: number): 'young' | 'mature' {
  return intervalDays >= MATURE_THRESHOLD_DAYS ? 'mature' : 'young';
}

function extractFsrsState(card: Card): FsrsAlgorithmState {
  const st = card.algorithmState;
  if (st && st.engineId === 'fsrs-v5') {
    return st as FsrsAlgorithmState;
  }
  return {
    engineId: 'fsrs-v5',
    stability: Math.max(0, card.intervalDays || 0),
    difficulty: 5.0,
    stepIndex: 0,
    scheduledDays: card.intervalDays || 0,
    elapsedDays: 0,
  };
}

export class FsrsSchedulingEngine implements SchedulingEngine {
  public readonly engineId = 'fsrs-v5';

  createInitialCardState(): {
    schedulingState: 'new';
    dueAt: null;
    lastReviewedAt: null;
    intervalDays: 0;
    reviewCount: 0;
    lapseCount: 0;
    algorithmState: FsrsAlgorithmState;
  } {
    return {
      schedulingState: 'new',
      dueAt: null,
      lastReviewedAt: null,
      intervalDays: 0,
      reviewCount: 0,
      lapseCount: 0,
      algorithmState: {
        engineId: 'fsrs-v5',
        stability: 0,
        difficulty: 0,
        stepIndex: 0,
        scheduledDays: 0,
        elapsedDays: 0,
      },
    };
  }

  private computeTransition(
    card: Card,
    rating: ReviewRating,
    nowMs: number
  ): {
    nextState: CardSchedulingState;
    nextDueAt: number;
    nextIntervalDays: number;
    delayMs: number;
    lapseIncrement: number;
    nextAlgo: FsrsAlgorithmState;
  } {
    const g = RATING_NUM[rating];
    const prevAlgo = extractFsrsState(card);
    const elapsedDays =
      card.lastReviewedAt !== null
        ? Math.max(0, (nowMs - card.lastReviewedAt) / 86_400_000)
        : 0;

    // 1. NEW card
    if (card.schedulingState === 'new') {
      const s0 = initStability(g);
      const d0 = initDifficulty(g);

      if (rating === 'again') {
        const delayMs = 5 * 60_000; // 5 minutes
        return {
          nextState: 'learning',
          nextDueAt: nowMs + delayMs,
          nextIntervalDays: 0,
          delayMs,
          lapseIncrement: 0,
          nextAlgo: {
            engineId: 'fsrs-v5',
            stability: s0,
            difficulty: d0,
            stepIndex: 0,
            scheduledDays: 0,
            elapsedDays: 0,
          },
        };
      }
      if (rating === 'hard') {
        const delayMs = 10 * 60_000; // 10 minutes
        return {
          nextState: 'learning',
          nextDueAt: nowMs + delayMs,
          nextIntervalDays: 0,
          delayMs,
          lapseIncrement: 0,
          nextAlgo: {
            engineId: 'fsrs-v5',
            stability: s0,
            difficulty: d0,
            stepIndex: 1,
            scheduledDays: 0,
            elapsedDays: 0,
          },
        };
      }
      if (rating === 'good') {
        const ivl = Math.max(1, Math.min(3, stabilityToIntervalDays(s0)));
        const delayMs = ivl * 86_400_000;
        return {
          nextState: classifyGraduatedState(ivl),
          nextDueAt: nowMs + delayMs,
          nextIntervalDays: ivl,
          delayMs,
          lapseIncrement: 0,
          nextAlgo: {
            engineId: 'fsrs-v5',
            stability: s0,
            difficulty: d0,
            stepIndex: 0,
            scheduledDays: ivl,
            elapsedDays: 0,
          },
        };
      }
      // easy -> immediate graduation with >= 4 days
      const ivl = Math.max(4, stabilityToIntervalDays(s0));
      const delayMs = ivl * 86_400_000;
      return {
        nextState: classifyGraduatedState(ivl),
        nextDueAt: nowMs + delayMs,
        nextIntervalDays: ivl,
        delayMs,
        lapseIncrement: 0,
        nextAlgo: {
          engineId: 'fsrs-v5',
          stability: s0,
          difficulty: d0,
          stepIndex: 0,
          scheduledDays: ivl,
          elapsedDays: 0,
        },
      };
    }

    // 2. LEARNING or RELEARNING card
    if (card.schedulingState === 'learning' || card.schedulingState === 'relearning') {
      const d = nextDifficulty(prevAlgo.difficulty || 5, g);
      const baseS = Math.max(0.4, prevAlgo.stability || 1);

      if (rating === 'again') {
        const delayMs = 5 * 60_000;
        return {
          nextState: card.schedulingState,
          nextDueAt: nowMs + delayMs,
          nextIntervalDays: 0,
          delayMs,
          lapseIncrement: 0,
          nextAlgo: {
            engineId: 'fsrs-v5',
            stability: clampStability(baseS * 0.7),
            difficulty: d,
            stepIndex: 0,
            scheduledDays: 0,
            elapsedDays,
          },
        };
      }
      if (rating === 'hard') {
        const delayMs = 15 * 60_000;
        return {
          nextState: card.schedulingState,
          nextDueAt: nowMs + delayMs,
          nextIntervalDays: 0,
          delayMs,
          lapseIncrement: 0,
          nextAlgo: {
            engineId: 'fsrs-v5',
            stability: baseS,
            difficulty: d,
            stepIndex: prevAlgo.stepIndex,
            scheduledDays: 0,
            elapsedDays,
          },
        };
      }
      if (rating === 'good') {
        const ivl = Math.max(1, stabilityToIntervalDays(baseS));
        const delayMs = ivl * 86_400_000;
        return {
          nextState: classifyGraduatedState(ivl),
          nextDueAt: nowMs + delayMs,
          nextIntervalDays: ivl,
          delayMs,
          lapseIncrement: 0,
          nextAlgo: {
            engineId: 'fsrs-v5',
            stability: baseS,
            difficulty: d,
            stepIndex: 0,
            scheduledDays: ivl,
            elapsedDays,
          },
        };
      }
      // easy
      const sEasy = clampStability(baseS * W[16]);
      const ivl = Math.max(4, stabilityToIntervalDays(sEasy));
      const delayMs = ivl * 86_400_000;
      return {
        nextState: classifyGraduatedState(ivl),
        nextDueAt: nowMs + delayMs,
        nextIntervalDays: ivl,
        delayMs,
        lapseIncrement: 0,
        nextAlgo: {
          engineId: 'fsrs-v5',
          stability: sEasy,
          difficulty: d,
          stepIndex: 0,
          scheduledDays: ivl,
          elapsedDays,
        },
      };
    }

    // 3. Graduated YOUNG or MATURE review card
    const s = Math.max(0.5, prevAlgo.stability || card.intervalDays || 1);
    const d = nextDifficulty(prevAlgo.difficulty || 5, g);
    const effectiveElapsed = Math.max(0.5, elapsedDays || card.intervalDays || 1);
    const r = retrievability(effectiveElapsed, s);

    if (rating === 'again') {
      const sForget = nextForgetStability(d, s, r);
      const delayMs = 10 * 60_000; // 10m relearning step
      return {
        nextState: 'relearning',
        nextDueAt: nowMs + delayMs,
        nextIntervalDays: 0,
        delayMs,
        lapseIncrement: 1,
        nextAlgo: {
          engineId: 'fsrs-v5',
          stability: sForget,
          difficulty: d,
          stepIndex: 0,
          scheduledDays: 0,
          elapsedDays: effectiveElapsed,
        },
      };
    }

    const sRecall = nextRecallStability(d, s, r, g as 2 | 3 | 4);
    let ivl = stabilityToIntervalDays(sRecall);
    if (rating === 'hard') {
      ivl = Math.max(1, Math.min(ivl, Math.max(card.intervalDays + 1, Math.round(card.intervalDays * 1.2))));
    } else if (rating === 'good') {
      ivl = Math.max(card.intervalDays + 1, ivl);
    } else if (rating === 'easy') {
      ivl = Math.max(card.intervalDays + 2, ivl);
    }

    const delayMs = ivl * 86_400_000;
    return {
      nextState: classifyGraduatedState(ivl),
      nextDueAt: nowMs + delayMs,
      nextIntervalDays: ivl,
      delayMs,
      lapseIncrement: 0,
      nextAlgo: {
        engineId: 'fsrs-v5',
        stability: sRecall,
        difficulty: d,
        stepIndex: 0,
        scheduledDays: ivl,
        elapsedDays: effectiveElapsed,
      },
    };
  }

  previewRatings(
    card: Card,
    nowMs: number,
    _dayPolicy: StudyDayPolicy
  ): Record<ReviewRating, RatingPreview> {
    const ratings: ReviewRating[] = ['again', 'hard', 'good', 'easy'];
    const out = {} as Record<ReviewRating, RatingPreview>;
    for (const r of ratings) {
      const tr = this.computeTransition(card, r, nowMs);
      out[r] = {
        rating: r,
        nextState: tr.nextState,
        nextDueAt: tr.nextDueAt,
        nextIntervalDays: tr.nextIntervalDays,
        humanIntervalAr: formatArabicInterval(tr.nextIntervalDays, tr.delayMs),
      };
    }
    return out;
  }

  gradeCard(input: GradeCardInput): GradeCardOutput {
    const { card, rating, nowMs, dayPolicy, idempotencyKey, revelationMode, durationMs } = input;
    const tr = this.computeTransition(card, rating, nowMs);
    const bounds = computeStudyDayBounds(nowMs, dayPolicy);

    return {
      updatedCardFields: {
        schedulingState: tr.nextState,
        dueAt: tr.nextDueAt,
        lastReviewedAt: nowMs,
        intervalDays: tr.nextIntervalDays,
        reviewCount: card.reviewCount + 1,
        lapseCount: card.lapseCount + tr.lapseIncrement,
        algorithmState: tr.nextAlgo,
        buriedUntil: null,
        updatedAt: nowMs,
      },
      reviewEvent: {
        idempotencyKey,
        cardId: card.id,
        deckId: card.deckId,
        rating,
        reviewedAt: nowMs,
        studyDayKey: bounds.studyDayKey,
        durationMs,
        revelationMode,
        previousState: card.schedulingState,
        resultingState: tr.nextState,
        previousIntervalDays: card.intervalDays,
        nextIntervalDays: tr.nextIntervalDays,
        previousDueAt: card.dueAt,
        nextDueAt: tr.nextDueAt,
        schedulingEngineId: this.engineId,
      },
    };
  }

  buildDueQueue(params: {
    allDeckCards: Card[];
    todayEvents: ReviewEvent[];
    dailyNewLimit: number;
    nowMs: number;
    dayPolicy: StudyDayPolicy;
  }): DueQueueSummary {
    const { allDeckCards, todayEvents, dailyNewLimit, nowMs, dayPolicy } = params;
    const bounds = computeStudyDayBounds(nowMs, dayPolicy);

    const newIntroducedCardIds = new Set(
      todayEvents.filter((e) => e.previousState === 'new').map((e) => e.cardId)
    );
    const newIntroducedToday = newIntroducedCardIds.size;
    const remainingNewAllowance = Math.max(0, dailyNewLimit - newIntroducedToday);

    const learningDue: Card[] = [];
    const reviewDue: Card[] = [];
    const candidateNew: Card[] = [];

    for (const c of allDeckCards) {
      if (c.suspendedAt !== null) continue;
      if (c.buriedUntil !== null && c.buriedUntil > nowMs) continue;

      if (c.schedulingState === 'new') {
        candidateNew.push(c);
      } else if (c.schedulingState === 'learning' || c.schedulingState === 'relearning') {
        if (c.dueAt !== null && c.dueAt <= nowMs) {
          learningDue.push(c);
        }
      } else if (c.schedulingState === 'young' || c.schedulingState === 'mature') {
        // Review cards due anytime before the end of the current study day are eligible
        if (c.dueAt !== null && c.dueAt < bounds.nextRolloverMs) {
          reviewDue.push(c);
        }
      }
    }

    learningDue.sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0));
    reviewDue.sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0));
    candidateNew.sort((a, b) => a.partitionIndex - b.partitionIndex);

    const newAvailable = candidateNew.slice(0, remainingNewAllowance);

    return {
      learningDue,
      reviewDue,
      newAvailable,
      counts: {
        learning: learningDue.length,
        review: reviewDue.length,
        newAvailable: newAvailable.length,
        newIntroducedToday,
      },
    };
  }

  suspendCard(nowMs: number): { suspendedAt: number; updatedAt: number } {
    return { suspendedAt: nowMs, updatedAt: nowMs };
  }

  unsuspendCard(nowMs: number): { suspendedAt: null; updatedAt: number } {
    return { suspendedAt: null, updatedAt: nowMs };
  }

  buryCardUntilNextDay(
    nowMs: number,
    dayPolicy: StudyDayPolicy
  ): { buriedUntil: number; updatedAt: number } {
    const bounds = computeStudyDayBounds(nowMs, dayPolicy);
    return { buriedUntil: bounds.nextRolloverMs, updatedAt: nowMs };
  }
}
