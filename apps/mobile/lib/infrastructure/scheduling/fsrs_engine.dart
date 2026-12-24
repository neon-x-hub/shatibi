import 'dart:math' as math;
import '../../domain/common/time.dart';
import '../../domain/deck/entities.dart';
import '../../domain/scheduling/types.dart';

class FsrsSchedulingEngine implements SchedulingEngine {
  static const List<double> _w = [
    0.40255,
    1.18385,
    3.173,
    15.69105,
    7.1949,
    0.5345,
    1.4604,
    0.0046,
    1.54575,
    0.1192,
    1.01925,
    1.9395,
    0.11,
    0.29605,
    2.2698,
    0.2315,
    2.9898,
    0.51655,
    0.6621,
  ];

  static const double _decay = -0.5;
  static const double _factor = 19.0 / 81.0;
  static const double _requestRetention = 0.9;
  static const int _matureThresholdDays = 21;

  @override
  String get engineId => 'fsrs-v5';

  double _clampDifficulty(double d) =>
      ((d * 10000).round() / 10000.0).clamp(1.0, 10.0);

  double _clampStability(double s) {
    final rounded = (s * 10000).round() / 10000.0;
    return rounded < 0.1 ? 0.1 : rounded;
  }

  double _initStability(int g) => _clampStability(_w[g - 1]);

  double _initDifficulty(int g) =>
      _clampDifficulty(_w[4] - math.exp(_w[5] * (g - 1)) + 1.0);

  double _nextDifficulty(double d, int g) {
    final deltaD = -_w[6] * (g - 3);
    final dPrime = d + deltaD * ((10.0 - d) / 9.0);
    final meanReverted = _w[7] * _initDifficulty(4) + (1.0 - _w[7]) * dPrime;
    return _clampDifficulty(meanReverted);
  }

  double _retrievability(double elapsedDays, double stability) {
    if (stability <= 0 || elapsedDays <= 0) return 1.0;
    return math
        .pow(1.0 + (_factor * elapsedDays) / stability, _decay)
        .toDouble();
  }

  double _nextRecallStability(double d, double s, double r, int g) {
    final hardPenalty = g == 2 ? _w[15] : 1.0;
    final easyBonus = g == 4 ? _w[16] : 1.0;
    final inc = math.exp(_w[8]) *
        (11.0 - d) *
        math.pow(s, -_w[9]) *
        (math.exp((1.0 - r) * _w[10]) - 1.0) *
        hardPenalty *
        easyBonus;
    return _clampStability(s * (1.0 + inc));
  }

  double _nextForgetStability(double d, double s, double r) {
    final sMin = s / math.exp(_w[17] * _w[18]);
    final sForget = _w[11] *
        math.pow(d, -_w[12]) *
        (math.pow(s + 1.0, _w[13]) - 1.0) *
        math.exp((1.0 - r) * _w[14]);
    return _clampStability(math.min(sMin, sForget));
  }

  int _stabilityToIntervalDays(double s) {
    final raw =
        (s / _factor) * (math.pow(_requestRetention, 1.0 / _decay) - 1.0);
    return math.max(1, raw.round());
  }

  String _classifyGraduatedState(int intervalDays) =>
      intervalDays >= _matureThresholdDays ? 'mature' : 'young';

  @override
  Map<String, dynamic> createInitialAlgorithmState() => {
        'engineId': engineId,
        'stability': 0.0,
        'difficulty': 0.0,
        'stepIndex': 0,
        'scheduledDays': 0,
        'elapsedDays': 0.0,
      };

