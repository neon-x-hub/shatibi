export type ReviewRating = 'again' | 'hard' | 'good' | 'easy';

export type CardSchedulingState =
  | 'new'
  | 'learning'
  | 'relearning'
  | 'young'
  | 'mature';

export interface FsrsAlgorithmState {
  engineId: 'fsrs-v5';
  stability: number;
  difficulty: number;
  stepIndex: number;
  scheduledDays: number;
  elapsedDays: number;
}

export type SchedulingAlgorithmState =
  | FsrsAlgorithmState
  | { engineId: string; [key: string]: unknown };

export interface ReviewEvent {
  id: string;
  idempotencyKey: string;
  cardId: string;
  deckId: string;
  rating: ReviewRating;
  reviewedAt: number;
  studyDayKey: string;
  durationMs?: number;
  revelationMode: 'manual' | 'auto';
  previousState: CardSchedulingState;
  resultingState: CardSchedulingState;
  previousIntervalDays: number;
  nextIntervalDays: number;
  previousDueAt: number | null;
  nextDueAt: number;
  schedulingEngineId: string;
}
