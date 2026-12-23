import React from 'react';

export interface BrandLoadingStateProps {
  text: string;
  size?: 'sm' | 'md' | 'lg';
  paddingY?: number | string;
}

/**
 * Displays the horizontal Imam Ash-Shatibi calligraphic logo with a subtle
 * neutral-grey shimmer sweeping through the calligraphy strokes, stacked
 * directly above the contextual loading text.
 */
export function BrandLoadingState({
  text,
  size = 'md',
  paddingY,
}: BrandLoadingStateProps) {
  const dims =
    size === 'sm'
      ? { width: 108, height: 51, fontSize: 13.5, gap: 10, py: '24px' }
      : size === 'lg'
      ? { width: 186, height: 88, fontSize: 16, gap: 16, py: '64px' }
      : { width: 152, height: 72, fontSize: 15, gap: 14, py: '52px' };

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: dims.gap,
        padding: `${paddingY ?? dims.py} 16px`,
        textAlign: 'center',
      }}
    >
      <div
        className="brand-logo-shimmer"
        style={{ width: dims.width, height: dims.height }}
        aria-hidden="true"
      />
      <span
        className="loading-context-text"
        style={{
          fontSize: dims.fontSize,
          fontWeight: 600,
        }}
      >
        {text}
      </span>
    </div>
  );
}

/**
 * Minimalistic neutral-grey Mushaf page skeleton while scans stream in.
 */
export function MushafPageShimmer({ visible = true }: { visible?: boolean }) {
  return (
    <div
      className="mushaf-page-shimmer"
      data-visible={visible}
      aria-hidden="true"
    />
  );
}
