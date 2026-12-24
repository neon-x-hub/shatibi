import '../domain/common/errors.dart';
import '../domain/common/time.dart';
import '../domain/deck/entities.dart';
import '../domain/scheduling/types.dart';
import '../domain/storage/provider.dart';
import '../infrastructure/quran/unified_partitioner.dart';
import 'deck_export_codec.dart';

class DeckSummaryItem {
  final Deck deck;
  final MushafRecord? mushaf;
  final List<TagRecord> tags;
  final DueQueueCounts dueCounts;
  final Map<String, int> stateBreakdown;
  final int? lastReviewedAt;
  final bool studiedToday;

  const DeckSummaryItem({
    required this.deck,
    required this.mushaf,
    required this.tags,
    required this.dueCounts,
    required this.stateBreakdown,
    this.lastReviewedAt,
    required this.studiedToday,
  });
}

enum CustomStudyMode {
  planned('planned', 'الجدول اليومي'),
  extraNew('extra_new', 'زيادة الجُدد'),
  reviewAhead('review_ahead', 'مراجعة استباقية'),
  lapsed('lapsed', 'البطاقات المتعثّرة'),
  hizbCram('hizb_cram', 'تسميع نطاق أحزاب');

  final String wire;
  final String labelAr;
  const CustomStudyMode(this.wire, this.labelAr);
}

class DeckApplicationService {
  final DeckRepository _deckRepo;
  final CardRepository _cardRepo;
  final ReviewRepository _reviewRepo;
  final MushafRepository _mushafRepo;
  final TagRepository _tagRepo;
  final UserSettingsRepository _settingsRepo;
  final UnifiedQuranPartitioner _partitioner;
  final SchedulingEngine _schedulingEngine;

  DeckApplicationService({
    required DeckRepository deckRepo,
    required CardRepository cardRepo,
    required ReviewRepository reviewRepo,
    required MushafRepository mushafRepo,
    required TagRepository tagRepo,
    required UserSettingsRepository settingsRepo,
    required UnifiedQuranPartitioner partitioner,
    required SchedulingEngine schedulingEngine,
  })  : _deckRepo = deckRepo,
        _cardRepo = cardRepo,
        _reviewRepo = reviewRepo,
        _mushafRepo = mushafRepo,
        _tagRepo = tagRepo,
        _settingsRepo = settingsRepo,
        _partitioner = partitioner,
        _schedulingEngine = schedulingEngine;

  Future<StudyDayPolicy> getDayPolicy() async {
    final s = await _settingsRepo.get();
    return StudyDayPolicy(
        timezone: s.timezone, rolloverHour: s.dayRolloverHour);
  }

  Future<({int cardCount, String? firstLabel, String? lastLabel})>
      previewPartitions({
    required String mushafId,
    required PartitionConfig config,
  }) async {
    final mushaf = await _mushafRepo.findById(mushafId);
    if (mushaf == null) throw NotFoundError('Mushaf', mushafId);

    final seeds = await _partitioner.generatePartitions(
      riwayah: mushaf.riwayah,
      numberingScheme: mushaf.numberingScheme,
      config: config,
      mushafSlug: mushaf.slug,
      mushafPageCount: mushaf.pageCount,
    );

    return (
      cardCount: seeds.length,
      firstLabel: seeds.isNotEmpty
          ? (seeds.first.contentRef.meta?.labelAr ?? seeds.first.ordinalLabel)
          : null,
      lastLabel: seeds.isNotEmpty
          ? (seeds.last.contentRef.meta?.labelAr ?? seeds.last.ordinalLabel)
          : null,
    );
  }

