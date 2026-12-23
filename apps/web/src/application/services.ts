import {
  ForbiddenOperationError,
  NotFoundError,
  ValidationError,
} from '@/domain/common/errors';
import {
  addCalendarDays,
  computeStudyDayBounds,
  StudyDayPolicy,
  toStudyDayKey,
} from '@/domain/common/time';
import { Card, Deck, MushafRecord, Tag } from '@/domain/deck/entities';
import {
  PartitionConfig,
  PartitioningStrategy,
  ThumunPartitionConfig,
} from '@/domain/deck/partitioning';
import {
  CardRepository,
  DeckFilter,
  DeckRepository,
  MushafRepository,
  ReviewRepository,
  TagRepository,
  UserSettingsRepository,
} from '@/domain/repositories';
import { DueQueueSummary, RatingPreview, SchedulingEngine } from '@/domain/scheduling/engine';
import { ReviewEvent, ReviewRating } from '@/domain/scheduling/types';
import {
  ALL_CARD_BUCKETS,
  classifyCardBucket,
  DeckStatistics,
  EffectiveCardBucket,
} from '@/domain/statistics/types';
import { decodeDeckExportBundle } from './deck-export-codec';

export function canInspectAyahInSession(params: {
  mode: 'preview' | 'examination';
  cardAyahKeys: ReadonlySet<string>;
  revealedAyahKeys: ReadonlySet<string>;
  targetAyahKey: string;
}): boolean {
  if (params.mode === 'preview') return true;
  if (!params.cardAyahKeys.has(params.targetAyahKey)) return true;
  return params.revealedAyahKeys.has(params.targetAyahKey);
}

export interface DeckSummaryItem {
  deck: Deck;
  mushaf: MushafRecord | null;
  tags: Tag[];
  dueCounts: DueQueueSummary['counts'];
  progress: {
    learnedCards: number;
    matureCards: number;
    totalCards: number;
    percentage: number;
  };
  activity: {
    lastReviewedAt: number | null;
    lastStudyDayKey: string | null;
    streakDays: number;
    studiedToday: boolean;
  };
}

export interface DeckExportBundle {
  schemaVersion: '1.0';
  exportedAt: number;
  deck: {
    title: string;
    description?: string;
    category: Deck['category'];
    partitioningStrategy: Deck['partitioningStrategy'];
    partitioningConfig: Deck['partitioningConfig'];
    dailyNewLimit: number;
  };
  mushafHint: {
    slug: string;
    title: string;
    riwayah: MushafRecord['riwayah'];
    numberingScheme: MushafRecord['numberingScheme'];
    pageCount: number;
  } | null;
  tags: Array<{ name: string; color: string }>;
  cards: Array<{
    partitionIndex: number;
    ordinalLabel: string;
    contentRef: Card['contentRef'];
    schedulingState: Card['schedulingState'];
    dueAt?: number | null;
    lastReviewedAt?: number | null;
    intervalDays?: number;
    reviewCount?: number;
    lapseCount?: number;
    algorithmState?: Card['algorithmState'];
    suspendedAt?: number | null;
    buriedUntil?: number | null;
  }>;
  reviews: Array<{
    cardPartitionIndex: number;
    idempotencyKey: string;
    rating: ReviewEvent['rating'];
    reviewedAt: number;
    studyDayKey: string;
    revelationMode: ReviewEvent['revelationMode'];
    durationMs?: number;
    previousState: ReviewEvent['previousState'];
    resultingState: ReviewEvent['resultingState'];
    previousIntervalDays: number;
    nextIntervalDays: number;
    previousDueAt?: number | null;
    nextDueAt: number;
    schedulingEngineId: string;
  }>;
}

function isRedundantAyahItems(contentRef: Card['contentRef']): boolean {
  const items = contentRef.ayahItems;
  if (!items || items.length === 0) return true;

  const first = items[0];
  const last = items[items.length - 1];
  const expectedStartPortion =
    contentRef.start.anchor === 'from_thumun_marker' ? 'second_part' : 'full';
  const expectedEndPortion =
    contentRef.end.anchor === 'until_thumun_marker' ? 'first_part' : 'full';

  if (
    first.surah !== contentRef.start.surah ||
    first.ayah !== contentRef.start.ayah ||
    (items.length > 1 && first.portion !== expectedStartPortion)
  ) {
    return false;
  }
  if (
    last.surah !== contentRef.end.surah ||
    last.ayah !== contentRef.end.ayah ||
    (items.length > 1 && last.portion !== expectedEndPortion)
  ) {
    return false;
  }
  if (items.length === 1 && first.portion !== 'full') {
    return false;
  }

  for (let i = 1; i < items.length; i++) {
    const prev = items[i - 1];
    const cur = items[i];
    if (i < items.length - 1 && cur.portion !== 'full') return false;
    const sameSurahNext = cur.surah === prev.surah && cur.ayah === prev.ayah + 1;
    const nextSurahStart = cur.surah === prev.surah + 1 && cur.ayah === 1;
    if (!sameSurahNext && !nextSurahStart) return false;
  }
  return true;
}

