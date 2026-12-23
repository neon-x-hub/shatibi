import { StudyDayPolicy } from '../common/time';
import { Card } from '../deck/entities';
import {
  CardSchedulingState,
  ReviewEvent,
  ReviewRating,
  SchedulingAlgorithmState,
} from './types';

export interface RatingPreview {
  rating: ReviewRating;
  nextState: CardSchedulingState;
  nextDueAt: number;
  nextIntervalDays: number;
  humanIntervalAr: string;
}

export interface GradeCardInput {
  card: Card;
  rating: ReviewRating;
  nowMs: number;
  dayPolicy: StudyDayPolicy;
  idempotencyKey: string;
  revelationMode: 'manual' | 'auto';
  durationMs?: number;
}

export interface GradeCardOutput {
  updatedCardFields: Pick<
    Card,
    | 'schedulingState'
    | 'dueAt'
    | 'lastReviewedAt'
    | 'intervalDays'
    | 'reviewCount'
    | 'lapseCount'
    | 'algorithmState'
    | 'buriedUntil'
    | 'updatedAt'
  >;
  reviewEvent: Omit<ReviewEvent, 'id'>;
}

export interface DueQueueSummary {
  learningDue: Card[];
  reviewDue: Card[];
  newAvailable: Card[];
  counts: {
    learning: number;
    review: number;
    newAvailable: number;
    newIntroducedToday: number;
  };
}

export interface SchedulingEngine {
  readonly engineId: string;

  createInitialCardState(): {
    schedulingState: 'new';
    dueAt: null;
    lastReviewedAt: null;
    intervalDays: 0;
    reviewCount: 0;
    lapseCount: 0;
    algorithmState: SchedulingAlgorithmState;
  };

  previewRatings(
    card: Card,
    nowMs: number,
    dayPolicy: StudyDayPolicy
  ): Record<ReviewRating, RatingPreview>;

  gradeCard(input: GradeCardInput): GradeCardOutput;

  buildDueQueue(params: {
    allDeckCards: Card[];
    todayEvents: ReviewEvent[];
    dailyNewLimit: number;
    nowMs: number;
    dayPolicy: StudyDayPolicy;
  }): DueQueueSummary;

  suspendCard(nowMs: number): { suspendedAt: number; updatedAt: number };
  unsuspendCard(nowMs: number): { suspendedAt: null; updatedAt: number };
  buryCardUntilNextDay(nowMs: number, dayPolicy: StudyDayPolicy): {
    buriedUntil: number;
    updatedAt: number;
  };
}