  Future<Deck> createDeck({
    required String title,
    String? description,
    String category = 'quran',
    required String mushafId,
    required PartitionConfig config,
    required int dailyNewLimit,
    List<String> tagIds = const [],
  }) async {
    final cleanTitle = title.trim();
    if (cleanTitle.isEmpty) {
      throw const ValidationError(
          'INVALID_DECK_TITLE', 'عنوان الورد لا يمكن أن يكون فارغاً.');
    }
    if (dailyNewLimit < 0 || dailyNewLimit > 480) {
      throw const ValidationError('INVALID_DAILY_NEW_LIMIT',
          'الحد اليومي للبطاقات الجديدة يجب أن يكون بين ٠ و ٤٨٠.');
    }

    final mushaf = await _mushafRepo.findById(mushafId);
    if (mushaf == null) throw NotFoundError('Mushaf', mushafId);

    final seeds = await _partitioner.generatePartitions(
      riwayah: mushaf.riwayah,
      numberingScheme: mushaf.numberingScheme,
      config: config,
      mushafSlug: mushaf.slug,
      mushafPageCount: mushaf.pageCount,
    );

    final deck = await _deckRepo.create(
      Deck(
        id: '',
        title: cleanTitle,
        description: description?.trim(),
        category: category,
        mushafId: mushaf.id,
        partitioningStrategy: config.strategy,
        partitioningConfig: config,
        dailyNewLimit: dailyNewLimit,
        tagIds: tagIds,
        totalCards: seeds.length,
        createdAt: 0,
        updatedAt: 0,
      ),
    );

    final initialAlgo = _schedulingEngine.createInitialAlgorithmState();
    await _cardRepo.bulkCreate(
      seeds
          .map(
            (s) => CardRecord(
              id: '',
              deckId: deck.id,
              partitionIndex: s.partitionIndex,
              ordinalLabel: s.ordinalLabel,
              contentRef: s.contentRef,
              schedulingState: 'new',
              intervalDays: 0,
              reviewCount: 0,
              lapseCount: 0,
              algorithmState: initialAlgo,
              createdAt: 0,
              updatedAt: 0,
            ),
          )
          .toList(),
    );

    return deck;
  }

  Future<bool> deleteDeck(String deckId) async {
    final existing = await _deckRepo.findById(deckId);
    if (existing == null) return false;
    await _cardRepo.deleteByDeckId(deckId);
    await _reviewRepo.deleteByDeckId(deckId);
    return _deckRepo.delete(deckId);
  }

  Future<Deck?> updateDeck({
    required String deckId,
    String? title,
    String? description,
    int? dailyNewLimit,
    List<String>? tagIds,
  }) async {
    final existing = await _deckRepo.findById(deckId);
    if (existing == null) return null;
    return _deckRepo.update(
      Deck(
        id: existing.id,
        title: title?.trim() ?? existing.title,
        description: description?.trim() ?? existing.description,
        category: existing.category,
        mushafId: existing.mushafId,
        partitioningStrategy: existing.partitioningStrategy,
        partitioningConfig: existing.partitioningConfig,
        dailyNewLimit: dailyNewLimit ?? existing.dailyNewLimit,
        tagIds: tagIds ?? existing.tagIds,
        totalCards: existing.totalCards,
        createdAt: existing.createdAt,
        updatedAt: existing.updatedAt,
      ),
    );
  }

  Future<List<DeckSummaryItem>> listDecksWithSummaries({int? nowMs}) async {
    final now = nowMs ?? DateTime.now().millisecondsSinceEpoch;
    final dayPolicy = await getDayPolicy();
    final todayKey = toStudyDayKey(now, dayPolicy);

    final decks = await _deckRepo.findAll();
    final mushafs = await _mushafRepo.findAll();
    final allTags = await _tagRepo.findAll();
    final mushafMap = {for (final m in mushafs) m.id: m};
    final tagMap = {for (final t in allTags) t.id: t};

    final items = <DeckSummaryItem>[];
    for (final deck in decks) {
      final cards = await _cardRepo.findByDeckId(deck.id);
      final todayEvents = await _reviewRepo.findByStudyDay(deck.id, todayKey);
      final allEvents = await _reviewRepo.findByDeckId(deck.id);

      final queue = _schedulingEngine.buildDueQueue(
        allDeckCards: cards,
        todayEvents: todayEvents,
        dailyNewLimit: deck.dailyNewLimit,
        nowMs: now,
        dayPolicy: dayPolicy,
      );

      final breakdown = <String, int>{
        'new': 0,
        'learning': 0,
        'relearning': 0,
        'young': 0,
        'mature': 0,
        'suspended': 0,
        'buried': 0,
      };

      for (final c in cards) {
        if (c.suspendedAt != null) {
          breakdown['suspended'] = (breakdown['suspended'] ?? 0) + 1;
        } else if (c.buriedUntil != null && c.buriedUntil! > now) {
          breakdown['buried'] = (breakdown['buried'] ?? 0) + 1;
        } else {
          breakdown[c.schedulingState] =
              (breakdown[c.schedulingState] ?? 0) + 1;
        }
      }

      final lastRev = allEvents.isNotEmpty ? allEvents.last.reviewedAt : null;
      items.add(
        DeckSummaryItem(
          deck: deck,
          mushaf: mushafMap[deck.mushafId],
          tags: deck.tagIds
              .map((id) => tagMap[id])
              .whereType<TagRecord>()
              .toList(),
          dueCounts: queue.counts,
          stateBreakdown: breakdown,
          lastReviewedAt: lastRev,
          studiedToday: todayEvents.isNotEmpty,
        ),
      );
    }
    return items;
  }