function compactContentRef(ref: Card['contentRef']): Card['contentRef'] {
  const start = {
    surah: ref.start.surah,
    ayah: ref.start.ayah,
    ...(ref.start.anchor ? { anchor: ref.start.anchor } : {}),
    ...(ref.start.snippetAr ? { snippetAr: ref.start.snippetAr } : {}),
  };
  const end = {
    surah: ref.end.surah,
    ayah: ref.end.ayah,
    ...(ref.end.anchor ? { anchor: ref.end.anchor } : {}),
    ...(ref.end.snippetAr ? { snippetAr: ref.end.snippetAr } : {}),
  };
  return {
    kind: ref.kind,
    scheme: ref.scheme,
    start,
    end,
    ...(isRedundantAyahItems(ref) ? {} : { ayahItems: ref.ayahItems }),
    ...(ref.meta ? { meta: ref.meta } : {}),
  };
}

function computeStreakFromStudyDays(
  activeDays: ReadonlySet<string>,
  todayKey: string
): { currentStreak: number; studiedToday: boolean } {
  const studiedToday = activeDays.has(todayKey);
  const yesterdayKey = addCalendarDays(todayKey, -1);
  let cursor = studiedToday ? todayKey : activeDays.has(yesterdayKey) ? yesterdayKey : null;
  let currentStreak = 0;
  while (cursor && activeDays.has(cursor)) {
    currentStreak++;
    cursor = addCalendarDays(cursor, -1);
  }
  return { currentStreak, studiedToday };
}

export type CustomStudyMode =
  | 'planned'
  | 'extra_new'
  | 'review_ahead'
  | 'lapsed'
  | 'hizb_cram';

export interface CustomStudyConfig {
  mode: CustomStudyMode;
  extraNewCount?: number;
  aheadDays?: number;
  fromHizb?: number;
  toHizb?: number;
  sinceMs?: number;
}

export interface PaginatedCardsResult {
  items: Array<Card & { effectiveBucket: EffectiveCardBucket }>;
  page: number;
  pageSize: number;
  totalFiltered: number;
  totalAll: number;
  totalPages: number;
  bucketCounts: Record<EffectiveCardBucket, number>;
}

export class DeckApplicationService {
  constructor(
    private readonly deckRepo: DeckRepository,
    private readonly cardRepo: CardRepository,
    private readonly reviewRepo: ReviewRepository,
    private readonly mushafRepo: MushafRepository,
    private readonly tagRepo: TagRepository,
    private readonly settingsRepo: UserSettingsRepository,
    private readonly partitionStrategy:
      | PartitioningStrategy<PartitionConfig>
      | PartitioningStrategy<ThumunPartitionConfig>,
    private readonly schedulingEngine: SchedulingEngine
  ) {}

  private async getDayPolicy(): Promise<StudyDayPolicy> {
    const s = await this.settingsRepo.get();
    return { timezone: s.timezone, rolloverHour: s.dayRolloverHour };
  }

  async previewPartitions(input: {
    mushafId: string;
    partitioningConfig: PartitionConfig;
  }): Promise<{
    cardCount: number;
    firstLabel: string | null;
    lastLabel: string | null;
  }> {
    const mushaf = await this.mushafRepo.findById(input.mushafId);
    if (!mushaf) {
      throw new NotFoundError('Mushaf', input.mushafId);
    }

    const seeds = await (this.partitionStrategy as PartitioningStrategy<PartitionConfig>).generatePartitions({
      riwayah: mushaf.riwayah,
      numberingScheme: mushaf.numberingScheme,
      config: input.partitioningConfig,
      mushafSlug: mushaf.slug,
      mushafPageCount: mushaf.pageCount,
    });

    return {
      cardCount: seeds.length,
      firstLabel: seeds[0]?.contentRef.meta?.labelAr ?? seeds[0]?.ordinalLabel ?? null,
      lastLabel:
        seeds[seeds.length - 1]?.contentRef.meta?.labelAr ??
        seeds[seeds.length - 1]?.ordinalLabel ??
        null,
    };
  }

  async createDeck(input: {
    title: string;
    description?: string;
    mushafId: string;
    partitioningConfig: PartitionConfig;
    dailyNewLimit: number;
    tagIds?: string[];
  }): Promise<{ deck: Deck; generatedCardsCount: number }> {
    const title = input.title?.trim();
    if (!title) {
      throw new ValidationError('EMPTY_DECK_TITLE', 'يرجى إدخال اسم الورد / المجموعة.');
    }
    if (!Number.isInteger(input.dailyNewLimit) || input.dailyNewLimit < 0 || input.dailyNewLimit > 6236) {
      throw new ValidationError(
        'INVALID_DAILY_LIMIT',
        'معدل الحفظ اليومي يجب أن يكون عدداً صحيحاً بين ٠ و ٦٢٣٦.'
      );
    }

    const mushaf = await this.mushafRepo.findById(input.mushafId);
    if (!mushaf) {
      throw new NotFoundError('Mushaf', input.mushafId);
    }

    const seeds = await (this.partitionStrategy as PartitioningStrategy<PartitionConfig>).generatePartitions({
      riwayah: mushaf.riwayah,
      numberingScheme: mushaf.numberingScheme,
      config: input.partitioningConfig,
      mushafSlug: mushaf.slug,
      mushafPageCount: mushaf.pageCount,
    });

    const deck = await this.deckRepo.create({
      title,
      description: input.description?.trim() || undefined,
      category: 'quran',
      mushafId: mushaf.id,
      partitioningStrategy: input.partitioningConfig.strategy,
      partitioningConfig: input.partitioningConfig,
      dailyNewLimit: input.dailyNewLimit,
      tagIds: input.tagIds ?? [],
      totalCards: seeds.length,
    });

    const initialState = this.schedulingEngine.createInitialCardState();
    const cardDocs = seeds.map((seed) => ({
      deckId: deck.id,
      partitionIndex: seed.partitionIndex,
      ordinalLabel: seed.ordinalLabel,
      contentRef: seed.contentRef,
      ...initialState,
      suspendedAt: null,
      buriedUntil: null,
    }));

    const createdCards = await this.cardRepo.bulkCreate(cardDocs);
    return { deck, generatedCardsCount: createdCards.length };
  }

