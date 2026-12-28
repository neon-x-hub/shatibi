'use client';

import React from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  Database,
  FolderInput,
  FolderSearch,
  Loader2,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import type {
  DataFolderStatusSummary,
  DataFolderSwitchMode,
} from '@/infrastructure/container';
import type { StorageVerificationResult } from '@/infrastructure/storage/data-folder';

export interface InspectState {
  verification: StorageVerificationResult;
  isCurrent: boolean;
  isNestedWithCurrent: boolean;
}

export interface DataFolderSettingsSectionProps {
  dataFolder: DataFolderStatusSummary;
  targetFolderInput: string;
  folderSwitchMode: DataFolderSwitchMode;
  inspectResult: InspectState | null;
  inspectingFolder: boolean;
  switchingFolder: boolean;
  moveDisabledReason: string | null;
  onTargetFolderChange: (nextPath: string) => void;
  onSwitchModeChange: (mode: DataFolderSwitchMode) => void;
  onInspect: () => void;
  onSwitch: () => void;
}

export function DataFolderSettingsSection({
  dataFolder,
  targetFolderInput,
  folderSwitchMode,
  inspectResult,
  inspectingFolder,
  switchingFolder,
  moveDisabledReason,
  onTargetFolderChange,
  onSwitchModeChange,
  onInspect,
  onSwitch,
}: DataFolderSettingsSectionProps) {
  const activeCounts = dataFolder.verification.recordCounts;

  return (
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
            onChange={(e) => onTargetFolderChange(e.target.value)}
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
            onClick={onInspect}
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
              onClick={() => onTargetFolderChange(dataFolder.defaultDataRoot)}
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
          onClick={() => onSwitchModeChange('move')}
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
          onClick={() => onSwitchModeChange('initialize')}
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
          onClick={onSwitch}
          style={{ height: 42, padding: '0 20px' }}
        >
          {switchingFolder ? (
            <Loader2 size={16} className="spin-icon" />
          ) : (
            <ArrowRightLeft size={16} />
          )}
          <span>
            {switchingFolder ? 'جاري التحقق وتبديل المجلد...' : 'تطبيق وتغيير مجلد البيانات'}
          </span>
        </button>
      </div>
    </section>
  );
}