  Future<
      ({
        Deck deck,
        MushafRecord mushaf,
        DueQueueSummary queue,
        CardRecord? nextCard,
        Map<ReviewRating, RatingPreview>? ratingPreviews,
      })> getNextSession({
    required String deckId,
    CustomStudyMode mode = CustomStudyMode.planned,
    int? extraNew,
    int? aheadDays,
    int? fromHizb,
    int? toHizb,
    int? nowMs,
  }) async {
    final now = nowMs ?? DateTime.now().millisecondsSinceEpoch;
    final deck = await _deckRepo.findById(deckId);
    if (deck == null) throw NotFoundError('Deck', deckId);
    final mushaf = await _mushafRepo.findById(deck.mushafId);
    if (mushaf == null) throw NotFoundError('Mushaf', deck.mushafId);

    final dayPolicy = await getDayPolicy();
    final todayKey = toStudyDayKey(now, dayPolicy);
    final cards = await _cardRepo.findByDeckId(deck.id);
    final todayEvents = await _reviewRepo.findByStudyDay(deck.id, todayKey);

    final effectiveNewLimit = mode == CustomStudyMode.extraNew
        ? deck.dailyNewLimit + (extraNew ?? 5)
        : deck.dailyNewLimit;

    final queue = _schedulingEngine.buildDueQueue(
      allDeckCards: cards,
      todayEvents: todayEvents,
      dailyNewLimit: effectiveNewLimit,
      nowMs: now,
      dayPolicy: dayPolicy,
    );

    CardRecord? nextCard;
    if (mode == CustomStudyMode.lapsed) {
      final lapsed = cards
          .where((c) =>
              c.suspendedAt == null &&
              (c.buriedUntil == null || c.buriedUntil! <= now) &&
              (c.lapseCount > 0 || c.schedulingState == 'relearning'))
          .toList()
        ..sort((a, b) => b.lapseCount.compareTo(a.lapseCount));
      nextCard = lapsed.isNotEmpty ? lapsed.first : null;
    } else if (mode == CustomStudyMode.reviewAhead) {
      final horizon = now + (aheadDays ?? 3) * 86400000;
      final ahead = cards
          .where((c) =>
              c.suspendedAt == null &&
              (c.buriedUntil == null || c.buriedUntil! <= now) &&
              c.dueAt != null &&
              c.dueAt! <= horizon)
          .toList()
        ..sort((a, b) => (a.dueAt ?? 0).compareTo(b.dueAt ?? 0));
      nextCard = ahead.isNotEmpty ? ahead.first : null;
    } else if (mode == CustomStudyMode.hizbCram) {
      final fh = fromHizb ?? 1;
      final th = toHizb ?? 60;
      final matching = cards.where((c) {
        if (c.suspendedAt != null) return false;
        final h = c.contentRef.meta?.hizb;
        return h == null || (h >= fh && h <= th);
      }).toList();
      nextCard = matching.isNotEmpty ? matching.first : null;
    } else {
      if (queue.learningDue.isNotEmpty) {
        nextCard = queue.learningDue.first;
      } else if (queue.reviewDue.isNotEmpty) {
        nextCard = queue.reviewDue.first;
      } else if (queue.newAvailable.isNotEmpty) {
        nextCard = queue.newAvailable.first;
      }
    }

    final previews = nextCard != null
        ? _schedulingEngine.previewRatings(nextCard, now, dayPolicy)
        : null;

    return (
      deck: deck,
      mushaf: mushaf,
      queue: queue,
      nextCard: nextCard,
      ratingPreviews: previews,
    );
  }