  async listDecksWithSummaries(filter?: DeckFilter, nowMs = Date.now()): Promise<DeckSummaryItem[]> {
    const [decks, mushafs, allTags, dayPolicy] = await Promise.all([
      this.deckRepo.findAll(filter),
      this.mushafRepo.findAll(),
      this.tagRepo.findAll(),
      this.getDayPolicy(),
    ]);

    const mushafMap = new Map(mushafs.map((m) => [m.id, m]));
    const tagMap = new Map(allTags.map((t) => [t.id, t]));
    const bounds = computeStudyDayBounds(nowMs, dayPolicy);

    const out: DeckSummaryItem[] = [];
    for (const deck of decks) {
      const [cards, allDeckReviews] = await Promise.all([
        this.cardRepo.findByDeckId(deck.id),
        this.reviewRepo.findByDeckId(deck.id),
      ]);

      const todayEvents = allDeckReviews.filter((e) => e.studyDayKey === bounds.studyDayKey);
      const activeDays = new Set<string>();
      for (const ev of allDeckReviews) {
        activeDays.add(ev.studyDayKey || toStudyDayKey(ev.reviewedAt, dayPolicy));
      }
      const { currentStreak, studiedToday } = computeStreakFromStudyDays(
        activeDays,
        bounds.studyDayKey
      );
      const lastReview = allDeckReviews[allDeckReviews.length - 1];

      const queue = this.schedulingEngine.buildDueQueue({
        allDeckCards: cards,
        todayEvents,
        dailyNewLimit: deck.dailyNewLimit,
        nowMs,
        dayPolicy,
      });

      let learnedCards = 0;
      let matureCards = 0;
      for (const c of cards) {
        if (c.schedulingState === 'young' || c.schedulingState === 'mature') learnedCards++;
        if (c.schedulingState === 'mature') matureCards++;
      }

      const totalCards = cards.length;
      const percentage = totalCards > 0 ? Math.round((learnedCards / totalCards) * 1000) / 10 : 0;

      out.push({
        deck,
        mushaf: mushafMap.get(deck.mushafId) ?? null,
        tags: deck.tagIds.map((id) => tagMap.get(id)).filter((t): t is Tag => Boolean(t)),
        dueCounts: queue.counts,
        progress: {
          learnedCards,
          matureCards,
          totalCards,
          percentage,
        },
        activity: {
          lastReviewedAt: lastReview?.reviewedAt ?? null,
          lastStudyDayKey: lastReview?.studyDayKey ?? null,
          streakDays: currentStreak,
          studiedToday,
        },
      });
    }
    return out;
  }

  async updateDeck(
    deckId: string,
    patch: {
      title?: string;
      description?: string;
      dailyNewLimit?: number;
      tagIds?: string[];
    }
  ): Promise<Deck> {
    const existing = await this.deckRepo.findById(deckId);
    if (!existing) throw new NotFoundError('Deck', deckId);

    const updateData: Partial<Omit<Deck, 'id' | 'createdAt'>> = {};
    if (patch.title !== undefined) {
      const cleanTitle = patch.title.trim();
      if (!cleanTitle) {
        throw new ValidationError('EMPTY_DECK_TITLE', 'اسم الورد لا يمكن أن يكون فارغاً.');
      }
      updateData.title = cleanTitle;
    }
    if (patch.description !== undefined) {
      updateData.description = patch.description.trim();
    }
    if (patch.dailyNewLimit !== undefined) {
      if (
        !Number.isInteger(patch.dailyNewLimit) ||
        patch.dailyNewLimit < 0 ||
        patch.dailyNewLimit > 480
      ) {
        throw new ValidationError(
          'INVALID_DAILY_LIMIT',
          'معدل الحفظ اليومي يجب أن يكون عدداً صحيحاً بين ٠ و ٤٨٠.'
        );
      }
      updateData.dailyNewLimit = patch.dailyNewLimit;
    }
    if (Array.isArray(patch.tagIds)) {
      updateData.tagIds = patch.tagIds;
    }

    const updated = await this.deckRepo.update(deckId, updateData);
    return updated ?? existing;
  }

