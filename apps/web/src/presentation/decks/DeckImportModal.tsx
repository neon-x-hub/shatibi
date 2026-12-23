'use client';

import React, { useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AlertTriangle, FileJson, FileUp, X } from 'lucide-react';
import { decodeDeckExportBundle } from '@/application/deck-export-codec';
import { DeckExportBundle } from '@/application/services';
import { MushafRecord } from '@/domain/deck/entities';
import { RIWAYAH_LABELS_AR, SCHEME_LABELS_AR } from '@/domain/quran/types';

export interface DeckImportModalProps {
  mushafs: MushafRecord[];
  onImported: () => Promise<void> | void;
}

export function DeckImportModal({ mushafs, onImported }: DeckImportModalProps) {
  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [bundle, setBundle] = useState<DeckExportBundle | null>(null);
  const [targetMushafId, setTargetMushafId] = useState<string>('');
  const [titleOverride, setTitleOverride] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const selectedMushaf = useMemo(
    () => mushafs.find((m) => m.id === targetMushafId) ?? null,
    [mushafs, targetMushafId]
  );

  const resetState = () => {
    setFileName(null);
    setBundle(null);
    setTargetMushafId(mushafs[0]?.id ?? '');
    setTitleOverride('');
    setErrorMsg(null);
    setImporting(false);
  };

  const handleFileChange = async (file: File | null) => {
    setErrorMsg(null);
    if (!file) {
      setFileName(null);
      setBundle(null);
      return;
    }

    try {
      const text = await file.text();
      const parsed = decodeDeckExportBundle(JSON.parse(text));
      if (!parsed || parsed.schemaVersion !== '1.0' || !parsed.deck || !Array.isArray(parsed.cards)) {
        throw new Error('تنسيق الملف غير متوافق مع حزمة ورد الشاطبي (.json).');
      }
      setFileName(file.name);
      setBundle(parsed);
      setTitleOverride('');
      const matched = parsed.mushafHint?.slug
        ? mushafs.find((m) => m.slug === parsed.mushafHint?.slug)
        : undefined;
      setTargetMushafId(matched?.id ?? mushafs[0]?.id ?? '');
    } catch (err) {
      setBundle(null);
      setFileName(null);
      setErrorMsg(err instanceof Error ? err.message : 'تعذّر قراءة ملف JSON.');
    }
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle) {
      setErrorMsg('يرجى اختيار ملف ورد (.json) أولاً.');
      return;
    }
    if (!targetMushafId) {
      setErrorMsg('يرجى اختيار المصحف المستهدف.');
      return;
    }

    setImporting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/decks/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bundle,
          mushafIdOverride: targetMushafId,
          titleOverride: titleOverride.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'تعذّر استيراد الورد.');
        return;
      }
      await onImported();
      setOpen(false);
      resetState();
    } catch {
      setErrorMsg('حدث خطأ أثناء الاتصال بالخادم.');
    } finally {
      setImporting(false);
    }
  };

  const schemeMismatch =
    bundle?.mushafHint &&
    selectedMushaf &&
    bundle.mushafHint.numberingScheme !== selectedMushaf.numberingScheme;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) resetState();
      }}
    >
      <Dialog.Trigger asChild>
        <button type="button" className="btn btn-secondary">
          <FileUp size={15} />
          <span>استيراد ورد</span>
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(18, 51, 37, 0.45)',
            zIndex: 70,
          }}
        />
        <Dialog.Content
          dir="rtl"
          className="surface-card"
          style={{
            position: 'fixed',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            width: 500,
            maxWidth: '93vw',
            maxHeight: '90vh',
            overflowY: 'auto',
            padding: 22,
            zIndex: 75,
            outline: 'none',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 14,
            }}
          >
            <Dialog.Title style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--primary)' }}>
              استيراد ورد محفوظ (.json)
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ width: 32, height: 32, padding: 0 }}
                aria-label="إغلاق"
              >
                <X size={18} />
              </button>
            </Dialog.Close>
          </div>

          <Dialog.Description
            style={{ margin: '0 0 16px 0', fontSize: 13.5, color: 'var(--muted)', lineHeight: 1.7 }}
          >
            استعد ورداً مصدّراً بجميع بطاقاته، جدولة FSRS، وسجل المراجعات (مفيد للنسخ الاحتياطي أو
            نقل ملف الطالب بين الأجهزة).
          </Dialog.Description>

          <form onSubmit={handleImport} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <label
              htmlFor="deck-json-upload"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                padding: '20px 14px',
                borderRadius: 'var(--radius-md)',
                border: bundle ? '2px solid var(--primary)' : '2px dashed var(--border)',
                background: bundle ? 'var(--elevated)' : 'var(--bg)',
                cursor: 'pointer',
              }}
            >
              <FileJson size={26} color="var(--primary)" />
              <span style={{ fontWeight: 700, fontSize: 14 }}>
                {fileName ?? 'اضغط لاختيار ملف الورد (.json)'}
              </span>
              {bundle && (
                <span style={{ fontSize: 12.5, color: 'var(--primary)' }}>
                  «{bundle.deck.title}» • {bundle.cards.length} بطاقة • {bundle.reviews?.length ?? 0}{' '}
                  مراجعة
                </span>
              )}
              <input
                id="deck-json-upload"
                type="file"
                accept=".json,application/json"
                style={{ display: 'none' }}
                onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
              />
            </label>

            {bundle && (
              <>
                <div>
                  <label
                    htmlFor="import-deck-title"
                    style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 4 }}
                  >
                    اسم الورد بعد الاستيراد (اختياري):
                  </label>
                  <input
                    id="import-deck-title"
                    type="text"
                    className="input-field"
                    placeholder={bundle.deck.title}
                    value={titleOverride}
                    onChange={(e) => setTitleOverride(e.target.value)}
                  />
                </div>

                <div>
                  <label
                    htmlFor="import-deck-mushaf"
                    style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 4 }}
                  >
                    المصحف المرتبط:
                  </label>
                  <select
                    id="import-deck-mushaf"
                    className="select-field"
                    value={targetMushafId}
                    onChange={(e) => setTargetMushafId(e.target.value)}
                  >
                    {mushafs.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title} ({RIWAYAH_LABELS_AR[m.riwayah]} • {SCHEME_LABELS_AR[m.numberingScheme]})
                      </option>
                    ))}
                  </select>
                </div>

                {schemeMismatch && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 8,
                      padding: 10,
                      borderRadius: 8,
                      background: 'var(--warning-soft)',
                      color: 'var(--warning)',
                      fontSize: 12.5,
                      lineHeight: 1.6,
                    }}
                  >
                    <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>
                      ملف الورد أُنشئ بعدٍّ مختلف ({SCHEME_LABELS_AR[bundle.mushafHint!.numberingScheme]}
                      )، وسيتم تحويل مواضع الآيات تلقائياً لتوافق عدّ المصحف المختار.
                    </span>
                  </div>
                )}
              </>
            )}

            {errorMsg && (
              <div
                style={{
                  padding: 10,
                  borderRadius: 8,
                  background: 'var(--danger-soft)',
                  color: 'var(--danger)',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                {errorMsg}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 4 }}>
              <Dialog.Close asChild>
                <button type="button" className="btn btn-secondary">
                  إلغاء
                </button>
              </Dialog.Close>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!bundle || !targetMushafId || importing}
              >
                {importing ? 'جاري الاستيراد...' : 'استيراد الورد'}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
