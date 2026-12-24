import '../common/time.dart';
import '../deck/entities.dart';
import '../quran/mask_schema.dart';

enum ReviewRating {
  again('again', 'أعد', 1),
  hard('hard', 'صعب', 2),
  good('good', 'جيد', 3),
  easy('easy', 'سهل', 4);

  final String wire;
  final String labelAr;
  final int gradeNumber;
  const ReviewRating(this.wire, this.labelAr, this.gradeNumber);

  static ReviewRating fromWire(String? value) {
    return ReviewRating.values.firstWhere(
      (e) => e.wire == value,
      orElse: () => ReviewRating.good,
    );
  }
}

class ReviewEvent {
  final String id;
  final String idempotencyKey;
  final String cardId;
  final String deckId;
  final ReviewRating rating;
  final int reviewedAt;
  final String studyDayKey;
  final int? durationMs;
  final String revelationMode; // 'manual' | 'auto'
  final String previousState;
  final String resultingState;
  final int previousIntervalDays;
  final int nextIntervalDays;
  final int? previousDueAt;
  final int nextDueAt;
  final String schedulingEngineId;

  const ReviewEvent({
    required this.id,
    required this.idempotencyKey,
    required this.cardId,
    required this.deckId,
    required this.rating,
    required this.reviewedAt,
    required this.studyDayKey,
    this.durationMs,
    required this.revelationMode,
    required this.previousState,
    required this.resultingState,
    required this.previousIntervalDays,
    required this.nextIntervalDays,
    this.previousDueAt,
    required this.nextDueAt,
    required this.schedulingEngineId,
  });
}

class RatingPreview {
  final ReviewRating rating;
  final String nextState;
  final int nextDueAt;
  final int nextIntervalDays;
  final String humanIntervalAr;

  const RatingPreview({
    required this.rating,
    required this.nextState,
    required this.nextDueAt,
    required this.nextIntervalDays,
    required this.humanIntervalAr,
  });
}

class DueQueueCounts {
  final int learning;
  final int review;
  final int newAvailable;
  final int newIntroducedToday;

  const DueQueueCounts({
    required this.learning,
    required this.review,
    required this.newAvailable,
    required this.newIntroducedToday,
  });
}

class DueQueueSummary {
  final List<CardRecord> learningDue;
  final List<CardRecord> reviewDue;
  final List<CardRecord> newAvailable;
  final DueQueueCounts counts;

  const DueQueueSummary({
    required this.learningDue,
    required this.reviewDue,
    required this.newAvailable,
    required this.counts,
  });
}

class GradeCardOutput {
  final CardRecord updatedCard;
  final ReviewEvent reviewEvent;

  const GradeCardOutput({
    required this.updatedCard,
    required this.reviewEvent,
  });
}

abstract class SchedulingEngine {
  String get engineId;
  Map<String, dynamic> createInitialAlgorithmState();
  Map<ReviewRating, RatingPreview> previewRatings(
    CardRecord card,
    int nowMs,
    StudyDayPolicy dayPolicy,
  );
  GradeCardOutput gradeCard({
    required CardRecord card,
    required ReviewRating rating,
    required int nowMs,
    required StudyDayPolicy dayPolicy,
    required String idempotencyKey,
    required String revelationMode,
    int? durationMs,
  });
  DueQueueSummary buildDueQueue({
    required List<CardRecord> allDeckCards,
    required List<ReviewEvent> todayEvents,
    required int dailyNewLimit,
    required int nowMs,
    required StudyDayPolicy dayPolicy,
  });
}

double computeLineLengthUnits(List<AyahLineSegment> segments) {
  double sum = 0;
  for (final s in segments) {
    final span = (s.startPct - s.endPct);
    if (span > 0) sum += span / 100.0;
  }
  return (sum * 1000).round() / 1000.0;
}

int computeAyahRevealDelayMs(
  double lineLengthUnits, [
  RevealDefaults config = const RevealDefaults(),
]) {
  final speed = config.speedMultiplier.clamp(0.25, 4.0);
  final units = lineLengthUnits < 0.1 ? 0.1 : lineLengthUnits;
  final raw = config.baseMs + (units * config.perLineMs) / speed;
  return raw.clamp(config.minMs.toDouble(), config.maxMs.toDouble()).round();
}
