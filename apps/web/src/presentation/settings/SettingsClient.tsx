'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Loader2, Save } from 'lucide-react';
import { AppLanguage, MushafDiskCacheMode, ThemeMode, UserSettings } from '@/domain/deck/entities';
import type {
  DataFolderStatusSummary,
  DataFolderSwitchMode,
} from '@/infrastructure/container';
import type { MushafDiskCacheStats } from '@/infrastructure/mushaf/disk-cache';
import { applyThemeModeToDocument } from '@/presentation/layout/TopNavbar';
import { clearMushafSpreadCache } from '@/presentation/mushaf-player/MushafSpreadViewer';
import { OpenSourceNoticeSection } from './SettingsAboutSection';
import { LanguageSettingsSection, ThemeSettingsSection } from './SettingsAppearanceSections';
import { MushafCacheSettingsSection } from './SettingsCacheSection';
import { DataFolderSettingsSection, InspectState } from './SettingsDataFolderSection';

export interface SettingsClientProps {
  initialSettings: UserSettings;
  initialCacheStats: MushafDiskCacheStats;
  initialDataFolder: DataFolderStatusSummary;
}

export function SettingsClient({
  initialSettings,
  initialCacheStats,
  initialDataFolder,
}: SettingsClientProps) {
  const router = useRouter();

  const [language, setLanguage] = useState<AppLanguage>(initialSettings.language ?? 'ar');
  const [themeMode, setThemeMode] = useState<ThemeMode>(initialSettings.themeMode ?? 'light');
  const [cacheMode, setCacheMode] = useState<MushafDiskCacheMode>(
    initialSettings.mushafCache?.mode ?? 'disabled'
  );
  const [maxSizeMb, setMaxSizeMb] = useState<number>(
    initialSettings.mushafCache?.maxSizeMb ?? 250
  );
  const [savedSettings, setSavedSettings] = useState<UserSettings>(initialSettings);
  const [cacheStats, setCacheStats] = useState<MushafDiskCacheStats>(initialCacheStats);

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
    const savedTheme = savedSettings.themeMode ?? 'light';
    const savedMode = savedSettings.mushafCache?.mode ?? 'disabled';
    const savedMax = savedSettings.mushafCache?.maxSizeMb ?? 250;
    return (
      language !== savedLang ||
      themeMode !== savedTheme ||
      cacheMode !== savedMode ||
      maxSizeMb !== savedMax
    );
  }, [cacheMode, language, maxSizeMb, savedSettings, themeMode]);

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
          themeMode,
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
        const nextTheme = (data.settings.themeMode as ThemeMode | undefined) ?? 'light';
        setThemeMode(nextTheme);
        applyThemeModeToDocument(nextTheme);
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
        <LanguageSettingsSection language={language} onChange={setLanguage} />

        <ThemeSettingsSection
          themeMode={themeMode}
          onSelect={(mode) => {
            setThemeMode(mode);
            applyThemeModeToDocument(mode);
          }}
        />

        <MushafCacheSettingsSection
          cacheMode={cacheMode}
          maxSizeMb={maxSizeMb}
          usagePercent={usagePercent}
          cacheStats={cacheStats}
          clearingCache={clearingCache}
          onCacheModeChange={setCacheMode}
          onMaxSizeMbChange={setMaxSizeMb}
          onClearCache={handleClearCache}
        />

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

      <DataFolderSettingsSection
        dataFolder={dataFolder}
        targetFolderInput={targetFolderInput}
        folderSwitchMode={folderSwitchMode}
        inspectResult={inspectResult}
        inspectingFolder={inspectingFolder}
        switchingFolder={switchingFolder}
        moveDisabledReason={moveDisabledReason}
        onTargetFolderChange={(nextPath) => {
          setTargetFolderInput(nextPath);
          setInspectResult(null);
        }}
        onSwitchModeChange={setFolderSwitchMode}
        onInspect={handleInspectFolder}
        onSwitch={handleSwitchDataFolder}
      />

      <OpenSourceNoticeSection />
    </main>
  );
}
