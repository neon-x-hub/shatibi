import { describe, expect, it } from 'vitest';
import { AyahLineSegment } from '@/domain/quran/mask-schema';
import { buildUnifiedSlabSvgPath } from '@/domain/quran/mask-slab';

function seg(pixel_rect: [number, number, number, number], line = 1): AyahLineSegment {
  return {
    line,
    start_pct: 0,
    end_pct: 100,
    x_right_norm: 1,
    x_left_norm: 0,
    y_top_norm: 0,
    y_bottom_norm: 1,
    pixel_rect,
  };
}

describe('buildUnifiedSlabSvgPath', () => {
  it('returns fallback SVG path when segments are empty', () => {
    const fallback = 'M 10 20 L 100 20 L 100 80 L 10 80 Z';
    expect(buildUnifiedSlabSvgPath([], fallback)).toBe(fallback);
    expect(buildUnifiedSlabSvgPath(undefined, fallback)).toBe(fallback);
  });

  it('merges a 2-line RTL ayah with small inter-line gap into one continuous contour without horizontal seams', () => {
    const path = buildUnifiedSlabSvgPath(
      [
        seg([0, 3, 1351, 164], 1),
        seg([1016, 168, 1351, 330], 2),
      ],
      'FALLBACK',
      { cornerRadius: 0 }
    );

    // Must produce a single closed outer polygon (only one 'M' command), never two stacked boxes
    expect(path.match(/\bM\b/g)?.length).toBe(1);
    expect(path.match(/\bZ\b/g)?.length).toBe(1);
    // Snapped midpoint y=166 only turns once from x=0 to x=1016 (not across the right-hand interior 1016..1351)
    expect(path).toBe('M 0 3 L 1351 3 L 1351 330 L 1016 330 L 1016 166 L 0 166 Z');
  });

  it('merges a 3-line stepped ayah into a single rounded outer contour', () => {
    const path = buildUnifiedSlabSvgPath(
      [
        seg([0, 164, 1016, 330], 2),
        seg([0, 330, 1351, 455], 3),
        seg([600, 455, 1351, 580], 4),
      ],
      'FALLBACK'
    );

    expect(path.match(/\bM\b/g)?.length).toBe(1);
    expect(path).toContain('Q ');
    expect(path.endsWith(' Z')).toBe(true);
  });

  it('keeps widely separated vertical bands distinct rather than bridging across headers', () => {
    const path = buildUnifiedSlabSvgPath(
      [
        seg([100, 50, 900, 170], 1),
        seg([100, 450, 900, 570], 4),
      ],
      'FALLBACK',
      { cornerRadius: 0 }
    );

    expect(path.match(/\bM\b/g)?.length).toBe(2);
  });
});