  Future<({CardRecord card, ReviewEvent event, bool deduplicated})> gradeCard({
    required String deckId,
    required String cardId,
    required ReviewRating rating,
    required String idempotencyKey,
    String revelationMode = 'manual',
    int? durationMs,
    int? nowMs,
  }) async {
    final existingEvent =
        await _reviewRepo.findByIdempotencyKey(deckId, idempotencyKey);
    if (existingEvent != null) {
      final card = await _cardRepo.findById(existingEvent.cardId);
      if (card != null) {
        return (card: card, event: existingEvent, deduplicated: true);
      }
    }

    final card = await _cardRepo.findById(cardId);
    if (card == null || card.deckId != deckId) {
      throw NotFoundError('Card', cardId);
    }

    final now = nowMs ?? DateTime.now().millisecondsSinceEpoch;
    final dayPolicy = await getDayPolicy();
    final output = _schedulingEngine.gradeCard(
      card: card,
      rating: rating,
      nowMs: now,
      dayPolicy: dayPolicy,
      idempotencyKey: idempotencyKey,
      revelationMode: revelationMode,
      durationMs: durationMs,
    );

    await _cardRepo.update(output.updatedCard);
    final savedEvent = await _reviewRepo.create(output.reviewEvent);

    return (card: output.updatedCard, event: savedEvent, deduplicated: false);
  }

  Future<CardRecord> suspendCard(String cardId, {bool suspend = true}) async {
    final card = await _cardRepo.findById(cardId);
    if (card == null) throw NotFoundError('Card', cardId);
    final now = DateTime.now().millisecondsSinceEpoch;
    final next = suspend
        ? card.copyWith(suspendedAt: now, updatedAt: now)
        : card.copyWith(clearSuspendedAt: true, updatedAt: now);
    await _cardRepo.update(next);
    return next;
  }

  Future<CardRecord> buryCard(String cardId) async {
    final card = await _cardRepo.findById(cardId);
    if (card == null) throw NotFoundError('Card', cardId);
    final now = DateTime.now().millisecondsSinceEpoch;
    final bounds = computeStudyDayBounds(now, await getDayPolicy());
    final next =
        card.copyWith(buriedUntil: bounds.nextRolloverMs, updatedAt: now);
    await _cardRepo.update(next);
    return next;
  }

  Future<({int currentStreak, bool studiedToday})> getGlobalDailyStreak(
      {int? nowMs}) async {
    final now = nowMs ?? DateTime.now().millisecondsSinceEpoch;
    final dayPolicy = await getDayPolicy();
    final todayKey = toStudyDayKey(now, dayPolicy);

    final decks = await _deckRepo.findAll();
    final activeDays = <String>{};
    for (final d in decks) {
      final events = await _reviewRepo.findByDeckId(d.id);
      for (final e in events) {
        activeDays.add(e.studyDayKey);
      }
    }

    final studiedToday = activeDays.contains(todayKey);
    var streak = 0;
    var cursor = studiedToday ? todayKey : addCalendarDays(todayKey, -1);
    while (activeDays.contains(cursor)) {
      streak++;
      cursor = addCalendarDays(cursor, -1);
    }
    return (currentStreak: streak, studiedToday: studiedToday);
  }

