class StudyDayPolicy {
  final String timezone;
  final int rolloverHour;

  const StudyDayPolicy({
    this.timezone = 'local',
    this.rolloverHour = 4,
  });

  static const StudyDayPolicy defaultPolicy = StudyDayPolicy(
    timezone: 'Africa/Algiers',
    rolloverHour: 4,
  );
}

class StudyDayBounds {
  final String studyDayKey;
  final int startMs;
  final int nextRolloverMs;

  const StudyDayBounds({
    required this.studyDayKey,
    required this.startMs,
    required this.nextRolloverMs,
  });
}

StudyDayBounds computeStudyDayBounds(
  int nowMs, [
  StudyDayPolicy policy = StudyDayPolicy.defaultPolicy,
]) {
  final rolloverOffsetMs = policy.rolloverHour * 3600000;
  final shifted = DateTime.fromMillisecondsSinceEpoch(nowMs - rolloverOffsetMs);
  final yy = shifted.year.toString().padLeft(4, '0');
  final mm = shifted.month.toString().padLeft(2, '0');
  final dd = shifted.day.toString().padLeft(2, '0');
  final studyDayKey = '$yy-$mm-$dd';

  final elapsedMs =
      ((shifted.hour * 3600 + shifted.minute * 60 + shifted.second) * 1000) +
          shifted.millisecond;
  final startMs = nowMs - elapsedMs;
  final nextRolloverMs = startMs + 86400000;

  return StudyDayBounds(
    studyDayKey: studyDayKey,
    startMs: startMs,
    nextRolloverMs: nextRolloverMs,
  );
}

String toStudyDayKey(
  int timestampMs, [
  StudyDayPolicy policy = StudyDayPolicy.defaultPolicy,
]) {
  return computeStudyDayBounds(timestampMs, policy).studyDayKey;
}

String addCalendarDays(String baseDayKey, int deltaDays) {
  final parts = baseDayKey.split('-').map(int.parse).toList();
  final dt = DateTime.utc(parts[0], parts[1], parts[2] + deltaDays);
  final yy = dt.year.toString().padLeft(4, '0');
  final mm = dt.month.toString().padLeft(2, '0');
  final dd = dt.day.toString().padLeft(2, '0');
  return '$yy-$mm-$dd';
}

String formatArabicInterval(num intervalDays, [int? delayMs]) {
  if (intervalDays < 1) {
    final rawMs = delayMs ?? (intervalDays * 86400000).round();
    final mins = (rawMs / 60000).round().clamp(1, 1440);
    if (mins == 1) return 'دقيقة واحدة';
    if (mins == 2) return 'دقيقتان';
    if (mins <= 10) return '$mins دقائق';
    return '$mins دقيقة';
  }
  final days = intervalDays.round();
  if (days == 1) return 'غداً (يوم واحد)';
  if (days == 2) return 'يومان';
  if (days <= 10) return '$days أيام';
  if (days < 30) return '$days يوماً';
  final months = ((days / 30) * 10).round() / 10;
  if (months == 1) return 'شهر واحد';
  if (months == 2) return 'شهران';
  if (months < 12) return '$months شهر';
  final years = ((days / 365) * 10).round() / 10;
  return '$years سنة';
}
