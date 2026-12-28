'use client';

import React from 'react';
import { Check, HardDrive, Loader2, Trash2 } from 'lucide-react';
import { MushafDiskCacheMode } from '@/domain/deck/entities';
import type { MushafDiskCacheStats } from '@/infrastructure/mushaf/disk-cache';

const CACHE_SIZE_PRESETS_MB = [50, 150, 300, 500, 1024] as const;

function formatBytesAr(bytes: number): string {
  if (bytes <= 0) return '0 بايت';
  if (bytes < 1024) return `${bytes} بايت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} كيلوبايت`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} ميغابايت`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} غيغابايت`;
}

export interface MushafCacheSettingsSectionProps {
  cacheMode: MushafDiskCacheMode;
  maxSizeMb: number;
  usagePercent: number;
  cacheStats: MushafDiskCacheStats;
  clearingCache: boolean;
  onCacheModeChange: (mode: MushafDiskCacheMode) => void;
  onMaxSizeMbChange: (sizeMb: number) => void;
  onClearCache: () => void;
}

export function MushafCacheSettingsSection({
  cacheMode,
  maxSizeMb,
  usagePercent,
  cacheStats,
  clearingCache,
  onCacheModeChange,
  onMaxSizeMbChange,
  onClearCache,
}: MushafCacheSettingsSectionProps) {
  return (
    <section className="surface-card" style={{ padding: 22 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            background: 'var(--elevated)',
            color: 'var(--primary)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <HardDrive size={18} />
        </div>
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
            التخزين المؤقت لصفحات المصاحف على القرص
          </h2>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--muted)' }}>
            تخزين صفحات المصاحف المستضافة سحابياً محلياً عند طلبها لتسريع التصفح وتقليل التحميل
          </p>
        </div>
      </div>

      <div
        role="radiogroup"
        aria-label="وضع التخزين المؤقت لصفحات المصاحف"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: 12,
          marginBottom: 16,
        }}
      >
        <button
          type="button"
          role="radio"
          aria-checked={cacheMode === 'disabled'}
          onClick={() => onCacheModeChange('disabled')}
          style={{
            textAlign: 'right',
            padding: '14px 16px',
            borderRadius: 'var(--radius-md)',
            border:
              cacheMode === 'disabled'
                ? '2px solid var(--primary)'
                : '1px solid var(--border)',
            background: cacheMode === 'disabled' ? 'var(--elevated)' : 'var(--surface)',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontWeight: 800, fontSize: 15 }}>معطّل</span>
            {cacheMode === 'disabled' && <Check size={16} color="var(--primary)" />}
          </div>
          <span style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6 }}>
            جلب صفحات المصاحف مباشرةً دون حفظها على القرص.
          </span>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={cacheMode === 'capped'}
          onClick={() => onCacheModeChange('capped')}
          style={{
            textAlign: 'right',
            padding: '14px 16px',
            borderRadius: 'var(--radius-md)',
            border:
              cacheMode === 'capped'
                ? '2px solid var(--primary)'
                : '1px solid var(--border)',
            background: cacheMode === 'capped' ? 'var(--elevated)' : 'var(--surface)',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontWeight: 800, fontSize: 15 }}>تخزين مؤقت بحد أقصى للحجم</span>
            {cacheMode === 'capped' && <Check size={16} color="var(--primary)" />}
          </div>
          <span style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6 }}>
            تُحفظ الصفحة عند طلبها، وتُحذف الصفحات الأقدم تلقائياً عند تجاوز الحجم للحد المحدّد.
          </span>
        </button>
      </div>

      {cacheMode === 'capped' && (
        <div
          style={{
            padding: 16,
            borderRadius: 'var(--radius-sm)',
            background: 'var(--bg)',
            border: '1px solid var(--border-subtle)',
            marginBottom: 16,
          }}
        >
          <label
            htmlFor="settings-cache-size"
            style={{ display: 'block', fontSize: 14, fontWeight: 700, marginBottom: 8 }}
          >
            الحد الأقصى لحجم الذاكرة المؤقتة (ميغابايت)
          </label>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <input
              id="settings-cache-size"
              type="number"
              min={1}
              max={10240}
              step={1}
              className="input-field"
              style={{ width: 150 }}
              value={maxSizeMb}
              onChange={(e) => onMaxSizeMbChange(Number(e.target.value))}
            />

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {CACHE_SIZE_PRESETS_MB.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onMaxSizeMbChange(preset)}
                  className="btn btn-secondary"
                  style={{
                    height: 32,
                    padding: '0 10px',
                    fontSize: 12.5,
                    background: maxSizeMb === preset ? 'var(--elevated)' : 'var(--surface)',
                    borderColor: maxSizeMb === preset ? 'var(--primary)' : 'var(--border)',
                    color: maxSizeMb === preset ? 'var(--primary)' : 'var(--text)',
                  }}
                >
                  {preset} MB
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Disk Cache Usage Summary & Clear Action */}
      <div
        style={{
          padding: 14,
          borderRadius: 'var(--radius-sm)',
          background: 'var(--surface)',
          border: '1px solid var(--border-subtle)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ flex: '1 1 260px' }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 4 }}>
            حالة التخزين المؤقت الحالية: {formatBytesAr(cacheStats.totalSizeBytes)} (
            {cacheStats.itemCount} صفحة)
          </div>
          {cacheMode === 'capped' && (
            <div
              style={{
                height: 7,
                borderRadius: 999,
                background: 'var(--elevated)',
                overflow: 'hidden',
                maxWidth: 340,
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${usagePercent}%`,
                  background: 'var(--primary)',
                  transition: 'width 200ms var(--ease-out)',
                }}
              />
            </div>
          )}
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          disabled={clearingCache || cacheStats.itemCount === 0}
          onClick={onClearCache}
          style={{
            color: cacheStats.itemCount > 0 ? 'var(--danger)' : undefined,
          }}
        >
          {clearingCache ? <Loader2 size={15} className="spin-icon" /> : <Trash2 size={15} />}
          <span>تفريغ الذاكرة المؤقتة</span>
        </button>
      </div>
    </section>
  );
}