  async listDeckCardsPaginated(params: {
    deckId: string;
    page?: number;
    pageSize?: number;
    bucket?: EffectiveCardBucket | 'all';
    searchQuery?: string;
    nowMs?: number;
  }): Promise<PaginatedCardsResult> {
    const nowMs = params.nowMs ?? Date.now();
    const deck = await this.deckRepo.findById(params.deckId);
    if (!deck) throw new NotFoundError('Deck', params.deckId);

    const allCards = await this.cardRepo.findByDeckId(params.deckId);
    const bucketCounts: Record<EffectiveCardBucket, number> = {
      new: 0,
      learning: 0,
      relearning: 0,
      young: 0,
      mature: 0,
      suspended: 0,
      buried: 0,
    };

    const annotated = allCards.map((c) => {
      const effectiveBucket = classifyCardBucket(c, nowMs);
      bucketCounts[effectiveBucket]++;
      return { ...c, effectiveBucket };
    });

    const q = (params.searchQuery ?? '').trim().toLowerCase();
    const filtered = annotated.filter((c) => {
      if (params.bucket && params.bucket !== 'all' && c.effectiveBucket !== params.bucket) {
        return false;
      }
      if (q) {
        const hay = [
          c.ordinalLabel,
          c.contentRef.meta?.labelAr ?? '',
          c.contentRef.meta?.surahNameAr ?? '',
          c.contentRef.meta?.openingSnippetAr ?? '',
          `${c.contentRef.start.surah}:${c.contentRef.start.ayah}`,
          `${c.contentRef.end.surah}:${c.contentRef.end.ayah}`,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const pageSize = Math.max(5, Math.min(100, params.pageSize ?? 20));
    const totalFiltered = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
    const page = Math.max(1, Math.min(totalPages, params.page ?? 1));
    const offset = (page - 1) * pageSize;
    const items = filtered.slice(offset, offset + pageSize);

    return {
      items,
      page,
      pageSize,
      totalFiltered,
      totalAll: allCards.length,
      totalPages,
      bucketCounts,
    };
  }

  async deleteDeckCascade(deckId: string): Promise<boolean> {
    await this.cardRepo.deleteByDeckId(deckId);
    await this.reviewRepo.deleteByDeckId(deckId);
    return this.deckRepo.delete(deckId);
  }

  async getDeckOverviewWithAvailability(
    deckId: string,
    nowMs = Date.now()
  ): Promise<{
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
  }> {
    const deck = await this.deckRepo.findById(deckId);
    if (!deck) throw new NotFoundError('Deck', deckId);

    const dayPolicy = await this.getDayPolicy();
    const bounds = computeStudyDayBounds(nowMs, dayPolicy);

    const [mushaf, tags, allTags, cards, todayEvents] = await Promise.all([
      this.mushafRepo.findById(deck.mushafId),
      this.tagRepo.findByIds(deck.tagIds),
      this.tagRepo.findAll(),
      this.cardRepo.findByDeckId(deck.id),
      this.reviewRepo.findByStudyDay(deck.id, bounds.studyDayKey),
    ]);

    const queue = this.schedulingEngine.buildDueQueue({
      allDeckCards: cards,
      todayEvents,
      dailyNewLimit: deck.dailyNewLimit,
      nowMs,
      dayPolicy,
    });

    let remainingUnseenNew = 0;
    let reviewableAhead30d = 0;
    let lapsedOrRelearning = 0;
    let totalActiveCards = 0;
    const ahead30Cutoff = bounds.nextRolloverMs + 30 * 86_400_000;

    for (const c of cards) {
      if (c.suspendedAt !== null) continue;
      totalActiveCards++;
      if (c.buriedUntil !== null && c.buriedUntil > nowMs) continue;

      if (c.schedulingState === 'new') {
        remainingUnseenNew++;
      }
      if (
        (c.schedulingState === 'young' || c.schedulingState === 'mature') &&
        c.dueAt !== null &&
        c.dueAt >= bounds.nextRolloverMs &&
        c.dueAt <= ahead30Cutoff
      ) {
        reviewableAhead30d++;
      }
      if (c.schedulingState === 'relearning' || c.lapseCount > 0) {
        lapsedOrRelearning++;
      }
    }

    return {
      deck,
      mushaf,
      tags,
      allTags,
      plannedQueue: queue.counts,
      customAvailability: {
        remainingUnseenNew,
        reviewableAhead30d,
        lapsedOrRelearning,
        totalActiveCards,
      },
    };
  }

  async getPlaygroundSession(
    deckId: string,
    nowMs = Date.now(),
    customStudy?: CustomStudyConfig
  ): Promise<{
    deck: Deck;
    mushaf: MushafRecord;
    queue: DueQueueSummary;
    nextCard: Card | null;
    ratingPreviews: Record<ReviewRating, RatingPreview> | null;
    activeMode: CustomStudyMode;
  }> {
    const deck = await this.deckRepo.findById(deckId);
    if (!deck) throw new NotFoundError('Deck', deckId);

    const mushaf = await this.mushafRepo.findById(deck.mushafId);
    if (!mushaf) throw new NotFoundError('Mushaf', deck.mushafId);

    const dayPolicy = await this.getDayPolicy();
    const bounds = computeStudyDayBounds(nowMs, dayPolicy);

    const [cards, todayEvents] = await Promise.all([
      this.cardRepo.findByDeckId(deck.id),
      this.reviewRepo.findByStudyDay(deck.id, bounds.studyDayKey),
    ]);

    const mode: CustomStudyMode = customStudy?.mode ?? 'planned';
    const sinceMs = customStudy?.sinceMs ?? bounds.startMs;

    let queue: DueQueueSummary;

    if (mode === 'planned') {
      queue = this.schedulingEngine.buildDueQueue({
        allDeckCards: cards,
        todayEvents,
        dailyNewLimit: deck.dailyNewLimit,
        nowMs,
        dayPolicy,
      });
    } else if (mode === 'extra_new') {
      const requestedExtra = Math.max(1, Math.min(480, customStudy?.extraNewCount ?? 3));
      const newSinceStart = new Set(
        todayEvents
          .filter((e) => e.reviewedAt >= sinceMs && e.previousState === 'new')
          .map((e) => e.cardId)
      ).size;
      const remainingExtra = Math.max(0, requestedExtra - newSinceStart);

      const learningDue = cards
        .filter(
          (c) =>
            c.suspendedAt === null &&
            (c.buriedUntil === null || c.buriedUntil <= nowMs) &&
            (c.schedulingState === 'learning' || c.schedulingState === 'relearning') &&
            c.dueAt !== null &&
            c.dueAt <= nowMs
        )
        .sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0));

      const newAvailable = cards
        .filter(
          (c) =>
            c.suspendedAt === null &&
            (c.buriedUntil === null || c.buriedUntil <= nowMs) &&
            c.schedulingState === 'new'
        )
        .sort((a, b) => a.partitionIndex - b.partitionIndex)
        .slice(0, remainingExtra);

      queue = {
        learningDue,
        reviewDue: [],
        newAvailable,
        counts: {
          learning: learningDue.length,
          review: 0,
          newAvailable: newAvailable.length,
          newIntroducedToday: newSinceStart,
        },
      };
    } else if (mode === 'review_ahead') {
      const aheadDays = Math.max(1, Math.min(90, customStudy?.aheadDays ?? 3));
      const cutoffMs = bounds.nextRolloverMs + aheadDays * 86_400_000;

      const learningDue = cards
        .filter(
          (c) =>
            c.suspendedAt === null &&
            (c.buriedUntil === null || c.buriedUntil <= nowMs) &&
            (c.schedulingState === 'learning' || c.schedulingState === 'relearning') &&
            c.dueAt !== null &&
            c.dueAt <= nowMs
        )
        .sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0));

      const reviewDue = cards
        .filter(
          (c) =>
            c.suspendedAt === null &&
            (c.buriedUntil === null || c.buriedUntil <= nowMs) &&
            (c.schedulingState === 'young' || c.schedulingState === 'mature') &&
            c.dueAt !== null &&
            c.dueAt <= cutoffMs &&
            (c.lastReviewedAt === null || c.lastReviewedAt < sinceMs)
        )
        .sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0));

