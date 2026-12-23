'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  Database,
  ExternalLink,
  FolderInput,
  FolderSearch,
  Globe,
  HardDrive,
  HeartHandshake,
  Loader2,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { AppLanguage, MushafDiskCacheMode, UserSettings } from '@/domain/deck/entities';
import type {
  DataFolderStatusSummary,
  DataFolderSwitchMode,
} from '@/infrastructure/container';
import type { MushafDiskCacheStats } from '@/infrastructure/mushaf/disk-cache';
import type { StorageVerificationResult } from '@/infrastructure/storage/data-folder';
import { clearMushafSpreadCache } from '@/presentation/mushaf-player/MushafSpreadViewer';

const CACHE_SIZE_PRESETS_MB = [50, 150, 300, 500, 1024] as const;
const GITHUB_REPO_URL = 'https://github.com/neon-x-hub/shatibi';

function formatBytesAr(bytes: number): string {
  if (bytes <= 0) return '0 بايت';
  if (bytes < 1024) return `${bytes} بايت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} كيلوبايت`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} ميغابايت`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} غيغابايت`;
}

export interface SettingsClientProps {
  initialSettings: UserSettings;
  initialCacheStats: MushafDiskCacheStats;
  initialDataFolder: DataFolderStatusSummary;
}

interface InspectState {
  verification: StorageVerificationResult;
  isCurrent: boolean;
  isNestedWithCurrent: boolean;
}