  Future<DeckExportBundle> exportDeckBundle(String deckId) async {
    final deck = await _deckRepo.findById(deckId);
    if (deck == null) throw NotFoundError('Deck', deckId);
    final mushaf = await _mushafRepo.findById(deck.mushafId);
    final cards = await _cardRepo.findByDeckId(deck.id);
    final reviews = await _reviewRepo.findByDeckId(deck.id);
    final tags = await _tagRepo.findByIds(deck.tagIds);

    final idxByCardId = {for (final c in cards) c.id: c.partitionIndex};
    return DeckExportBundle(
      exportedAt: DateTime.now().millisecondsSinceEpoch,
      title: deck.title,
      description: deck.description,
      category: deck.category,
      partitioningStrategy: deck.partitioningStrategy,
      partitioningConfig: deck.partitioningConfig,
      dailyNewLimit: deck.dailyNewLimit,
      mushafHint: mushaf != null
          ? (
              slug: mushaf.slug,
              title: mushaf.title,
              riwayah: mushaf.riwayah,
              numberingScheme: mushaf.numberingScheme,
              pageCount: mushaf.pageCount,
            )
          : null,
      tags: tags.map((t) => (name: t.name, color: t.color)).toList(),
      cards: cards,
      reviews: reviews
          .map((ev) => (
                cardPartitionIndex: idxByCardId[ev.cardId] ?? 0,
                event: ev,
              ))
          .toList(),
    );
  }

  Future<Deck> importDeckBundle(
    DeckExportBundle bundle, {
    String? targetMushafId,
    bool preserveSchedulingState = true,
  }) async {
    final mushafs = await _mushafRepo.findAll();
    MushafRecord? targetMushaf;
    if (targetMushafId != null) {
      targetMushaf = await _mushafRepo.findById(targetMushafId);
    }
    targetMushaf ??= bundle.mushafHint != null
        ? await _mushafRepo.findBySlug(bundle.mushafHint!.slug)
        : null;
    targetMushaf ??= mushafs.isNotEmpty ? mushafs.first : null;
    if (targetMushaf == null) {
      throw const ValidationError(
          'NO_MUSHAF_AVAILABLE', 'لا يوجد مصحف متاح لاستيراد الورد عليه.');
    }

    final tagIds = <String>[];
    for (final t in bundle.tags) {
      final created = await _tagRepo.create(name: t.name, color: t.color);
      tagIds.add(created.id);
    }

    final deck = await _deckRepo.create(
      Deck(
        id: '',
        title: bundle.title,
        description: bundle.description,
        category: bundle.category,
        mushafId: targetMushaf.id,
        partitioningStrategy: bundle.partitioningStrategy,
        partitioningConfig: bundle.partitioningConfig,
        dailyNewLimit: bundle.dailyNewLimit,
        tagIds: tagIds,
        totalCards: bundle.cards.length,
        createdAt: 0,
        updatedAt: 0,
      ),
    );

    final initialAlgo = _schedulingEngine.createInitialAlgorithmState();
    final createdCards = await _cardRepo.bulkCreate(
      bundle.cards
          .map(
            (c) => CardRecord(
              id: '',
              deckId: deck.id,
              partitionIndex: c.partitionIndex,
              ordinalLabel: c.ordinalLabel,
              contentRef: c.contentRef,
              schedulingState:
                  preserveSchedulingState ? c.schedulingState : 'new',
              dueAt: preserveSchedulingState ? c.dueAt : null,
              lastReviewedAt: preserveSchedulingState ? c.lastReviewedAt : null,
              intervalDays: preserveSchedulingState ? c.intervalDays : 0,
              reviewCount: preserveSchedulingState ? c.reviewCount : 0,
              lapseCount: preserveSchedulingState ? c.lapseCount : 0,
              algorithmState:
                  preserveSchedulingState ? c.algorithmState : initialAlgo,
              suspendedAt: preserveSchedulingState ? c.suspendedAt : null,
              buriedUntil: preserveSchedulingState ? c.buriedUntil : null,
              createdAt: 0,
              updatedAt: 0,
            ),
          )
          .toList(),
    );

    if (preserveSchedulingState && bundle.reviews.isNotEmpty) {
      final cardIdByIndex = {
        for (final c in createdCards) c.partitionIndex: c.id
      };
      final events = <ReviewEvent>[];
      for (final r in bundle.reviews) {
        final cid = cardIdByIndex[r.cardPartitionIndex];
        if (cid == null) continue;
        final ev = r.event;
        events.add(
          ReviewEvent(
            id: '',
            idempotencyKey: ev.idempotencyKey,
            cardId: cid,
            deckId: deck.id,
            rating: ev.rating,
            reviewedAt: ev.reviewedAt,
            studyDayKey: ev.studyDayKey,
            durationMs: ev.durationMs,
            revelationMode: ev.revelationMode,
            previousState: ev.previousState,
            resultingState: ev.resultingState,
            previousIntervalDays: ev.previousIntervalDays,
            nextIntervalDays: ev.nextIntervalDays,
            previousDueAt: ev.previousDueAt,
            nextDueAt: ev.nextDueAt,
            schedulingEngineId: ev.schedulingEngineId,
          ),
        );
      }
      await _reviewRepo.bulkCreate(events);
    }

    return deck;
  }