      queue = {
        learningDue,
        reviewDue,
        newAvailable: [],
        counts: {
          learning: learningDue.length,
          review: reviewDue.length,
          newAvailable: 0,
          newIntroducedToday: 0,
        },
      };
    } else if (mode === 'lapsed') {
      const learningDue = cards
        .filter(
          (c) =>
            c.suspendedAt === null &&
            (c.buriedUntil === null || c.buriedUntil <= nowMs) &&
            c.schedulingState === 'relearning' &&
            c.dueAt !== null &&
            c.dueAt <= nowMs
        )
        .sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0));

      const reviewDue = cards
        .filter(
          (c) =>
            c.suspendedAt === null &&
            (c.buriedUntil === null || c.buriedUntil <= nowMs) &&
            c.lapseCount > 0 &&
            c.schedulingState !== 'relearning' &&
            (c.lastReviewedAt === null || c.lastReviewedAt < sinceMs)
        )
        .sort((a, b) => b.lapseCount - a.lapseCount);

      queue = {
        learningDue,
        reviewDue,
        newAvailable: [],
        counts: {
          learning: learningDue.length,
          review: reviewDue.length,
          newAvailable: 0,
          newIntroducedToday: 0,
        },
      };
    } else {
      // 'hizb_cram': practice cards in Hizb range `fromHizb..toHizb` not yet reviewed in this session
      const fromH = Math.max(1, Math.min(60, customStudy?.fromHizb ?? 1));
      const toH = Math.max(fromH, Math.min(60, customStudy?.toHizb ?? 60));

      const cramCards = cards
        .filter((c) => {
          if (c.suspendedAt !== null) return false;
          const h = c.contentRef.meta?.hizb ?? 1;
          if (h < fromH || h > toH) return false;
          return c.lastReviewedAt === null || c.lastReviewedAt < sinceMs;
        })
        .sort((a, b) => a.partitionIndex - b.partitionIndex);

      queue = {
        learningDue: [],
        reviewDue: cramCards,
        newAvailable: [],
        counts: {
          learning: 0,
          review: cramCards.length,
          newAvailable: 0,
          newIntroducedToday: 0,
        },
      };
    }

    const nextCard =
      queue.learningDue[0] ?? queue.reviewDue[0] ?? queue.newAvailable[0] ?? null;

    const ratingPreviews = nextCard
      ? this.schedulingEngine.previewRatings(nextCard, nowMs, dayPolicy)
      : null;

    return { deck, mushaf, queue, nextCard, ratingPreviews, activeMode: mode };
  }

  async submitReview(input: {
    idempotencyKey: string;
    deckId: string;
    cardId: string;
    rating: ReviewRating;
    revelationMode: 'manual' | 'auto';
    durationMs?: number;
    nowMs?: number;
  }): Promise<{ card: Card; reviewEvent: ReviewEvent }> {
    const nowMs = input.nowMs ?? Date.now();
    if (!input.idempotencyKey) {
      throw new ValidationError('MISSING_IDEMPOTENCY_KEY', 'مفتاح عدم التكرار مطلوب.');
    }

    const card = await this.cardRepo.findById(input.cardId);
    if (!card || card.deckId !== input.deckId) {
      throw new NotFoundError('Card', input.cardId);
    }

    // 1. Idempotency check
    const existingEvent = await this.reviewRepo.findByIdempotencyKey(
      input.deckId,
      input.idempotencyKey
    );
    if (existingEvent) {
      // Reconcile card if previous crash happened after writing ReviewEvent
      if (card.lastReviewedAt === null || card.lastReviewedAt < existingEvent.reviewedAt) {
        const dayPolicy = await this.getDayPolicy();
        const replay = this.schedulingEngine.gradeCard({
          card,
          rating: existingEvent.rating,
          nowMs: existingEvent.reviewedAt,
          dayPolicy,
          idempotencyKey: existingEvent.idempotencyKey,
          revelationMode: existingEvent.revelationMode,
          durationMs: existingEvent.durationMs,
        });
        const healed = await this.cardRepo.update(card.id, replay.updatedCardFields);
        return { card: healed ?? card, reviewEvent: existingEvent };
      }
      return { card, reviewEvent: existingEvent };
    }

    if (card.suspendedAt !== null) {
      throw new ForbiddenOperationError(
        'CARD_SUSPENDED',
        'لا يمكن تقييم بطاقة معلّقة قبل إلغاء تعليقها.'
      );
    }

    const dayPolicy = await this.getDayPolicy();
    const graded = this.schedulingEngine.gradeCard({
      card,
      rating: input.rating,
      nowMs,
      dayPolicy,
      idempotencyKey: input.idempotencyKey,
      revelationMode: input.revelationMode,
      durationMs: input.durationMs,
    });

    // 2. Append immutable ReviewEvent first, then update Card
    const savedEvent = await this.reviewRepo.create(graded.reviewEvent);
    const updatedCard = await this.cardRepo.update(card.id, graded.updatedCardFields);

    return {
      card: updatedCard ?? { ...card, ...graded.updatedCardFields },
      reviewEvent: savedEvent,
    };
  }

  async suspendCard(cardId: string, nowMs = Date.now()): Promise<Card> {
    const card = await this.cardRepo.findById(cardId);
    if (!card) throw new NotFoundError('Card', cardId);
    const updated = await this.cardRepo.update(
      cardId,
      this.schedulingEngine.suspendCard(nowMs)
    );
    return updated!;
  }

  async unsuspendCard(cardId: string, nowMs = Date.now()): Promise<Card> {
    const card = await this.cardRepo.findById(cardId);
    if (!card) throw new NotFoundError('Card', cardId);
    const updated = await this.cardRepo.update(
      cardId,
      this.schedulingEngine.unsuspendCard(nowMs)
    );
    return updated!;
  }

  async buryCard(cardId: string, nowMs = Date.now()): Promise<Card> {
    const card = await this.cardRepo.findById(cardId);
    if (!card) throw new NotFoundError('Card', cardId);
    const dayPolicy = await this.getDayPolicy();
    const updated = await this.cardRepo.update(
      cardId,
      this.schedulingEngine.buryCardUntilNextDay(nowMs, dayPolicy)
    );
    return updated!;
  }

  async unburyCard(cardId: string, nowMs = Date.now()): Promise<Card> {
    const card = await this.cardRepo.findById(cardId);
    if (!card) throw new NotFoundError('Card', cardId);
    const updated = await this.cardRepo.update(cardId, {
      buriedUntil: null,
      updatedAt: nowMs,
    });
    return updated!;
  }

  async computeDeckStatistics(
    deckId: string,
    forecastDays = 30,
    nowMs = Date.now()
  ): Promise<DeckStatistics> {
    const deck = await this.deckRepo.findById(deckId);
    if (!deck) throw new NotFoundError('Deck', deckId);

    const dayPolicy = await this.getDayPolicy();
    const bounds = computeStudyDayBounds(nowMs, dayPolicy);

    const [cards, allEvents] = await Promise.all([
      this.cardRepo.findByDeckId(deckId),
      this.reviewRepo.findByDeckId(deckId),
    ]);

    // 1. Today activity
    const todayEvents = allEvents.filter((e) => e.studyDayKey === bounds.studyDayKey);
    const newLearnedTodaySet = new Set(
      todayEvents.filter((e) => e.previousState === 'new').map((e) => e.cardId)
    );
    const totalStudyDurationMs = todayEvents.reduce((acc, e) => acc + (e.durationMs ?? 0), 0);

    // 2. Future due forecast (next `forecastDays` days)
    const dueByDate = new Map<string, number>();
    let overdueBacklogCount = 0;

    for (const c of cards) {
      if (c.suspendedAt !== null) continue;
      if (c.dueAt === null) continue;

      if (c.dueAt < bounds.startMs) {
        overdueBacklogCount++;
        dueByDate.set(bounds.studyDayKey, (dueByDate.get(bounds.studyDayKey) ?? 0) + 1);
      } else {
        const key = toStudyDayKey(c.dueAt, dayPolicy);
        dueByDate.set(key, (dueByDate.get(key) ?? 0) + 1);
      }
    }

    const futureDue: DeckStatistics['futureDue'] = [];
    for (let d = 0; d < forecastDays; d++) {
      const dateKey = addCalendarDays(bounds.studyDayKey, d);
      futureDue.push({
        dateKey,
        dueCount: dueByDate.get(dateKey) ?? 0,
        ...(d === 0 ? { overdueBacklogCount } : {}),
      });
    }

    // 3. 365-day historical review activity calendar
    const eventsByDay = new Map<string, number>();
    for (const ev of allEvents) {
      eventsByDay.set(ev.studyDayKey, (eventsByDay.get(ev.studyDayKey) ?? 0) + 1);
    }

    const activityCalendar: DeckStatistics['activityCalendar'] = [];
    for (let d = -364; d <= 0; d++) {
      const dateKey = addCalendarDays(bounds.studyDayKey, d);
      const count = eventsByDay.get(dateKey) ?? 0;
      let intensityLevel: 0 | 1 | 2 | 3 | 4 = 0;
      if (count >= 16) intensityLevel = 4;
      else if (count >= 9) intensityLevel = 3;
      else if (count >= 4) intensityLevel = 2;
      else if (count >= 1) intensityLevel = 1;

      activityCalendar.push({
        dateKey,
        reviewCount: count,
        intensityLevel,
      });
    }

    // 4. Mutually exclusive card state distribution (guaranteed sum === cards.length)
    const counts: Record<EffectiveCardBucket, number> = {
      new: 0,
      learning: 0,
      relearning: 0,
      young: 0,
      mature: 0,
      suspended: 0,
      buried: 0,
    };

    for (const c of cards) {
      const bucket = classifyCardBucket(c, nowMs);
      counts[bucket]++;
    }

    const totalCards = cards.length;
    const buckets = {} as DeckStatistics['distribution']['buckets'];
    for (const b of ALL_CARD_BUCKETS) {
      const cnt = counts[b];
      buckets[b] = {
        count: cnt,
        percentage: totalCards > 0 ? Math.round((cnt / totalCards) * 10000) / 100 : 0,
      };
    }

    return {
      deckId,
      generatedAt: nowMs,
      studyDayKey: bounds.studyDayKey,
      today: {
        newLearnedCount: newLearnedTodaySet.size,
        reviewsCompletedCount: todayEvents.length,
        totalStudyDurationMs,
      },
      futureDue,
      activityCalendar,
      distribution: {
        totalCards,
        buckets,
      },
    };
  }

  async getGlobalDailyStreak(
    nowMs = Date.now()
  ): Promise<{ currentStreak: number; studiedToday: boolean }> {
    const [decks, dayPolicy] = await Promise.all([
      this.deckRepo.findAll(),
      this.getDayPolicy(),
    ]);

    const todayKey = computeStudyDayBounds(nowMs, dayPolicy).studyDayKey;
    const activeDays = new Set<string>();

    const allEventsByDeck = await Promise.all(
      decks.map((d) => this.reviewRepo.findByDeckId(d.id))
    );
    for (const events of allEventsByDeck) {
      for (const ev of events) {
        activeDays.add(ev.studyDayKey || toStudyDayKey(ev.reviewedAt, dayPolicy));
      }
    }

    return computeStreakFromStudyDays(activeDays, todayKey);
  }

  async exportDeckBundle(deckId: string): Promise<DeckExportBundle> {
    const deck = await this.deckRepo.findById(deckId);
    if (!deck) throw new NotFoundError('Deck', deckId);

    const [mushaf, tags, cards, reviews] = await Promise.all([
      this.mushafRepo.findById(deck.mushafId),
      this.tagRepo.findByIds(deck.tagIds),
      this.cardRepo.findByDeckId(deck.id),
      this.reviewRepo.findByDeckId(deck.id),
    ]);

    const cardIndexById = new Map<string, number>();
    for (const c of cards) {
      cardIndexById.set(c.id, c.partitionIndex);
    }

    return {
      schemaVersion: '1.0',
      exportedAt: Date.now(),
      deck: {
        title: deck.title,
        ...(deck.description ? { description: deck.description } : {}),
        category: deck.category,
        partitioningStrategy: deck.partitioningStrategy,
        partitioningConfig: deck.partitioningConfig,
        dailyNewLimit: deck.dailyNewLimit,
      },
      mushafHint: mushaf
        ? {
            slug: mushaf.slug,
            title: mushaf.title,
            riwayah: mushaf.riwayah,
            numberingScheme: mushaf.numberingScheme,
            pageCount: mushaf.pageCount,
          }
        : null,
      tags: tags.map((t) => ({ name: t.name, color: t.color })),
      cards: cards.map((c) => {
        const isUntouchedNew =
          c.schedulingState === 'new' &&
          c.reviewCount === 0 &&
          c.lapseCount === 0 &&
          c.intervalDays === 0 &&
          c.algorithmState?.engineId === 'fsrs-v5';
        return {
          partitionIndex: c.partitionIndex,
          ordinalLabel: c.ordinalLabel,
          contentRef: compactContentRef(c.contentRef),
          schedulingState: c.schedulingState,
          ...(c.dueAt !== null ? { dueAt: c.dueAt } : {}),
          ...(c.lastReviewedAt !== null ? { lastReviewedAt: c.lastReviewedAt } : {}),
          ...(c.intervalDays !== 0 ? { intervalDays: c.intervalDays } : {}),
          ...(c.reviewCount !== 0 ? { reviewCount: c.reviewCount } : {}),
          ...(c.lapseCount !== 0 ? { lapseCount: c.lapseCount } : {}),
          ...(isUntouchedNew ? {} : { algorithmState: c.algorithmState }),
          ...(c.suspendedAt !== null ? { suspendedAt: c.suspendedAt } : {}),
          ...(c.buriedUntil !== null ? { buriedUntil: c.buriedUntil } : {}),
        };
      }),
      reviews: reviews
        .map((r) => {
          const cardPartitionIndex = cardIndexById.get(r.cardId);
          if (cardPartitionIndex === undefined) return null;
          return {
            cardPartitionIndex,
            idempotencyKey: r.idempotencyKey,
            rating: r.rating,
            reviewedAt: r.reviewedAt,
            studyDayKey: r.studyDayKey,
            revelationMode: r.revelationMode,
            ...(r.durationMs !== undefined ? { durationMs: r.durationMs } : {}),
            previousState: r.previousState,
            resultingState: r.resultingState,
            previousIntervalDays: r.previousIntervalDays,
            nextIntervalDays: r.nextIntervalDays,
            ...(r.previousDueAt !== null ? { previousDueAt: r.previousDueAt } : {}),
            nextDueAt: r.nextDueAt,
            schedulingEngineId: r.schedulingEngineId,
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null),
    };
  }

  async importDeckBundle(
    rawBundle: unknown,
    options?: { mushafIdOverride?: string; titleOverride?: string }
  ): Promise<{
    deck: Deck;
    importedCardsCount: number;
    importedReviewsCount: number;
  }> {
    const bundle = decodeDeckExportBundle(rawBundle);
    if (!bundle || bundle.schemaVersion !== '1.0' || !bundle.deck || !Array.isArray(bundle.cards)) {
      throw new ValidationError(
        'INVALID_DECK_BUNDLE',
        'ملف تصدير الورد (.json) غير صالح أو غير مكتمل.'
      );
    }

    const title = (options?.titleOverride?.trim() || bundle.deck.title || '').trim();
    if (!title) {
      throw new ValidationError('EMPTY_DECK_TITLE', 'اسم الورد المستورد لا يمكن أن يكون فارغاً.');
    }

    let targetMushaf: MushafRecord | null = null;
    if (options?.mushafIdOverride) {
      targetMushaf = await this.mushafRepo.findById(options.mushafIdOverride);
      if (!targetMushaf) throw new NotFoundError('Mushaf', options.mushafIdOverride);
    } else if (bundle.mushafHint?.slug) {
      targetMushaf = await this.mushafRepo.findBySlug(bundle.mushafHint.slug);
    }

    if (!targetMushaf) {
      throw new ValidationError(
        'TARGET_MUSHAF_NOT_FOUND',
        bundle.mushafHint
          ? `المصحف المرتبط بالورد («${bundle.mushafHint.title}») غير مثبت حالياً؛ يرجى اختيار مصحف متوفر.`
          : 'يرجى تحديد المصحف الذي سيُربط به الورد المستورد.'
      );
    }

    const createdTags: Tag[] = [];
    for (const t of bundle.tags ?? []) {
      if (t?.name?.trim()) {
        createdTags.push(await this.tagRepo.create({ name: t.name.trim(), color: t.color || 'emerald' }));
      }
    }

    const deck = await this.deckRepo.create({
      title,
      description: bundle.deck.description?.trim() || undefined,
      category: bundle.deck.category ?? 'quran',
      mushafId: targetMushaf.id,
      partitioningStrategy: bundle.deck.partitioningStrategy ?? 'thumun',
      partitioningConfig: bundle.deck.partitioningConfig ?? { strategy: 'thumun' },
      dailyNewLimit: Number.isInteger(bundle.deck.dailyNewLimit) ? bundle.deck.dailyNewLimit : 2,
      tagIds: createdTags.map((t) => t.id),
      totalCards: bundle.cards.length,
    });

    const initialAlgorithmState = this.schedulingEngine.createInitialCardState().algorithmState;
    const cardDocs = bundle.cards.map((c, idx) => ({
      deckId: deck.id,
      partitionIndex: Number.isInteger(c.partitionIndex) ? c.partitionIndex : idx,
      ordinalLabel: c.ordinalLabel,
      contentRef: c.contentRef,
      schedulingState: c.schedulingState,
      dueAt: c.dueAt ?? null,
      lastReviewedAt: c.lastReviewedAt ?? null,
      intervalDays: c.intervalDays ?? 0,
      reviewCount: c.reviewCount ?? 0,
      lapseCount: c.lapseCount ?? 0,
      algorithmState: c.algorithmState ?? initialAlgorithmState,
      suspendedAt: c.suspendedAt ?? null,
      buriedUntil: c.buriedUntil ?? null,
    }));

    const createdCards = await this.cardRepo.bulkCreate(cardDocs);
    const cardIdByPartition = new Map<number, string>();
    for (const c of createdCards) {
      cardIdByPartition.set(c.partitionIndex, c.id);
    }

    const reviewDocs: Array<Omit<ReviewEvent, 'id'>> = [];
    for (const r of bundle.reviews ?? []) {
      const cardId = cardIdByPartition.get(r.cardPartitionIndex);
      if (!cardId) continue;
      reviewDocs.push({
        idempotencyKey: r.idempotencyKey,
        cardId,
        deckId: deck.id,
        rating: r.rating,
        reviewedAt: r.reviewedAt,
        studyDayKey: r.studyDayKey,
        revelationMode: r.revelationMode,
        ...(r.durationMs !== undefined ? { durationMs: r.durationMs } : {}),
        previousState: r.previousState,
        resultingState: r.resultingState,
        previousIntervalDays: r.previousIntervalDays,
        nextIntervalDays: r.nextIntervalDays,
        previousDueAt: r.previousDueAt ?? null,
        nextDueAt: r.nextDueAt ?? r.reviewedAt,
        schedulingEngineId: r.schedulingEngineId,
      });
    }

    const createdReviews = await this.reviewRepo.bulkCreate(reviewDocs);

    return {
      deck,
      importedCardsCount: createdCards.length,
      importedReviewsCount: createdReviews.length,
    };
  }
}
