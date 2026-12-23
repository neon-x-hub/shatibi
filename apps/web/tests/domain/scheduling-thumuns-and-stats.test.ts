import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSegmonInstance } from '@/infrastructure/db/segmon/client';
import {
  SegmonCardRepository,
  SegmonDeckRepository,
  SegmonMushafRepository,
  SegmonReviewRepository,
  SegmonSettingsRepository,
  SegmonTagRepository,
} from '@/infrastructure/db/segmon/repositories';
import { StaticQuranReferenceService } from '@/infrastructure/quran/static-reference-service';
import { WarshThumunPartitionStrategy } from '@/infrastructure/quran/thumun-partition-strategy';
import { FsrsSchedulingEngine } from '@/infrastructure/scheduling/fsrs-scheduling-engine';
import {
  canInspectAyahInSession,
  DeckApplicationService,
} from '@/application/services';
import {
  decodeDeckExportBundle,
  encodeDeckExportBundle,
} from '@/application/deck-export-codec';
import { ALL_CARD_BUCKETS } from '@/domain/statistics/types';

describe('480-Thumun Partitioning, FSRS Engine, Spoiler Guard & Deck Statistics', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'shatibi-domain-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('generates 480 Warsh-Kufi Thumuns, enforces daily limits, burial rollover, idempotency, and 100% card accounting', async () => {
    const db = createSegmonInstance(path.join(tmpDir, 'db'));
    const deckRepo = new SegmonDeckRepository(db);
    const cardRepo = new SegmonCardRepository(db);
    const reviewRepo = new SegmonReviewRepository(db);
    const mushafRepo = new SegmonMushafRepository(db);
    const tagRepo = new SegmonTagRepository(db);
    const settingsRepo = new SegmonSettingsRepository(db);

    const dataRoot = path.join(process.cwd(), 'data');
    const refService = new StaticQuranReferenceService(mushafRepo, dataRoot);
    await refService.ensureInitialized();

    const thumunStrategy = new WarshThumunPartitionStrategy(refService, dataRoot);
    const engine = new FsrsSchedulingEngine();

    const deckService = new DeckApplicationService(
      deckRepo,
      cardRepo,
      reviewRepo,
      mushafRepo,
      tagRepo,
      settingsRepo,
      thumunStrategy,
      engine
    );

    const mushaf = await mushafRepo.create({
      slug: 'mushaf-ashathili-warsh',
      title: 'مصحف الشاذلي',
      riwayah: 'warsh_azraq',
      numberingScheme: 'kufi',
      pageCount: 606,
      standardLinesPerPage: 15,
      defaultDimensions: { width: 1488, height: 2207 },
      pagesDelivery: 'remote',
      spreadParity: 'odd_right_even_left',
      isPageAyahAligned: true,
      hasCoverImage: true,
    });

    const { deck, generatedCardsCount } = await deckService.createDeck({
      title: 'ختمة الشاطبي الكاملة',
      mushafId: mushaf.id,
      partitioningConfig: { strategy: 'thumun' },
      dailyNewLimit: 2,
    });

    expect(generatedCardsCount).toBe(480);

    // Check Thumun #9 (index 8) ends mid-ayah at 2:85 and Thumun #10 (index 9) starts mid-ayah at 2:85
    const allCards = await cardRepo.findByDeckId(deck.id);
    expect(allCards).toHaveLength(480);
    expect(allCards[8].contentRef.end).toMatchObject({
      surah: 2,
      ayah: 85,
      anchor: 'until_thumun_marker',
    });
    expect(allCards[9].contentRef.start).toMatchObject({
      surah: 2,
      ayah: 85,
      anchor: 'from_thumun_marker',
    });

    // Fix timestamp to 2026-12-02 10:00:00 UTC
    const t0 = Date.UTC(2026, 11, 2, 10, 0, 0);

    // Initial session should offer exactly 2 new cards (dailyNewLimit = 2)
    let session = await deckService.getPlaygroundSession(deck.id, t0);
    expect(session.queue.counts.newAvailable).toBe(2);
    expect(session.nextCard?.partitionIndex).toBe(0);

    // Grade first new card 'good' with idempotency key
    const res1 = await deckService.submitReview({
      idempotencyKey: 'rev-1',
      deckId: deck.id,
      cardId: session.nextCard!.id,
      rating: 'good',
      revelationMode: 'manual',
      durationMs: 12000,
      nowMs: t0,
    });
    expect(res1.card.schedulingState).toBe('young');
    expect(res1.card.reviewCount).toBe(1);

    // Duplicate retry with same idempotencyKey must NOT double-increment reviewCount
    const dup1 = await deckService.submitReview({
      idempotencyKey: 'rev-1',
      deckId: deck.id,
      cardId: session.nextCard!.id,
      rating: 'good',
      revelationMode: 'manual',
      nowMs: t0 + 500,
    });
    expect(dup1.card.reviewCount).toBe(1);
    expect(dup1.reviewEvent.id).toBe(res1.reviewEvent.id);

    // Remaining new allowance today should now be 1
    session = await deckService.getPlaygroundSession(deck.id, t0 + 1000);
    expect(session.queue.counts.newIntroducedToday).toBe(1);
    expect(session.queue.counts.newAvailable).toBe(1);

    // Bury card #2 and suspend card #3
    await deckService.buryCard(allCards[1].id, t0 + 2000);
    await deckService.suspendCard(allCards[2].id, t0 + 2000);

    // Statistics must count all 480 cards across buckets with zero double-counting
    const stats = await deckService.computeDeckStatistics(deck.id, 30, t0 + 3000);
    expect(stats.today.newLearnedCount).toBe(1);
    expect(stats.today.reviewsCompletedCount).toBe(1);
    expect(stats.distribution.totalCards).toBe(480);

    const sumBuckets = ALL_CARD_BUCKETS.reduce(
      (acc, b) => acc + stats.distribution.buckets[b].count,
      0
    );
    expect(sumBuckets).toBe(480);
    expect(stats.distribution.buckets.young.count).toBe(1);
    expect(stats.distribution.buckets.buried.count).toBe(1);
    expect(stats.distribution.buckets.suspended.count).toBe(1);
    expect(stats.distribution.buckets.new.count).toBe(477);

    // After next day rollover (+24h), buried card automatically returns to 'new' bucket!
    const statsNextDay = await deckService.computeDeckStatistics(
      deck.id,
      30,
      t0 + 24 * 3600_000
    );
    expect(statsNextDay.distribution.buckets.buried.count).toBe(0);
    expect(statsNextDay.distribution.buckets.new.count).toBe(478);

    // Edit deck metadata (setting dailyNewLimit = 1 so today's planned share is already exhausted!)
    const edited = await deckService.updateDeck(deck.id, {
      title: 'ختمة الشاطبي المعدّلة',
      description: 'مراجعة يومية مركّزة',
      dailyNewLimit: 1,
    });
    expect(edited.title).toBe('ختمة الشاطبي المعدّلة');
    expect(edited.dailyNewLimit).toBe(1);

    // Planned study now has 0 cards left today (1 introduced === dailyNewLimit 1)
    const exhaustedPlanned = await deckService.getPlaygroundSession(deck.id, t0 + 4000);
    expect(exhaustedPlanned.nextCard).toBeNull();

    // Custom Study 1: extra_new (+3 new cards) STILL works even when planned share is 0!
    const customExtra = await deckService.getPlaygroundSession(deck.id, t0 + 5000, {
      mode: 'extra_new',
      extraNewCount: 3,
      sinceMs: t0 + 4500,
    });
    expect(customExtra.queue.counts.newAvailable).toBe(3);
    expect(customExtra.nextCard).not.toBeNull();

    // Custom Study 2: review_ahead (5 days ahead) pulls the card graded earlier today (due in ~1-3d)
    const customAhead = await deckService.getPlaygroundSession(deck.id, t0 + 5000, {
      mode: 'review_ahead',
      aheadDays: 5,
      sinceMs: t0 + 4500,
    });
    expect(customAhead.queue.counts.review).toBe(1);
    expect(customAhead.nextCard?.id).toBe(allCards[0].id);

    // Paginated & filtered cards table
    const page1 = await deckService.listDeckCardsPaginated({
      deckId: deck.id,
      page: 1,
      pageSize: 15,
      bucket: 'all',
      nowMs: t0 + 3000,
    });
    expect(page1.items).toHaveLength(15);
    expect(page1.totalAll).toBe(480);
    expect(page1.totalPages).toBe(32);
    expect(page1.bucketCounts.buried).toBe(1);

    // Unbury card #2 and verify buried count drops to 0 immediately
    await deckService.unburyCard(allCards[1].id, t0 + 3500);
    const afterUnbury = await deckService.listDeckCardsPaginated({
      deckId: deck.id,
      page: 1,
      pageSize: 15,
      bucket: 'buried',
      nowMs: t0 + 3600,
    });
    expect(afterUnbury.totalFiltered).toBe(0);

    // Examination spoiler guard
    const cardSet = new Set(['2:1', '2:2', '2:3']);
    const revealedSet = new Set(['2:1']);
    expect(
      canInspectAyahInSession({
        mode: 'examination',
        cardAyahKeys: cardSet,
        revealedAyahKeys: revealedSet,
        targetAyahKey: '2:1',
      })
    ).toBe(true);
    expect(
      canInspectAyahInSession({
        mode: 'examination',
        cardAyahKeys: cardSet,
        revealedAyahKeys: revealedSet,
        targetAyahKey: '2:2',
      })
    ).toBe(false);
    expect(
      canInspectAyahInSession({
        mode: 'examination',
        cardAyahKeys: cardSet,
        revealedAyahKeys: revealedSet,
        targetAyahKey: '1:7',
      })
    ).toBe(true);

    // Daily streak tracking across study days
    expect(await deckService.getGlobalDailyStreak(t0 + 4000)).toEqual({
      currentStreak: 1,
      studiedToday: true,
    });
    expect(await deckService.getGlobalDailyStreak(t0 + 24 * 3600_000)).toEqual({
      currentStreak: 1,
      studiedToday: false,
    });
    expect(await deckService.getGlobalDailyStreak(t0 + 48 * 3600_000)).toEqual({
      currentStreak: 0,
      studiedToday: false,
    });

    await deckService.submitReview({
      deckId: deck.id,
      cardId: allCards[3].id,
      rating: 'good',
      revelationMode: 'manual',
      idempotencyKey: 'day2-streak-check',
      nowMs: t0 + 24 * 3600_000 + 500,
    });
    expect(await deckService.getGlobalDailyStreak(t0 + 24 * 3600_000 + 1000)).toEqual({
      currentStreak: 2,
      studiedToday: true,
    });

    // Per-deck activity summary (lastReviewedAt, streakDays, studiedToday)
    const summaries = await deckService.listDecksWithSummaries(undefined, t0 + 24 * 3600_000 + 1000);
    expect(summaries[0].activity.lastReviewedAt).toBe(t0 + 24 * 3600_000 + 500);
    expect(summaries[0].activity.streakDays).toBe(2);
    expect(summaries[0].activity.studiedToday).toBe(true);

    // Single-deck export & import roundtrip preserves cards, FSRS state, and review history
    const bundle = await deckService.exportDeckBundle(deck.id);
    expect(bundle.schemaVersion).toBe('1.0');
    expect(bundle.cards).toHaveLength(480);
    expect(bundle.reviews.length).toBeGreaterThanOrEqual(2);
    expect(bundle.mushafHint?.slug).toBe('mushaf-ashathili-warsh');
    // Compactness check: redundant ayahItems & untouched card defaults are omitted
    expect(bundle.cards[10].contentRef.ayahItems).toBeUndefined();
    expect(bundle.cards[10].algorithmState).toBeUndefined();
    expect(JSON.stringify(bundle).length).toBeLessThan(260_000);

    // Compact 1-char key codec roundtrip & size reduction
    const compactEncoded = encodeDeckExportBundle(bundle);
    const compactJson = JSON.stringify(compactEncoded);
    const verboseJson = JSON.stringify(bundle);
    console.log(
      `Deck export size: verbose=${verboseJson.length}B, compact=${compactJson.length}B`
    );
    expect(compactEncoded.v).toBe(2);
    expect(compactJson.length).toBeLessThan(verboseJson.length * 0.75);
    expect(compactJson.length).toBeLessThan(150_000);
    const decoded = decodeDeckExportBundle(JSON.parse(compactJson));
    expect(encodeDeckExportBundle(decoded)).toEqual(compactEncoded);
    expect(decoded.cards[0]).toMatchObject(bundle.cards[0]);
    expect(decoded.reviews[0]).toMatchObject(bundle.reviews[0]);

    const imported = await deckService.importDeckBundle(JSON.parse(compactJson), {
      titleOverride: 'نسخة الطالب المستوردة',
    });
    expect(imported.deck.title).toBe('نسخة الطالب المستوردة');
    expect(imported.importedCardsCount).toBe(480);
    expect(imported.importedReviewsCount).toBe(bundle.reviews.length);

    const importedSummaries = await deckService.listDecksWithSummaries(
      undefined,
      t0 + 24 * 3600_000 + 1000
    );
    const importedSummary = importedSummaries.find((s) => s.deck.id === imported.deck.id);
    expect(importedSummary?.progress.learnedCards).toBe(summaries[0].progress.learnedCards);
    expect(importedSummary?.activity.streakDays).toBe(2);
  });
});
