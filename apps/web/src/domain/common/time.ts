export interface StudyDayPolicy {
  /** User IANA timezone, e.g. "Africa/Algiers". */
  timezone: string;
  /** Hour (0..23) when a new memorization study day rolls over (default: 4). */
  rolloverHour: number;
}

export interface StudyDayBounds {
  /** Local study date key "YYYY-MM-DD". */
  studyDayKey: string;
  /** UTC epoch ms when the current study day began. */
  startMs: number;
  /** UTC epoch ms when the next study day rolls over (used for `buriedUntil`). */
  nextRolloverMs: number;
}

export const DEFAULT_STUDY_DAY_POLICY: StudyDayPolicy = {
  timezone: 'Africa/Algiers',
  rolloverHour: 4,
};

/**
 * Computes local study-day key and exact UTC epoch boundaries for a given timestamp.
 * Shifts `nowMs` back by `rolloverHour` hours before formatting in `policy.timezone`
 * so 02:30 AM local time belongs to the previous calendar study day when rolloverHour = 4.
 */
export function computeStudyDayBounds(
  nowMs: number,
  policy: StudyDayPolicy = DEFAULT_STUDY_DAY_POLICY
): StudyDayBounds {
  const rolloverOffsetMs = policy.rolloverHour * 3_600_000;
  const shiftedDate = new Date(nowMs - rolloverOffsetMs);

  let tz = policy.timezone;
  try {
    Intl.DateTimeFormat('en-CA', { timeZone: tz });
  } catch {
    tz = 'UTC';
  }

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(shiftedDate);

  const getPart = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const year = getPart('year');
  const month = getPart('month');
  const day = getPart('day');
  const hour = Number(getPart('hour'));
  const minute = Number(getPart('minute'));
  const second = Number(getPart('second'));
  const ms = shiftedDate.getUTCMilliseconds();

  const studyDayKey = `${year}-${month}-${day}`;
  const elapsedInShiftedDayMs = ((hour * 3600 + minute * 60 + second) * 1000) + ms;
  const startMs = nowMs - elapsedInShiftedDayMs;
  const nextRolloverMs = startMs + 86_400_000;

  return {
    studyDayKey,
    startMs,
    nextRolloverMs,
  };
}

/** Formats a UTC timestamp into its studyDayKey ("YYYY-MM-DD"). */
export function toStudyDayKey(
  timestampMs: number,
  policy: StudyDayPolicy = DEFAULT_STUDY_DAY_POLICY
): string {
  return computeStudyDayBounds(timestampMs, policy).studyDayKey;
}

/** Steps `baseDayKey` ("YYYY-MM-DD") forward or backward by `deltaDays` calendar days. */
export function addCalendarDays(baseDayKey: string, deltaDays: number): string {
  const [y, m, d] = baseDayKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function formatArabicInterval(intervalDays: number, delayMs?: number): string {
  if (intervalDays < 1) {
    const mins = Math.max(1, Math.round((delayMs ?? intervalDays * 86_400_000) / 60_000));
    if (mins === 1) return 'دقيقة واحدة';
    if (mins === 2) return 'دقيقتان';
    if (mins <= 10) return `${mins} دقائق`;
    return `${mins} دقيقة`;
  }
  const days = Math.round(intervalDays);
  if (days === 1) return 'غداً (يوم واحد)';
  if (days === 2) return 'يومان';
  if (days <= 10) return `${days} أيام`;
  if (days < 30) return `${days} يوماً`;
  const months = Math.round((days / 30) * 10) / 10;
  if (months === 1) return 'شهر واحد';
  if (months === 2) return 'شهران';
  if (months < 12) return `${months} شهر`;
  const years = Math.round((days / 365) * 10) / 10;
  return `${years} سنة`;
}