  Future<
      ({
        int totalCards,
        int reviewedCards,
        int totalReviews,
        double retentionRatePct,
        Map<String, int> stateCounts,
        Map<String, int> ratingCounts,
        List<({String dayKey, int count})> dailyActivity,
      })> getDeckStats(String deckId) async {
    final deck = await _deckRepo.findById(deckId);
    if (deck == null) throw NotFoundError('Deck', deckId);
    final cards = await _cardRepo.findByDeckId(deckId);
    final events = await _reviewRepo.findByDeckId(deckId);

    final stateCounts = <String, int>{
      'new': 0,
      'learning': 0,
      'relearning': 0,
      'young': 0,
      'mature': 0,
      'suspended': 0,
    };
    var reviewedCards = 0;
    for (final c in cards) {
      if (c.reviewCount > 0) reviewedCards++;
      if (c.suspendedAt != null) {
        stateCounts['suspended'] = (stateCounts['suspended'] ?? 0) + 1;
      } else {
        stateCounts[c.schedulingState] =
            (stateCounts[c.schedulingState] ?? 0) + 1;
      }
    }

    final ratingCounts = <String, int>{
      'again': 0,
      'hard': 0,
      'good': 0,
      'easy': 0,
    };
    final dayCounts = <String, int>{};
    var passed = 0;
    for (final ev in events) {
      ratingCounts[ev.rating.wire] = (ratingCounts[ev.rating.wire] ?? 0) + 1;
      if (ev.rating != ReviewRating.again) passed++;
      dayCounts[ev.studyDayKey] = (dayCounts[ev.studyDayKey] ?? 0) + 1;
    }

    final retention = events.isNotEmpty
        ? ((passed / events.length) * 1000).round() / 10.0
        : 0.0;
    final sortedDays = dayCounts.keys.toList()..sort();
    final recentDays = sortedDays.length > 14
        ? sortedDays.sublist(sortedDays.length - 14)
        : sortedDays;

    return (
      totalCards: cards.length,
      reviewedCards: reviewedCards,
      totalReviews: events.length,
      retentionRatePct: retention,
      stateCounts: stateCounts,
      ratingCounts: ratingCounts,
      dailyActivity: [
        for (final k in recentDays) (dayKey: k, count: dayCounts[k] ?? 0),
      ],
    );
  }

