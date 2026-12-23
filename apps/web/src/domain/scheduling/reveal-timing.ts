import { AyahLineSegment } from '../quran/mask-schema';

export interface RevealTimingConfig {
  baseMs: number;
  perLineMs: number;
  minMs: number;
  maxMs: number;
  speedMultiplier: number;
}

export const DEFAULT_REVEAL_TIMING: RevealTimingConfig = {
  baseMs: 800,
  perLineMs: 3200,
  minMs: 1200,
  maxMs: 25_000,
  speedMultiplier: 1.0,
};

export function computeLineLengthUnits(segments: AyahLineSegment[]): number {
  let sum = 0;
  for (const s of segments) {
    const span = Math.max(0, s.start_pct - s.end_pct);
    sum += span / 100;
  }
  return Math.round(sum * 1000) / 1000;
}

export function computeAyahRevealDelayMs(
  lineLengthUnits: number,
  config: RevealTimingConfig = DEFAULT_REVEAL_TIMING
): number {
  const speed = Math.max(0.25, Math.min(4.0, config.speedMultiplier || 1.0));
  const raw = config.baseMs + (Math.max(0.1, lineLengthUnits) * config.perLineMs) / speed;
  return Math.round(Math.max(config.minMs, Math.min(config.maxMs, raw)));
}
