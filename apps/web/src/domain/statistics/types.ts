import { Card } from '../deck/entities';
import { CardSchedulingState } from '../scheduling/types';

export type EffectiveCardBucket = CardSchedulingState | 'suspended' | 'buried';

export const ALL_CARD_BUCKETS: EffectiveCardBucket[] = [
  'new',
  'learning',
  'relearning',
  'young',
  'mature',
  'suspended',
  'buried',
];

export const CARD_BUCKET_LABELS_AR: Record<EffectiveCardBucket, string> = {
  new: 'جديدة',
  learning: 'قيد التعلّم',
  relearning: 'إعادة التعلّم',
  young: 'فتية (< ٢١ يوماً)',
  mature: 'راسخة (≥ ٢١ يوماً)',
  suspended: 'معلّقة',
  buried: 'مؤجّلة للغد',
};

export function classifyCardBucket(card: Card, nowMs: number): EffectiveCardBucket {
  if (card.suspendedAt !== null) return 'suspended';
  if (card.buriedUntil !== null && card.buriedUntil > nowMs) return 'buried';
  return card.schedulingState;
}

export interface DeckStatistics {
  deckId: string;
  generatedAt: number;
  studyDayKey: string;
  today: {
    newLearnedCount: number;
    reviewsCompletedCount: number;
    totalStudyDurationMs: number;
  };
  futureDue: Array<{
    dateKey: string;
    dueCount: number;
    overdueBacklogCount?: number;
  }>;
  activityCalendar: Array<{
    dateKey: string;
    reviewCount: number;
    intensityLevel: 0 | 1 | 2 | 3 | 4;
  }>;
  distribution: {
    totalCards: number;
    buckets: Record<EffectiveCardBucket, { count: number; percentage: number }>;
  };
}