  Future<
      ({
        String studyDayKey,
        int todayNewLearnedCount,
        int todayReviewsCount,
        int todayStudyDurationMs,
        int totalCards,
        int reviewedCards,
        int totalReviews,
        double retentionRatePct,
        Map<String, int> bucketCounts,
        Map<String, double> bucketPercentages,
        List<
            ({
              String dateKey,
              int dueCount,
              int overdueBacklogCount
            })> futureDue,
        List<
            ({
              String dateKey,
              int reviewCount,
              int intensityLevel
            })> activityCalendar,
      })> getDetailedDeckStats(
    String deckId, {
    int forecastDays = 30,
    int? nowMs,
  }) async {
    final now = nowMs ?? DateTime.now().millisecondsSinceEpoch;
    final deck = await _deckRepo.findById(deckId);
    if (deck == null) throw NotFoundError('Deck', deckId);

    final dayPolicy = await getDayPolicy();
    final bounds = computeStudyDayBounds(now, dayPolicy);
    final cards = await _cardRepo.findByDeckId(deckId);
    final allEvents = await _reviewRepo.findByDeckId(deckId);

    // 1. Today KPIs
    final todayEvents =
        allEvents.where((e) => e.studyDayKey == bounds.studyDayKey).toList();
    final newLearnedTodaySet = todayEvents
        .where((e) => e.previousState == 'new')
        .map((e) => e.cardId)
        .toSet();
    final totalStudyDurationMs =
        todayEvents.fold<int>(0, (acc, e) => acc + (e.durationMs ?? 0));

    // 2. Future Due forecast
    final dueByDate = <String, int>{};
    var overdueBacklogCount = 0;
    for (final c in cards) {
      if (c.suspendedAt != null || c.dueAt == null) continue;
      if (c.dueAt! < bounds.startMs) {
        overdueBacklogCount++;
        dueByDate[bounds.studyDayKey] =
            (dueByDate[bounds.studyDayKey] ?? 0) + 1;
      } else {
        final key = toStudyDayKey(c.dueAt!, dayPolicy);
        dueByDate[key] = (dueByDate[key] ?? 0) + 1;
      }
    }
    final futureDue = [
      for (int d = 0; d < forecastDays; d++)
        () {
          final dateKey = addCalendarDays(bounds.studyDayKey, d);
          return (
            dateKey: dateKey,
            dueCount: dueByDate[dateKey] ?? 0,
            overdueBacklogCount: d == 0 ? overdueBacklogCount : 0,
          );
        }(),
    ];

    // 3. 365-day activity heatmap
    final eventsByDay = <String, int>{};
    var passed = 0;
    for (final ev in allEvents) {
      eventsByDay[ev.studyDayKey] = (eventsByDay[ev.studyDayKey] ?? 0) + 1;
      if (ev.rating != ReviewRating.again) passed++;
    }
    final activityCalendar = [
      for (int d = -364; d <= 0; d++)
        () {
          final dateKey = addCalendarDays(bounds.studyDayKey, d);
          final cnt = eventsByDay[dateKey] ?? 0;
          final level = cnt >= 16
              ? 4
              : cnt >= 9
                  ? 3
                  : cnt >= 4
                      ? 2
                      : cnt >= 1
                          ? 1
                          : 0;
          return (
            dateKey: dateKey,
            reviewCount: cnt,
            intensityLevel: level,
          );
        }(),
    ];

    // 4. 7-bucket distribution
    final bucketCounts = <String, int>{
      'new': 0,
      'learning': 0,
      'relearning': 0,
      'young': 0,
      'mature': 0,
      'suspended': 0,
      'buried': 0,
    };
    var reviewedCards = 0;
    for (final c in cards) {
      if (c.reviewCount > 0) reviewedCards++;
      if (c.suspendedAt != null) {
        bucketCounts['suspended'] = (bucketCounts['suspended'] ?? 0) + 1;
      } else if (c.buriedUntil != null && c.buriedUntil! > now) {
        bucketCounts['buried'] = (bucketCounts['buried'] ?? 0) + 1;
      } else {
        final key = bucketCounts.containsKey(c.schedulingState)
            ? c.schedulingState
            : 'new';
        bucketCounts[key] = (bucketCounts[key] ?? 0) + 1;
      }
    }
    final total = cards.length;
    final bucketPercentages = {
      for (final e in bucketCounts.entries)
        e.key: total > 0 ? ((e.value / total) * 10000).round() / 100.0 : 0.0,
    };
    final retention = allEvents.isNotEmpty
        ? ((passed / allEvents.length) * 1000).round() / 10.0
        : 0.0;

    return (
      studyDayKey: bounds.studyDayKey,
      todayNewLearnedCount: newLearnedTodaySet.length,
      todayReviewsCount: todayEvents.length,
      todayStudyDurationMs: totalStudyDurationMs,
      totalCards: total,
      reviewedCards: reviewedCards,
      totalReviews: allEvents.length,
      retentionRatePct: retention,
      bucketCounts: bucketCounts,
      bucketPercentages: bucketPercentages,
      futureDue: futureDue,
      activityCalendar: activityCalendar,
    );
  }
}
