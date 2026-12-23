/**
 * Segmon query helpers that enforce strict `===` equality instead of
 * Segmon's default case-insensitive `.includes()` string matcher.
 */
export const eq = <T>(expected: T) => (actual: T): boolean => actual === expected;

export const inSet = <T>(allowed: ReadonlySet<T>) => (actual: T): boolean => allowed.has(actual);

export const isNull = (actual: unknown): boolean => actual === null || actual === undefined;

export const isNotSuspendedAndNotBuried = (nowMs: number) => ({
  suspendedAt: (v: number | null) => v === null || v === undefined,
  buriedUntil: (v: number | null) => v === null || v === undefined || v <= nowMs,
});