  ({
    String nextState,
    int nextDueAt,
    int nextIntervalDays,
    int delayMs,
    int lapseIncrement,
    Map<String, dynamic> nextAlgo,
  }) _computeTransition(CardRecord card, ReviewRating rating, int nowMs) {
    final g = rating.gradeNumber;
    final algo = card.algorithmState;
    final prevStability = (algo['stability'] as num?)?.toDouble() ??
        (card.intervalDays > 0 ? card.intervalDays.toDouble() : 0.0);
    final prevDifficulty = (algo['difficulty'] as num?)?.toDouble() ?? 5.0;
    final prevStep = (algo['stepIndex'] as num?)?.toInt() ?? 0;

    final elapsedDays = card.lastReviewedAt != null
        ? math.max(0.0, (nowMs - card.lastReviewedAt!) / 86400000.0)
        : 0.0;

    // 1. NEW card
    if (card.schedulingState == 'new') {
      final s0 = _initStability(g);
      final d0 = _initDifficulty(g);

      if (rating == ReviewRating.again) {
        const delayMs = 5 * 60000;
        return (
          nextState: 'learning',
          nextDueAt: nowMs + delayMs,
          nextIntervalDays: 0,
          delayMs: delayMs,
          lapseIncrement: 0,
          nextAlgo: {
            'engineId': engineId,
            'stability': s0,
            'difficulty': d0,
            'stepIndex': 0,
            'scheduledDays': 0,
            'elapsedDays': 0.0,
          },
        );
      }
      if (rating == ReviewRating.hard) {
        const delayMs = 10 * 60000;
        return (
          nextState: 'learning',
          nextDueAt: nowMs + delayMs,
          nextIntervalDays: 0,
          delayMs: delayMs,
          lapseIncrement: 0,
          nextAlgo: {
            'engineId': engineId,
            'stability': s0,
            'difficulty': d0,
            'stepIndex': 1,
            'scheduledDays': 0,
            'elapsedDays': 0.0,
          },
        );
      }
      if (rating == ReviewRating.good) {
        final ivl = _stabilityToIntervalDays(s0).clamp(1, 3);
        final delayMs = ivl * 86400000;
        return (
          nextState: _classifyGraduatedState(ivl),
          nextDueAt: nowMs + delayMs,
          nextIntervalDays: ivl,
          delayMs: delayMs,
          lapseIncrement: 0,
          nextAlgo: {
            'engineId': engineId,
            'stability': s0,
            'difficulty': d0,
            'stepIndex': 0,
            'scheduledDays': ivl,
            'elapsedDays': 0.0,
          },
        );
      }
      final ivl = math.max(4, _stabilityToIntervalDays(s0));
      final delayMs = ivl * 86400000;
      return (
        nextState: _classifyGraduatedState(ivl),
        nextDueAt: nowMs + delayMs,
        nextIntervalDays: ivl,
        delayMs: delayMs,
        lapseIncrement: 0,
        nextAlgo: {
          'engineId': engineId,
          'stability': s0,
          'difficulty': d0,
          'stepIndex': 0,
          'scheduledDays': ivl,
          'elapsedDays': 0.0,
        },
      );
    }

    // 2. LEARNING or RELEARNING
    if (card.schedulingState == 'learning' ||
        card.schedulingState == 'relearning') {
      final d = _nextDifficulty(prevDifficulty == 0 ? 5.0 : prevDifficulty, g);
      final baseS = math.max(0.4, prevStability == 0 ? 1.0 : prevStability);

      if (rating == ReviewRating.again) {
        const delayMs = 5 * 60000;
        return (
          nextState: card.schedulingState,
          nextDueAt: nowMs + delayMs,
          nextIntervalDays: 0,
          delayMs: delayMs,
          lapseIncrement: 0,
          nextAlgo: {
            'engineId': engineId,
            'stability': _clampStability(baseS * 0.7),
            'difficulty': d,
            'stepIndex': 0,
            'scheduledDays': 0,
            'elapsedDays': elapsedDays,
          },
        );
      }
      if (rating == ReviewRating.hard) {
        const delayMs = 15 * 60000;
        return (
          nextState: card.schedulingState,
          nextDueAt: nowMs + delayMs,
          nextIntervalDays: 0,
          delayMs: delayMs,
          lapseIncrement: 0,
          nextAlgo: {
            'engineId': engineId,
            'stability': baseS,
            'difficulty': d,
            'stepIndex': prevStep,
            'scheduledDays': 0,
            'elapsedDays': elapsedDays,
          },
        );
      }
      if (rating == ReviewRating.good) {
        final ivl = math.max(1, _stabilityToIntervalDays(baseS));
        final delayMs = ivl * 86400000;
        return (
          nextState: _classifyGraduatedState(ivl),
          nextDueAt: nowMs + delayMs,
          nextIntervalDays: ivl,
          delayMs: delayMs,
          lapseIncrement: 0,
          nextAlgo: {
            'engineId': engineId,
            'stability': baseS,
            'difficulty': d,
            'stepIndex': 0,
            'scheduledDays': ivl,
            'elapsedDays': elapsedDays,
          },
        );
      }
      final sEasy = _clampStability(baseS * _w[16]);
      final ivl = math.max(4, _stabilityToIntervalDays(sEasy));
      final delayMs = ivl * 86400000;
      return (
        nextState: _classifyGraduatedState(ivl),
        nextDueAt: nowMs + delayMs,
        nextIntervalDays: ivl,
        delayMs: delayMs,
        lapseIncrement: 0,
        nextAlgo: {
          'engineId': engineId,
          'stability': sEasy,
          'difficulty': d,
          'stepIndex': 0,
          'scheduledDays': ivl,
          'elapsedDays': elapsedDays,
        },
      );
    }

    // 3. YOUNG or MATURE
    final s = math.max(
        0.5,
        prevStability > 0
            ? prevStability
            : (card.intervalDays > 0 ? card.intervalDays.toDouble() : 1.0));
    final d = _nextDifficulty(prevDifficulty == 0 ? 5.0 : prevDifficulty, g);
    final effectiveElapsed = math.max(
        0.5,
        elapsedDays > 0
            ? elapsedDays
            : (card.intervalDays > 0 ? card.intervalDays.toDouble() : 1.0));
    final r = _retrievability(effectiveElapsed, s);

    if (rating == ReviewRating.again) {
      final sForget = _nextForgetStability(d, s, r);
      const delayMs = 10 * 60000;
      return (
        nextState: 'relearning',
        nextDueAt: nowMs + delayMs,
        nextIntervalDays: 0,
        delayMs: delayMs,
        lapseIncrement: 1,
        nextAlgo: {
          'engineId': engineId,
          'stability': sForget,
          'difficulty': d,
          'stepIndex': 0,
          'scheduledDays': 0,
          'elapsedDays': effectiveElapsed,
        },
      );
    }

    final sRecall = _nextRecallStability(d, s, r, g);
    var ivl = _stabilityToIntervalDays(sRecall);
    if (rating == ReviewRating.hard) {
      ivl = math.max(
        1,
        math.min(
          ivl,
          math.max(card.intervalDays + 1, (card.intervalDays * 1.2).round()),
        ),
      );
    } else if (rating == ReviewRating.good) {
      ivl = math.max(card.intervalDays + 1, ivl);
    } else if (rating == ReviewRating.easy) {
      ivl = math.max(card.intervalDays + 2, ivl);
    }

    final delayMs = ivl * 86400000;
    return (
      nextState: _classifyGraduatedState(ivl),
      nextDueAt: nowMs + delayMs,
      nextIntervalDays: ivl,
      delayMs: delayMs,
      lapseIncrement: 0,
      nextAlgo: {
        'engineId': engineId,
        'stability': sRecall,
        'difficulty': d,
        'stepIndex': 0,
        'scheduledDays': ivl,
        'elapsedDays': effectiveElapsed,
      },
    );
  }