export function SettingsClient({
  initialSettings,
  initialCacheStats,
  initialDataFolder,
}: SettingsClientProps) {
  const router = useRouter();

  const [language, setLanguage] = useState<AppLanguage>(initialSettings.language ?? 'ar');
  const [cacheMode, setCacheMode] = useState<MushafDiskCacheMode>(
    initialSettings.mushafCache?.mode ?? 'disabled'
  );
  const [maxSizeMb, setMaxSizeMb] = useState<number>(
    initialSettings.mushafCache?.maxSizeMb ?? 250
  );
  const [savedSettings, setSavedSettings] = useState<UserSettings>(initialSettings);
  const [cacheStats, setCacheStats] = useState<MushafDiskCacheStats>(initialCacheStats);

  // Base Data Folder State
  const [dataFolder, setDataFolder] = useState<DataFolderStatusSummary>(initialDataFolder);
  const [targetFolderInput, setTargetFolderInput] = useState<string>(initialDataFolder.dataRoot);
  const [folderSwitchMode, setFolderSwitchMode] = useState<DataFolderSwitchMode>('move');
  const [inspectResult, setInspectResult] = useState<InspectState | null>(null);
  const [inspectingFolder, setInspectingFolder] = useState(false);
  const [switchingFolder, setSwitchingFolder] = useState(false);

  const [saving, setSaving] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(
    null
  );

  const hasChanges = useMemo(() => {
    const savedLang = savedSettings.language ?? 'ar';
    const savedMode = savedSettings.mushafCache?.mode ?? 'disabled';
    const savedMax = savedSettings.mushafCache?.maxSizeMb ?? 250;
    return language !== savedLang || cacheMode !== savedMode || maxSizeMb !== savedMax;
  }, [cacheMode, language, maxSizeMb, savedSettings]);

  const usagePercent = useMemo(() => {
    if (cacheMode !== 'capped' || maxSizeMb <= 0) return 0;
    const maxBytes = maxSizeMb * 1024 * 1024;
    return Math.min(100, Math.round((cacheStats.totalSizeBytes / maxBytes) * 100));
  }, [cacheMode, cacheStats.totalSizeBytes, maxSizeMb]);

  const moveDisabledReason = useMemo(() => {
    if (!inspectResult) return null;
    if (inspectResult.isNestedWithCurrent) {
      return 'لا يمكن النقل بين مجلد ومجلد فرعي داخله.';
    }
    if (inspectResult.verification.hasExistingData) {
      return 'المجلد الهدف يحتوي مسبقاً على بيانات؛ استخدم خيار التهيئة أو الاستخدام من المجلد المحدّد.';
    }
    return null;
  }, [inspectResult]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    const normalizedMaxMb = Math.max(1, Math.min(10240, Math.round(Number(maxSizeMb) || 250)));
    setMaxSizeMb(normalizedMaxMb);

    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language,
          mushafCache: {
            mode: cacheMode,
            maxSizeMb: normalizedMaxMb,
          },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'تعذّر حفظ الإعدادات.');
      }

      if (data?.settings) {
        setSavedSettings(data.settings);
        setLanguage(data.settings.language ?? 'ar');
        setCacheMode(data.settings.mushafCache?.mode ?? 'disabled');
        setMaxSizeMb(data.settings.mushafCache?.maxSizeMb ?? 250);
      }
      if (data?.cacheStats) {
        setCacheStats(data.cacheStats);
      }
      clearMushafSpreadCache();
      setFeedback({ kind: 'success', message: 'تم حفظ الإعدادات بنجاح.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : 'تعذّر حفظ الإعدادات.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleClearCache = async () => {
    setClearingCache(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/settings/cache', { method: 'DELETE' });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'تعذّر تفريغ الذاكرة المؤقتة.');
      }
      setCacheStats(data?.cacheStats ?? { itemCount: 0, totalSizeBytes: 0 });
      clearMushafSpreadCache();
      setFeedback({ kind: 'success', message: 'تم تفريغ الذاكرة المؤقتة لصفحات المصاحف.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : 'تعذّر تفريغ الذاكرة المؤقتة.',
      });
    } finally {
      setClearingCache(false);
    }
  };

  const handleInspectFolder = async () => {
    if (!targetFolderInput.trim()) return;
    setInspectingFolder(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/settings/data-folder/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: targetFolderInput }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'تعذّر فحص المجلد المحدّد.');
      }
      const result = data as InspectState;
      setInspectResult(result);
      if (result.verification.hasExistingData || result.isNestedWithCurrent) {
        setFolderSwitchMode('initialize');
      }
    } catch (err) {
      setInspectResult(null);
      setFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : 'تعذّر فحص المجلد المحدّد.',
      });
    } finally {
      setInspectingFolder(false);
    }
  };

  const handleSwitchDataFolder = async () => {
    if (!targetFolderInput.trim()) return;
    setSwitchingFolder(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/settings/data-folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path: targetFolderInput,
          mode: folderSwitchMode,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'تعذّر تغيير مجلد البيانات الأساسي.');
      }

      if (data?.dataFolder) {
        setDataFolder(data.dataFolder);
        setTargetFolderInput(data.dataFolder.dataRoot);
      }
      if (data?.settings) {
        setSavedSettings(data.settings);
        setLanguage(data.settings.language ?? 'ar');
        setCacheMode(data.settings.mushafCache?.mode ?? 'disabled');
        setMaxSizeMb(data.settings.mushafCache?.maxSizeMb ?? 250);
      }
      if (data?.cacheStats) {
        setCacheStats(data.cacheStats);
      }
      setInspectResult(null);
      clearMushafSpreadCache();
      router.refresh();

      setFeedback({
        kind: 'success',
        message:
          folderSwitchMode === 'move'
            ? 'تم نقل البيانات والتحقق من سلامتها وتفعيل المجلد الجديد بنجاح.'
            : 'تم تفعيل مجلد البيانات الجديد وتحديث حاوية التخزين بنجاح.',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : 'تعذّر تغيير مجلد البيانات الأساسي.',
      });
    } finally {
      setSwitchingFolder(false);
    }
  };

  const activeCounts = dataFolder.verification.recordCounts;

  return (
    <main className="page-container" style={{ maxWidth: 880 }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ margin: '0 0 6px 0', fontSize: 28, fontWeight: 800, color: 'var(--primary)' }}>
          الإعدادات
        </h1>
        <p style={{ margin: 0, color: 'var(--muted)', fontSize: 15.5, lineHeight: 1.7 }}>
          إدارة تفضيلات الواجهة، التخزين المؤقت، مجلد البيانات الأساسي، ومعلومات المشروع.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className="surface-card"
          style={{
            padding: '12px 16px',
            marginBottom: 18,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            borderColor: feedback.kind === 'success' ? 'var(--success)' : 'var(--danger)',
            background: feedback.kind === 'success' ? 'var(--success-soft)' : 'var(--danger-soft)',
            color: feedback.kind === 'success' ? 'var(--success)' : 'var(--danger)',
            fontWeight: 600,
            fontSize: 14.5,
          }}
        >
          {feedback.kind === 'success' && <Check size={17} />}
          <span>{feedback.message}</span>
        </div>
      )}

      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {/* Language Settings */}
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
              <Globe size={18} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>لغة الواجهة</h2>
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--muted)' }}>
                اختيار لغة العرض المستخدمة في المنصة
              </p>
            </div>
          </div>

          <div style={{ maxWidth: 340 }}>
            <label
              htmlFor="settings-language"
              style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}
            >
              اللغة الحالية
            </label>
            <select
              id="settings-language"
              className="select-field"
              value={language}
              onChange={(e) => setLanguage(e.target.value as AppLanguage)}
            >
              <option value="ar">العربية (Arabic)</option>
            </select>
          </div>

          <p style={{ margin: '10px 0 0 0', fontSize: 13, color: 'var(--muted)', lineHeight: 1.7 }}>
            تتوفر الواجهة حالياً باللغة العربية فقط، وسيتم في التحديثات القادمة فصل النصوص لدعم لغات
            إضافية بإذن الله.
          </p>
        </section>

        {/* Mushaf Disk Cache Settings */}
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
              onClick={() => setCacheMode('disabled')}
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
              onClick={() => setCacheMode('capped')}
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
                  onChange={(e) => setMaxSizeMb(Number(e.target.value))}
                />

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {CACHE_SIZE_PRESETS_MB.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setMaxSizeMb(preset)}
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
              onClick={handleClearCache}
              style={{
                color: cacheStats.itemCount > 0 ? 'var(--danger)' : undefined,
              }}
            >
              {clearingCache ? <Loader2 size={15} className="spin-icon" /> : <Trash2 size={15} />}
              <span>تفريغ الذاكرة المؤقتة</span>
            </button>
          </div>
        </section>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10 }}>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={saving || !hasChanges}
            style={{ height: 42, padding: '0 22px' }}
          >
            {saving ? <Loader2 size={16} className="spin-icon" /> : <Save size={16} />}
            <span>{saving ? 'جاري الحفظ...' : 'حفظ الإعدادات'}</span>
          </button>
        </div>
      </form>

      {/* Base Data Folder Section */}
      <section className="surface-card" style={{ padding: 22, marginTop: 22 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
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
            <FolderInput size={18} />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
              مجلد البيانات الأساسي ووسيط التخزين
            </h2>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--muted)' }}>
              تحديد المسار الذي تُحفظ فيه قاعدة البيانات والمصاحف والذاكرة المؤقتة مع ملف تعريف{' '}
              <code>shatibi.data.json</code>
            </p>
          </div>
        </div>

        {/* Active Folder Summary */}
        <div
          style={{
            padding: 14,
            borderRadius: 'var(--radius-sm)',
            background: 'var(--bg)',
            border: '1px solid var(--border-subtle)',
            marginBottom: 16,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              marginBottom: 8,
            }}
          >
            <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>
              المجلد النشط حالياً:
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <span className="badge">
                <Database size={12} />
                وسيط التخزين: {dataFolder.verification.storageMedium}
              </span>
              <span className="badge">
                <ShieldCheck size={12} />
                التعريف: v{dataFolder.verification.header?.schemaVersion ?? 1}
              </span>
              <span className="badge">
                {dataFolder.isDefault ? 'المسار الافتراضي' : 'مسار مخصّص'}
              </span>
            </div>
          </div>

          <div
            dir="ltr"
            style={{
              padding: '8px 11px',
              borderRadius: 6,
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
              fontSize: 13,
              wordBreak: 'break-all',
            }}
          >
            {dataFolder.dataRoot}
          </div>

          <div
            style={{
              marginTop: 8,
              fontSize: 12.5,
              color: 'var(--muted)',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 14,
            }}
          >
            <span>الأوراد: {activeCounts.decks ?? 0}</span>
            <span>البطاقات: {activeCounts.cards ?? 0}</span>
            <span>المراجعات: {activeCounts.reviews ?? 0}</span>
            <span>المصاحف المسجّلة: {activeCounts.mushafs ?? 0}</span>
          </div>
        </div>

        {dataFolder.isEnvOverridden && (
          <div
            style={{
              padding: '10px 14px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--warning-soft)',
              color: 'var(--warning)',
              fontSize: 13.5,
              fontWeight: 600,
              marginBottom: 14,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <AlertTriangle size={16} />
            <span>
              المسار مقفل حالياً عبر متغير البيئة <code>SHATIBI_DATA_DIR</code> ولا يمكن تغييره من
              الواجهة.
            </span>
          </div>
        )}

        {/* Path Input + Inspect */}
        <div style={{ marginBottom: 14 }}>
          <label
            htmlFor="settings-data-folder"
            style={{ display: 'block', fontSize: 14, fontWeight: 700, marginBottom: 6 }}
          >
            مسار مجلد البيانات الجديد
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <input
              id="settings-data-folder"
              type="text"
              dir="ltr"
              className="input-field"
              style={{
                flex: '1 1 320px',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                fontSize: 13.5,
              }}
              placeholder={dataFolder.defaultDataRoot}
              value={targetFolderInput}
              disabled={dataFolder.isEnvOverridden || switchingFolder}
              onChange={(e) => {
                setTargetFolderInput(e.target.value);
                setInspectResult(null);
              }}
            />

            <button
              type="button"
              className="btn btn-secondary"
              disabled={
                dataFolder.isEnvOverridden ||
                inspectingFolder ||
                switchingFolder ||
                !targetFolderInput.trim()
              }
              onClick={handleInspectFolder}
            >
              {inspectingFolder ? (
                <Loader2 size={15} className="spin-icon" />
              ) : (
                <FolderSearch size={15} />
              )}
              <span>فحص المجلد</span>
            </button>

            {!dataFolder.isDefault && !dataFolder.isEnvOverridden && (
              <button
                type="button"
                className="btn btn-ghost"
                disabled={switchingFolder}
                onClick={() => {
                  setTargetFolderInput(dataFolder.defaultDataRoot);
                  setInspectResult(null);
                }}
                title="تعبئة المسار الافتراضي"
              >
                <RotateCcw size={15} />
                <span>الافتراضي</span>
              </button>
            )}
          </div>
        </div>

        {/* Inspection Report */}
        {inspectResult && (
          <div
            style={{
              padding: 14,
              borderRadius: 'var(--radius-sm)',
              border: `1px solid ${
                inspectResult.verification.ok ? 'var(--primary)' : 'var(--danger)'
              }`,
              background: inspectResult.verification.ok ? 'var(--surface)' : 'var(--danger-soft)',
              marginBottom: 16,
              fontSize: 13.5,
            }}
          >
            <div style={{ fontWeight: 800, marginBottom: 6 }}>
              {inspectResult.isCurrent
                ? 'هذا هو المجلد النشط حالياً.'
                : inspectResult.verification.ok
                ? 'نتيجة الفحص: المجلد صالح وجاهز'
                : 'نتيجة الفحص: تعذّر اعتماد المجلد'}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, color: 'var(--muted)' }}>
              <span>
                الحالة:{' '}
                {inspectResult.verification.directoryExists ? 'مجلد موجود' : 'سيُنشأ عند التطبيق'}
              </span>
              <span>
                الكتابة: {inspectResult.verification.writable ? 'متاحة' : 'غير متاحة'}
              </span>
              <span>
                ملف التعريف:{' '}
                {inspectResult.verification.header
                  ? `${inspectResult.verification.header.storageMedium} (v${inspectResult.verification.header.schemaVersion})`
                  : 'غير موجود بعد'}
              </span>
              <span>
                البيانات الموجودة:{' '}
                {inspectResult.verification.hasExistingData
                  ? `${inspectResult.verification.recordCounts.decks ?? 0} ورد، ${
                      inspectResult.verification.recordCounts.mushafs ?? 0
                    } مصحف، ${inspectResult.verification.mushafFoldersCount} مجلد مصحف`
                  : 'فارغ'}
              </span>
            </div>

            {inspectResult.verification.warnings.length > 0 && (
              <ul style={{ margin: '8px 0 0 0', paddingRight: 18, color: 'var(--warning)' }}>
                {inspectResult.verification.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            )}

            {inspectResult.verification.errors.length > 0 && (
              <ul style={{ margin: '8px 0 0 0', paddingRight: 18, color: 'var(--danger)' }}>
                {inspectResult.verification.errors.map((errMsg, idx) => (
                  <li key={idx}>{errMsg}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Switch Action Mode */}
        <div
          role="radiogroup"
          aria-label="إجراء تغيير مجلد البيانات"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <button
            type="button"
            role="radio"
            aria-checked={folderSwitchMode === 'move'}
            disabled={Boolean(moveDisabledReason) || dataFolder.isEnvOverridden || switchingFolder}
            onClick={() => setFolderSwitchMode('move')}
            style={{
              textAlign: 'right',
              padding: '14px 16px',
              borderRadius: 'var(--radius-md)',
              border:
                folderSwitchMode === 'move'
                  ? '2px solid var(--primary)'
                  : '1px solid var(--border)',
              background: folderSwitchMode === 'move' ? 'var(--elevated)' : 'var(--surface)',
              opacity: moveDisabledReason ? 0.55 : 1,
              cursor: moveDisabledReason ? 'not-allowed' : 'pointer',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 800, fontSize: 15 }}>نقل البيانات الحالية إلى المجلد الجديد</span>
              {folderSwitchMode === 'move' && <Check size={16} color="var(--primary)" />}
            </div>
            <span style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6 }}>
              {moveDisabledReason ??
                'نسخ الأوراد والمصاحف والذاكرة المؤقتة والتحقق من شرائح segmon ثم إزالتها من المسار القديم.'}
            </span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={folderSwitchMode === 'initialize'}
            disabled={dataFolder.isEnvOverridden || switchingFolder}
            onClick={() => setFolderSwitchMode('initialize')}
            style={{
              textAlign: 'right',
              padding: '14px 16px',
              borderRadius: 'var(--radius-md)',
              border:
                folderSwitchMode === 'initialize'
                  ? '2px solid var(--primary)'
                  : '1px solid var(--border)',
              background: folderSwitchMode === 'initialize' ? 'var(--elevated)' : 'var(--surface)',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 800, fontSize: 15 }}>
                التهيئة أو الاستخدام من المجلد المحدّد
              </span>
              {folderSwitchMode === 'initialize' && <Check size={16} color="var(--primary)" />}
            </div>
            <span style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6 }}>
              الاعتماد على محتوى المجلد الهدف (التحقق من بياناته إن وُجدت، أو تهيئته بملف التعريف
              وبداية جديدة إن كان فارغاً).
            </span>
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={
              dataFolder.isEnvOverridden ||
              switchingFolder ||
              !targetFolderInput.trim() ||
              targetFolderInput.trim() === dataFolder.dataRoot ||
              (inspectResult !== null && !inspectResult.verification.ok)
            }
            onClick={handleSwitchDataFolder}
            style={{ height: 42, padding: '0 20px' }}
          >
            {switchingFolder ? (
              <Loader2 size={16} className="spin-icon" />
            ) : (
              <ArrowRightLeft size={16} />
            )}
            <span>
              {switchingFolder
                ? 'جاري التحقق وتبديل المجلد...'
                : 'تطبيق وتغيير مجلد البيانات'}
            </span>
          </button>
        </div>
      </section>

      {/* Open-Source & Free Notice */}
      <section
        className="surface-card"
        style={{
          marginTop: 24,
          padding: 22,
          background: 'linear-gradient(135deg, var(--surface) 0%, var(--elevated) 100%)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
        }}
      >
        <div style={{ flex: '1 1 360px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <HeartHandshake size={18} color="var(--primary)" />
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--primary)' }}>
              برنامج مفتوح المصدر ومجاني للجميع
            </h2>
          </div>
          <p style={{ margin: 0, fontSize: 14.5, color: 'var(--text)', lineHeight: 1.75 }}>
            هذا البرنامج مفتوح المصدر ومجاني بالكامل للجميع؛ يمكنك استخدامه، مشاركته، والاطّلاع على
            شيفرته المصدرية أو المساهمة في تطويره عبر GitHub.
          </p>
        </div>

        <a
          href={GITHUB_REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-secondary"
          style={{ height: 42, padding: '0 18px' }}
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12Z" />
          </svg>
          <span>neon-x-hub/shatibi</span>
          <ExternalLink size={14} />
        </a>
      </section>
    </main>
  );
}
