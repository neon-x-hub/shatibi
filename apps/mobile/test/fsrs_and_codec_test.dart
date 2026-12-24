import 'package:flutter_test/flutter_test.dart';
import 'package:shatibi_mobile/application/deck_export_codec.dart';
import 'package:shatibi_mobile/domain/common/time.dart';
import 'package:shatibi_mobile/domain/deck/entities.dart';
import 'package:shatibi_mobile/domain/notifications/types.dart';
import 'package:shatibi_mobile/domain/quran/types.dart';
import 'package:shatibi_mobile/domain/scheduling/types.dart';
import 'package:shatibi_mobile/infrastructure/scheduling/fsrs_engine.dart';

void main() {
  group('FSRS-5 scheduling engine', () {
    final engine = FsrsSchedulingEngine();
    const policy = StudyDayPolicy(timezone: 'UTC', rolloverHour: 4);

    CardRecord makeNewCard() {
      const now = 1700000000000;
      return CardRecord(
        id: 'card-1',
        deckId: 'deck-1',
        partitionIndex: 0,
        ordinalLabel: 'الثمن 1',
        contentRef: const QuranRangeRef(
          scheme: AyahNumberingScheme.kufi,
          start: PartitionBoundaryPoint(surah: 1, ayah: 1),
          end: PartitionBoundaryPoint(surah: 2, ayah: 5),
        ),
        schedulingState: 'new',
        intervalDays: 0,
        reviewCount: 0,
        lapseCount: 0,
        algorithmState: engine.createInitialAlgorithmState(),
        createdAt: now,
        updatedAt: now,
      );
    }

    test('again moves new card to learning with 0 interval', () {
      final card = makeNewCard();
      const now = 1700000000000;
      final out = engine.gradeCard(
        card: card,
        rating: ReviewRating.again,
        nowMs: now,
        dayPolicy: policy,
        revelationMode: 'manual',
        idempotencyKey: 'k1',
      );
      expect(out.updatedCard.schedulingState, 'learning');
      expect(out.updatedCard.intervalDays, 0);
      expect(out.reviewEvent.previousState, 'new');
      expect(out.reviewEvent.resultingState, 'learning');
      expect(out.reviewEvent.studyDayKey, toStudyDayKey(now, policy));
    });

    test('good graduates new card and progresses to mature across reviews', () {
      var card = makeNewCard();
      var now = 1700000000000;

      final previews = engine.previewRatings(card, now, policy);
      expect(previews.length, 4);

      final g1 = engine.gradeCard(
        card: card,
        rating: ReviewRating.good,
        nowMs: now,
        dayPolicy: policy,
        revelationMode: 'manual',
        idempotencyKey: 'g1',
      );
      expect(g1.updatedCard.schedulingState, 'young');
      expect(g1.updatedCard.intervalDays, greaterThanOrEqualTo(1));

      card = g1.updatedCard;
      for (int step = 0; step < 3; step++) {
        now += (card.intervalDays + 1) * 86400000;
        final res = engine.gradeCard(
          card: card,
          rating: ReviewRating.easy,
          nowMs: now,
          dayPolicy: policy,
          revelationMode: 'auto',
          idempotencyKey: 'easy-$step',
        );
        card = res.updatedCard;
      }
      expect(card.schedulingState, 'mature');
      expect(card.intervalDays, greaterThanOrEqualTo(21));

      now += 10 * 86400000;
      final lapse = engine.gradeCard(
        card: card,
        rating: ReviewRating.again,
        nowMs: now,
        dayPolicy: policy,
        revelationMode: 'manual',
        idempotencyKey: 'lapse',
      );
      expect(lapse.updatedCard.schedulingState, 'relearning');
      expect(lapse.updatedCard.lapseCount, 1);
    });
  });

  group('Deck export v2 codec roundtrip', () {
    test(
        'encodes and decodes deck bundle preserving cards, portions, and reviews',
        () {
      const card = CardRecord(
        id: 'c1',
        deckId: 'd1',
        partitionIndex: 0,
        ordinalLabel: 'الثمن 1',
        contentRef: QuranRangeRef(
          scheme: AyahNumberingScheme.madaniAkhir,
          start: PartitionBoundaryPoint(
              surah: 2,
              ayah: 1,
              anchor: 'from_thumun_marker',
              snippetAr: 'الم'),
          end: PartitionBoundaryPoint(
              surah: 2, ayah: 10, anchor: 'until_thumun_marker'),
          ayahItems: [
            QuranRangeAyahItem(
                surah: 2, ayah: 1, portion: AyahPortion.secondPart),
            QuranRangeAyahItem(surah: 2, ayah: 2, portion: AyahPortion.full),
          ],
          meta: QuranRangeMeta(
            juz: 1,
            hizb: 1,
            thumunInHizb: 1,
            globalThumun: 1,
            startPage: 2,
            endPage: 3,
            ayahCount: 2,
            labelAr: 'الم',
          ),
        ),
        schedulingState: 'young',
        dueAt: 1700086400000,
        lastReviewedAt: 1700000000000,
        intervalDays: 3,
        reviewCount: 2,
        lapseCount: 0,
        algorithmState: {
          'engineId': 'fsrs-v5',
          'stability': 3.173,
          'difficulty': 5.2,
        },
        createdAt: 1699900000000,
        updatedAt: 1700000000000,
      );

      const rev = ReviewEvent(
        id: 'r1',
        idempotencyKey: 'idem-1',
        cardId: 'c1',
        deckId: 'd1',
        rating: ReviewRating.good,
        reviewedAt: 1700000000000,
        studyDayKey: '2023-11-14',
        durationMs: 12500,
        revelationMode: 'manual',
        previousState: 'new',
        resultingState: 'young',
        previousIntervalDays: 0,
        nextIntervalDays: 3,
        nextDueAt: 1700086400000,
        schedulingEngineId: 'fsrs-v5',
      );

      const bundle = DeckExportBundle(
        exportedAt: 1700000001000,
        title: 'حزب الفاتحة والبقرة',
        description: 'ورد يومي',
        partitioningStrategy: PartitionStrategyId.thumun,
        partitioningConfig: PartitionConfig(
          strategy: PartitionStrategyId.thumun,
          unit: DivisionUnit.thumun,
          fromGlobalThumun: 1,
          toGlobalThumun: 8,
        ),
        dailyNewLimit: 2,
        mushafHint: (
          slug: 'mushaf-mohammadi-warsh',
          title: 'المصحف المحمدي',
          riwayah: QiraahRiwayah.warshAzraq,
          numberingScheme: AyahNumberingScheme.madaniAkhir,
          pageCount: 638,
        ),
        tags: [(name: 'ورش', color: 'emerald')],
        cards: [card],
        reviews: [(cardPartitionIndex: 0, event: rev)],
      );

      final encoded = encodeDeckExportBundle(bundle);
      expect(encoded['v'], 2);

      final decoded = decodeDeckExportBundle(encoded);
      expect(decoded.title, bundle.title);
      expect(decoded.mushafHint?.slug, 'mushaf-mohammadi-warsh');
      expect(decoded.tags.first.name, 'ورش');
      expect(decoded.cards.length, 1);
      expect(decoded.cards.first.contentRef.scheme,
          AyahNumberingScheme.madaniAkhir);
      expect(decoded.cards.first.contentRef.ayahItems?.first.portion,
          AyahPortion.secondPart);
      expect(decoded.cards.first.schedulingState, 'young');
      expect(decoded.reviews.length, 1);
      expect(decoded.reviews.first.event.rating, ReviewRating.good);
      expect(decoded.reviews.first.event.durationMs, 12500);
    });
  });

  group('Notifications semver filtering', () {
    test('filters expired, wrong target, and out-of-range versions', () {
      const feed = NotificationsFeed(
        schemaVersion: 1,
        generatedAt: '2026-12-24T00:00:00Z',
        notifications: [
          NotificationItem(
            id: 'n-mobile',
            kind: 'release',
            severity: 'info',
            targets: ['mobile'],
            title: {'ar': 'تحديث الجوال'},
            body: {'ar': 'نسخة أولى'},
            publishedAt: '2026-12-20T00:00:00Z',
            versionRange: NotificationVersionRange(gte: '0.1.0', lte: '0.2.0'),
          ),
          NotificationItem(
            id: 'n-web-only',
            kind: 'release',
            severity: 'info',
            targets: ['web'],
            title: {'ar': 'للويب فقط'},
            body: {'ar': '...'},
            publishedAt: '2026-12-21T00:00:00Z',
          ),
          NotificationItem(
            id: 'n-all-expired',
            kind: 'announcement',
            severity: 'important',
            targets: ['all'],
            title: {'ar': 'منتهٍ'},
            body: {'ar': '...'},
            publishedAt: '2026-12-01T00:00:00Z',
            expiresAt: '2026-12-10T00:00:00Z',
          ),
        ],
      );

      final result = filterRelevantNotifications(
        feed,
        target: 'mobile',
        currentVersion: '0.1.0',
        now: DateTime.utc(2026, 12, 24),
      );
      expect(result.map((e) => e.id).toList(), ['n-mobile']);
    });
  });
}