  @override
  Map<ReviewRating, RatingPreview> previewRatings(
    CardRecord card,
    int nowMs,
    StudyDayPolicy dayPolicy,
  ) {
    final out = <ReviewRating, RatingPreview>{};
    for (final r in ReviewRating.values) {
      final tr = _computeTransition(card, r, nowMs);
      out[r] = RatingPreview(
        rating: r,
        nextState: tr.nextState,
        nextDueAt: tr.nextDueAt,
        nextIntervalDays: tr.nextIntervalDays,
        humanIntervalAr: formatArabicInterval(tr.nextIntervalDays, tr.delayMs),
      );
    }
    return out;
  }

  @override
  GradeCardOutput gradeCard({
    required CardRecord card,
    required ReviewRating rating,
    required int nowMs,
    required StudyDayPolicy dayPolicy,
    required String idempotencyKey,
    required String revelationMode,
    int? durationMs,
  }) {
    final tr = _computeTransition(card, rating, nowMs);
    final bounds = computeStudyDayBounds(nowMs, dayPolicy);

    return GradeCardOutput(
      updatedCard: card.copyWith(
        schedulingState: tr.nextState,
        dueAt: tr.nextDueAt,
        lastReviewedAt: nowMs,
        intervalDays: tr.nextIntervalDays,
        reviewCount: card.reviewCount + 1,
        lapseCount: card.lapseCount + tr.lapseIncrement,
        algorithmState: tr.nextAlgo,
        clearBuriedUntil: true,
        updatedAt: nowMs,
      ),
      reviewEvent: ReviewEvent(
        id: '',
        idempotencyKey: idempotencyKey,
        cardId: card.id,
        deckId: card.deckId,
        rating: rating,
        reviewedAt: nowMs,
        studyDayKey: bounds.studyDayKey,
        durationMs: durationMs,
        revelationMode: revelationMode,
        previousState: card.schedulingState,
        resultingState: tr.nextState,
        previousIntervalDays: card.intervalDays,
        nextIntervalDays: tr.nextIntervalDays,
        previousDueAt: card.dueAt,
        nextDueAt: tr.nextDueAt,
        schedulingEngineId: engineId,
      ),
    );
  }

