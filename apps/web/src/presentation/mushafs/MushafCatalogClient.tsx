'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as Dialog from '@radix-ui/react-dialog';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Cloud,
  Download,
  HardDrive,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import { MushafRecord } from '@/domain/deck/entities';
import { RIWAYAH_LABELS_AR, SCHEME_LABELS_AR } from '@/domain/quran/types';
import type { MushafDownloadProgress } from '@/infrastructure/mushaf/release-downloader';
import { clearMushafSpreadCache } from '@/presentation/mushaf-player/MushafSpreadViewer';

function formatBytesAr(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} ك.ب`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} م.ب`;
}

export interface MushafCatalogClientProps {
  initialMushafs: MushafRecord[];
  initialDependentDeckCounts: Record<string, number>;
  initialDownloadStates: Record<string, MushafDownloadProgress>;
}

export function MushafCatalogClient({
  initialMushafs,
  initialDependentDeckCounts,
  initialDownloadStates,
}: MushafCatalogClientProps) {
  const router = useRouter();
  const [mushafs, setMushafs] = useState<MushafRecord[]>(initialMushafs);
  const [deckCounts, setDeckCounts] = useState<Record<string, number>>(initialDependentDeckCounts);
  const [downloads, setDownloads] =
    useState<Record<string, MushafDownloadProgress>>(initialDownloadStates);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<MushafRecord | null>(null);
  const [cascadeChecked, setCascadeChecked] = useState(false);

  const streamsRef = useRef<Map<string, EventSource>>(new Map());

  const refreshList = useCallback(async () => {
    try {
      const res = await fetch('/api/mushafs');
      if (!res.ok) return;
      const data = (await res.json()) as {
        mushafs: MushafRecord[];
        dependentDeckCounts?: Record<string, number>;
        downloadStates?: Record<string, MushafDownloadProgress>;
      };
      setMushafs(data.mushafs);
      if (data.dependentDeckCounts) setDeckCounts(data.dependentDeckCounts);
      if (data.downloadStates) setDownloads(data.downloadStates);
    } catch {
      // ignore transient refresh failure
    }
  }, []);

  const attachDownloadStream = useCallback(
    (mushafId: string) => {
      if (streamsRef.current.has(mushafId)) return;
      const es = new EventSource(`/api/mushafs/${mushafId}/download?stream=true`);
      streamsRef.current.set(mushafId, es);

      es.onmessage = (event) => {
        try {
          const progress = JSON.parse(event.data) as MushafDownloadProgress;
          setDownloads((prev) => ({ ...prev, [mushafId]: progress }));
          if (
            progress.phase === 'complete' ||
            progress.phase === 'error' ||
            progress.phase === 'cancelled'
          ) {
            es.close();
            streamsRef.current.delete(mushafId);
            clearMushafSpreadCache();
            void refreshList();
            router.refresh();
            if (progress.phase === 'complete') {
              setFeedback({
                kind: 'success',
                message: 'اكتمل تحميل صفحات المصحف بالكامل، وأصبح متاحاً للتصفح دون إنترنت.',
              });
            } else if (progress.phase === 'error' && progress.errorMessage) {
              setFeedback({ kind: 'error', message: progress.errorMessage });
            }
          }
        } catch {
          // ignore malformed SSE event
        }
      };

      es.onerror = () => {
        es.close();
        streamsRef.current.delete(mushafId);
      };
    },
    [refreshList, router]
  );

  useEffect(() => {
    for (const [id, st] of Object.entries(initialDownloadStates)) {
      if (st.phase === 'downloading' || st.phase === 'extracting' || st.phase === 'verifying') {
        attachDownloadStream(id);
      }
    }
    return () => {
      for (const es of streamsRef.current.values()) {
        es.close();
      }
      streamsRef.current.clear();
    };
  }, [attachDownloadStream, initialDownloadStates]);

  const handleStartDownload = async (m: MushafRecord) => {
    setFeedback(null);
    setBusyId(m.id);
    try {
      const res = await fetch(`/api/mushafs/${m.id}/download`, { method: 'POST' });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'تعذّر بدء تحميل المصحف.');
      }
      if (data?.progress) {
        setDownloads((prev) => ({ ...prev, [m.id]: data.progress }));
      }
      attachDownloadStream(m.id);
    } catch (err) {
      setFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : 'تعذّر بدء تحميل المصحف.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelDownload = async (m: MushafRecord) => {
    setBusyId(m.id);
    try {
      await fetch(`/api/mushafs/${m.id}/download?action=cancel`, { method: 'DELETE' });
      streamsRef.current.get(m.id)?.close();
      streamsRef.current.delete(m.id);
      await refreshList();
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteOfflinePages = async (m: MushafRecord) => {
    setFeedback(null);
    setBusyId(m.id);
    try {
      const res = await fetch(`/api/mushafs/${m.id}/download`, { method: 'DELETE' });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'تعذّر حذف الصفحات المحمّلة.');
      }
      clearMushafSpreadCache();
      await refreshList();
      router.refresh();
      setFeedback({
        kind: 'success',
        message: `تم حذف الصفحات المحمّلة من "${m.title}" مع الإبقاء على المصحف والأوراد.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : 'تعذّر حذف الصفحات المحمّلة.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteMushaf = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    const dependentCount = deckCounts[target.id] ?? 0;
    if (dependentCount > 0 && !cascadeChecked) return;

    setBusyId(target.id);
    setFeedback(null);
    try {
      const url =
        dependentCount > 0
          ? `/api/mushafs/${target.id}?cascade=true`
          : `/api/mushafs/${target.id}`;
      const res = await fetch(url, { method: 'DELETE' });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'تعذّر حذف المصحف.');
      }
      clearMushafSpreadCache();
      setDeleteTarget(null);
      setCascadeChecked(false);
      await refreshList();
      router.refresh();
      setFeedback({
        kind: 'success',
        message: `تم حذف "${target.title}" من المكتبة بنجاح.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : 'تعذّر حذف المصحف.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      {feedback && (
        <div
          role="status"
          className="surface-card"
          style={{
            padding: '12px 16px',
            marginBottom: 18,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            borderColor: feedback.kind === 'success' ? 'var(--success)' : 'var(--danger)',
            background: feedback.kind === 'success' ? 'var(--success-soft)' : 'var(--danger-soft)',
            color: feedback.kind === 'success' ? 'var(--success)' : 'var(--danger)',
            fontWeight: 600,
            fontSize: 14,
          }}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ width: 28, height: 28, padding: 0 }}
            onClick={() => setFeedback(null)}
            aria-label="إغلاق التنبيه"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {mushafs.length === 0 ? (
        <div className="surface-card" style={{ padding: 36, textAlign: 'center', color: 'var(--muted)' }}>
          لا توجد مصاحف مسجّلة حالياً. يمكنك استيراد مصحف جديد بصيغة <code>.zip</code>.
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))',
            gap: 22,
          }}
        >
          {mushafs.map((m) => {
            const dl = downloads[m.id];
            const isDownloading =
              dl &&
              (dl.phase === 'downloading' ||
                dl.phase === 'extracting' ||
                dl.phase === 'verifying');
            const isDownloadedComplete =
              m.pagesDelivery === 'local' || m.localPagesStatus === 'complete';
            const canDownloadFull =
              m.pagesDelivery === 'remote' &&
              !isDownloadedComplete &&
              Boolean(m.release?.url);
            const canDeleteOffline =
              m.pagesDelivery === 'remote' && isDownloadedComplete;
            const dlPercent = isDownloading
              ? dl.phase === 'extracting' && dl.totalPages > 0
                ? Math.round((dl.extractedPages / dl.totalPages) * 100)
                : dl.totalBytes > 0
                ? Math.min(100, Math.round((dl.receivedBytes / dl.totalBytes) * 100))
                : 0
              : 0;

            return (
              <article
                key={m.id}
                className="surface-card"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  overflow: 'hidden',
                  transition: 'transform 160ms var(--ease-out), box-shadow 160ms var(--ease-out)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    gap: 16,
                    padding: 18,
                    background: 'linear-gradient(135deg, var(--surface) 0%, var(--bg) 100%)',
                    borderBottom: '1px solid var(--border-subtle)',
                  }}
                >
                  <div
                    style={{
                      width: 96,
                      height: 138,
                      flexShrink: 0,
                      borderRadius: 8,
                      overflow: 'hidden',
                      border: '1px solid var(--border)',
                      boxShadow: 'var(--shadow-sm)',
                      background: 'var(--elevated)',
                    }}
                  >
                    <img
                      src={`/api/mushafs/${m.id}/cover`}
                      alt={`غلاف ${m.title}`}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                        marginBottom: 6,
                      }}
                    >
                      <span
                        className="badge"
                        style={{
                          fontSize: 11.5,
                          background: isDownloadedComplete
                            ? 'var(--success-soft)'
                            : 'var(--accent-soft)',
                          color: isDownloadedComplete ? 'var(--success)' : 'var(--text)',
                        }}
                      >
                        {m.pagesDelivery === 'local' ? (
                          <>
                            <HardDrive size={12} /> صفحات محلية مدمجة
                          </>
                        ) : isDownloadedComplete ? (
                          <>
                            <CheckCircle2 size={12} /> محمّل بالكامل (دون إنترنت)
                          </>
                        ) : (
                          <>
                            <Cloud size={12} /> صفحات مستضافة سحابياً
                          </>
                        )}
                      </span>

                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{
                          width: 28,
                          height: 28,
                          padding: 0,
                          color: 'var(--muted)',
                        }}
                        title="حذف المصحف"
                        aria-label={`حذف ${m.title}`}
                        disabled={busyId === m.id}
                        onClick={() => {
                          setCascadeChecked(false);
                          setDeleteTarget(m);
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    <h2
                      style={{
                        margin: '0 0 6px 0',
                        fontSize: 19.5,
                        fontWeight: 800,
                        color: 'var(--text)',
                      }}
                    >
                      {m.title}
                    </h2>

                    {m.attribution?.calligrapher && (
                      <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 8 }}>
                        خطّاط الطبعة: {m.attribution.calligrapher}
                      </div>
                    )}

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      <span className="badge">{RIWAYAH_LABELS_AR[m.riwayah]}</span>
                      <span className="badge">{SCHEME_LABELS_AR[m.numberingScheme]}</span>
                      <span className="badge">{m.pageCount} صفحة</span>
                      {m.pagesDelivery === 'remote' && m.release?.size ? (
                        <span className="badge">
                          {isDownloadedComplete && m.localPagesSizeBytes
                            ? formatBytesAr(m.localPagesSizeBytes)
                            : formatBytesAr(m.release.size)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div style={{ padding: 18, flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {m.description && (
                    <p style={{ margin: 0, fontSize: 14, color: 'var(--muted)', lineHeight: 1.7 }}>
                      {m.description}
                    </p>
                  )}

                  {isDownloading && (
                    <div
                      style={{
                        padding: 10,
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--bg)',
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          fontSize: 12.5,
                          fontWeight: 700,
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <Loader2 size={13} className="spin-icon" color="var(--primary)" />
                          {dl.phase === 'downloading'
                            ? `جاري التحميل... ${formatBytesAr(dl.receivedBytes)}${
                                dl.totalBytes ? ` / ${formatBytesAr(dl.totalBytes)}` : ''
                              }`
                            : dl.phase === 'verifying'
                            ? 'جاري التحقق من سلامة الصفحات...'
                            : `جاري فك الضغط (${dl.extractedPages} / ${dl.totalPages})...`}
                        </span>
                        <span>{dlPercent}%</span>
                      </div>
                      <div
                        style={{
                          height: 6,
                          borderRadius: 999,
                          background: 'var(--elevated)',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            height: '100%',
                            width: `${dlPercent}%`,
                            background: 'var(--primary)',
                            transition: 'width 180ms var(--ease-out)',
                          }}
                        />
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{ height: 26, padding: '0 8px', fontSize: 12, color: 'var(--danger)' }}
                          onClick={() => handleCancelDownload(m)}
                        >
                          إلغاء التحميل
                        </button>
                      </div>
                    </div>
                  )}

                  <div
                    style={{
                      marginTop: 'auto',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Link href={`/mushafs/${m.id}`} className="btn btn-primary" style={{ flex: 1 }}>
                        <BookOpen size={16} />
                        معاينة وتصفح المصحف
                      </Link>
                      <Link
                        href={`/decks/new?mushafId=${encodeURIComponent(m.id)}`}
                        className="btn btn-secondary"
                      >
                        إنشاء ورد حفظ
                      </Link>
                    </div>

                    {!isDownloading && canDownloadFull && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ width: '100%', height: 36, fontSize: 13 }}
                        disabled={busyId === m.id}
                        onClick={() => handleStartDownload(m)}
                      >
                        <Download size={15} />
                        <span>
                          تحميل كامل للاستخدام دون إنترنت
                          {m.release?.size ? ` (${formatBytesAr(m.release.size)})` : ''}
                        </span>
                      </button>
                    )}

                    {!isDownloading && canDeleteOffline && (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{
                          width: '100%',
                          height: 34,
                          fontSize: 12.5,
                          color: 'var(--muted)',
                        }}
                        disabled={busyId === m.id}
                        onClick={() => handleDeleteOfflinePages(m)}
                      >
                        <Trash2 size={14} />
                        <span>
                          حذف الصفحات المحمّلة (العودة للتحميل السحابي عند التصفح)
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Dialog.Root
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
            setCascadeChecked(false);
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0, 0, 0, 0.45)',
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
              width: 'min(440px, 92vw)',
              padding: 22,
              zIndex: 80,
              boxShadow: 'var(--shadow-md)',
            }}
          >
            <Dialog.Title style={{ margin: '0 0 8px 0', fontSize: 18, fontWeight: 800 }}>
              تأكيد حذف المصحف
            </Dialog.Title>
            {deleteTarget && (
              <>
                <Dialog.Description
                  style={{ margin: '0 0 14px 0', fontSize: 14, color: 'var(--muted)', lineHeight: 1.7 }}
                >
                  هل تريد حذف <strong>{deleteTarget.title}</strong> وجميع ملفاته وعلاماته المرجعية من
                  المكتبة؟
                </Dialog.Description>

                {(deckCounts[deleteTarget.id] ?? 0) > 0 && (
                  <div
                    style={{
                      padding: 12,
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--danger-soft)',
                      color: 'var(--danger)',
                      fontSize: 13,
                      marginBottom: 14,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, marginBottom: 6 }}>
                      <AlertTriangle size={15} />
                      <span>
                        تحذير: يوجد {deckCounts[deleteTarget.id]} ورد حفظ مرتبط بهذا المصحف.
                      </span>
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={cascadeChecked}
                        onChange={(e) => setCascadeChecked(e.target.checked)}
                      />
                      <span>نعم، احذف المصحف وجميع الأوراد والبطاقات المرتبطة به أيضاً.</span>
                    </label>
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setDeleteTarget(null)}
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    className="btn"
                    style={{ background: 'var(--danger)', color: '#fff' }}
                    disabled={
                      busyId === deleteTarget.id ||
                      ((deckCounts[deleteTarget.id] ?? 0) > 0 && !cascadeChecked)
                    }
                    onClick={handleDeleteMushaf}
                  >
                    {busyId === deleteTarget.id ? (
                      <Loader2 size={14} className="spin-icon" />
                    ) : (
                      <Trash2 size={14} />
                    )}
                    <span>تأكيد الحذف</span>
                  </button>
                </div>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