  @override
  DueQueueSummary buildDueQueue({
    required List<CardRecord> allDeckCards,
    required List<ReviewEvent> todayEvents,
    required int dailyNewLimit,
    required int nowMs,
    required StudyDayPolicy dayPolicy,
  }) {
    final bounds = computeStudyDayBounds(nowMs, dayPolicy);
    final newIntroducedIds = todayEvents
        .where((e) => e.previousState == 'new')
        .map((e) => e.cardId)
        .toSet();
    final newIntroducedToday = newIntroducedIds.length;
    final remainingNewAllowance =
        math.max(0, dailyNewLimit - newIntroducedToday);

    final learningDue = <CardRecord>[];
    final reviewDue = <CardRecord>[];
    final candidateNew = <CardRecord>[];

    for (final c in allDeckCards) {
      if (c.suspendedAt != null) continue;
      if (c.buriedUntil != null && c.buriedUntil! > nowMs) continue;

      if (c.schedulingState == 'new') {
        candidateNew.add(c);
      } else if (c.schedulingState == 'learning' ||
          c.schedulingState == 'relearning') {
        if (c.dueAt != null && c.dueAt! <= nowMs) {
          learningDue.add(c);
        }
      } else if (c.schedulingState == 'young' ||
          c.schedulingState == 'mature') {
        if (c.dueAt != null && c.dueAt! < bounds.nextRolloverMs) {
          reviewDue.add(c);
        }
      }
    }

    learningDue.sort((a, b) => (a.dueAt ?? 0).compareTo(b.dueAt ?? 0));
    reviewDue.sort((a, b) => (a.dueAt ?? 0).compareTo(b.dueAt ?? 0));
    candidateNew.sort((a, b) => a.partitionIndex.compareTo(b.partitionIndex));

    final newAvailable = candidateNew.take(remainingNewAllowance).toList();

    return DueQueueSummary(
      learningDue: learningDue,
      reviewDue: reviewDue,
      newAvailable: newAvailable,
      counts: DueQueueCounts(
        learning: learningDue.length,
        review: reviewDue.length,
        newAvailable: newAvailable.length,
        newIntroducedToday: newIntroducedToday,
      ),
    );
  }
}
