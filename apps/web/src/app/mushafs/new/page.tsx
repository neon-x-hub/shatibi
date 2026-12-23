'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileArchive,
  ImagePlus,
  Upload,
  X,
} from 'lucide-react';
import { MushafMaskValidationReport } from '@/domain/quran/mask-validator';

/** Replace with the final published GitHub blog/doc URL when live. */
const MUSHAF_ZIP_GUIDE_URL = 'https://github.com/neon-x-hub';

export default function MushafImportPage() {
  const router = useRouter();
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);
  const [titleOverride, setTitleOverride] = useState('');
  const [descriptionOverride, setDescriptionOverride] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [validationReport, setValidationReport] = useState<MushafMaskValidationReport | null>(null);
  const [createdMushafId, setCreatedMushafId] = useState<string | null>(null);

  useEffect(() => {
    if (!coverFile) {
      setCoverPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(coverFile);
    setCoverPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [coverFile]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zipFile) {
      setErrorMsg('يرجى اختيار ملف أرشيف المصحف (.zip) أولاً.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setValidationReport(null);

    try {
      const fd = new FormData();
      fd.append('file', zipFile);
      if (titleOverride.trim()) fd.append('title', titleOverride.trim());
      if (descriptionOverride.trim()) fd.append('description', descriptionOverride.trim());
      if (coverFile) fd.append('cover', coverFile);

      const res = await fetch('/api/mushafs/import', {
        method: 'POST',
        body: fd,
      });
      const json = await res.json();

      if (!res.ok) {
        setErrorMsg(json.error || 'فشل استيراد حزمة المصحف.');
        if (json.details && typeof json.details === 'object' && 'surahMismatches' in json.details) {
          setValidationReport(json.details as MushafMaskValidationReport);
        }
        return;
      }

      setValidationReport(json.validation);
      setCreatedMushafId(json.mushaf.id);
      setTimeout(() => {
        router.push(`/mushafs/${json.mushaf.id}`);
      }, 1200);
    } catch {
      setErrorMsg('تعذّر إرسال حزمة المصحف إلى الخادم.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="page-container" style={{ maxWidth: 820 }}>
      <div style={{ marginBottom: 20 }}>
        <Link href="/mushafs" style={{ fontSize: 13.5, color: 'var(--muted)' }}>
          ← العودة إلى مكتبة المصاحف
        </Link>
        <h1 style={{ margin: '8px 0 6px 0', fontSize: 28, fontWeight: 800, color: 'var(--primary)' }}>
          استيراد مصحف شريف جديد
        </h1>
        <p style={{ margin: 0, color: 'var(--muted)', fontSize: 15 }}>
          ارفَع حزمة المصحف بصيغة <code>.zip</code> ليتم التحقق منها وإضافتها إلى مكتبتك.
        </p>
      </div>

      {/* Minimal Documentation Link Callout */}
      <div
        className="surface-card"
        style={{
          padding: '13px 18px',
          marginBottom: 22,
          background: 'var(--elevated)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14 }}>
          <BookOpen size={17} color="var(--primary)" />
          <span>
            لمعرفة طريقة تجهيز وهيكلة حزمة المصحف (<code>.zip</code>) المتوافقة مع المنصة، راجع
            الدليل التفصيلي المنشور على GitHub.
          </span>
        </div>
        <a
          href={MUSHAF_ZIP_GUIDE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-secondary"
          style={{ height: 32, padding: '0 12px', fontSize: 13 }}
        >
          دليل إعداد المصحف على GitHub
          <ExternalLink size={13} />
        </a>
      </div>

      <form onSubmit={handleSubmit} className="surface-card" style={{ padding: 24 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* 1. ZIP Package Picker */}
          <div>
            <label
              htmlFor="zip-upload"
              style={{ display: 'block', fontWeight: 700, marginBottom: 8, fontSize: 15 }}
            >
              ملف حزمة المصحف (.zip) *
            </label>
            <label
              htmlFor="zip-upload"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                padding: '28px 20px',
                border: zipFile ? '2px solid var(--primary)' : '2px dashed var(--border)',
                borderRadius: 'var(--radius-md)',
                background: zipFile ? 'var(--elevated)' : 'var(--bg)',
                cursor: 'pointer',
                transition: 'all 150ms var(--ease-out)',
              }}
            >
              <FileArchive size={30} color="var(--primary)" />
              <span style={{ fontWeight: 700, fontSize: 15 }}>
                {zipFile ? zipFile.name : 'اضغط لاختيار ملف .zip من جهازك'}
              </span>
              <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                {zipFile
                  ? `الحجم: ${(zipFile.size / (1024 * 1024)).toFixed(2)} ميجابايت — اضغط لتغيير الملف`
                  : 'أرشيف المصحف المضغوط (.zip)'}
              </span>
              <input
                id="zip-upload"
                type="file"
                accept=".zip,application/zip"
                style={{ display: 'none' }}
                onChange={(e) => setZipFile(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>

          {/* 2. Title Override & Styled Cover Upload */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: 18,
              alignItems: 'start',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <label
                  htmlFor="title-override"
                  style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 14 }}
                >
                  عنوان مخصّص للمصحف (اختياري)
                </label>
                <input
                  id="title-override"
                  type="text"
                  className="input-field"
                  placeholder="يُعتمد العنوان داخل الحزمة إن تُرك فارغاً"
                  value={titleOverride}
                  onChange={(e) => setTitleOverride(e.target.value)}
                />
              </div>

              <div>
                <label
                  htmlFor="desc-override"
                  style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 14 }}
                >
                  وصف إضافي للطبعة (اختياري)
                </label>
                <textarea
                  id="desc-override"
                  rows={3}
                  className="textarea-field"
                  placeholder="نبذة مختصرة عن الطبعة ومصدرها..."
                  value={descriptionOverride}
                  onChange={(e) => setDescriptionOverride(e.target.value)}
                />
              </div>
            </div>

            {/* Custom Styled Cover Upload Field */}
            <div>
              <span style={{ display: 'block', fontWeight: 600, marginBottom: 6, fontSize: 14 }}>
                صورة غلاف بديلة (اختياري)
              </span>

              <div
                style={{
                  position: 'relative',
                  border: coverFile ? '1.5px solid var(--primary)' : '1.5px dashed var(--border)',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg)',
                  padding: 16,
                  minHeight: 158,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {coverFile && coverPreviewUrl ? (
                  <div
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 14,
                    }}
                  >
                    <img
                      src={coverPreviewUrl}
                      alt="معاينة الغلاف"
                      style={{
                        width: 74,
                        height: 106,
                        objectFit: 'cover',
                        borderRadius: 6,
                        border: '1px solid var(--border)',
                        boxShadow: 'var(--shadow-sm)',
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: 13.5,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {coverFile.name}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                        {(coverFile.size / 1024).toFixed(0)} كيلوبايت
                      </div>
                      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                        <label
                          htmlFor="cover-upload"
                          className="btn btn-secondary"
                          style={{ height: 30, padding: '0 10px', fontSize: 12 }}
                        >
                          تغيير الصورة
                        </label>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{ height: 30, padding: '0 8px', fontSize: 12, color: 'var(--danger)' }}
                          onClick={() => setCoverFile(null)}
                        >
                          <X size={13} /> إزالة
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <label
                    htmlFor="cover-upload"
                    style={{
                      width: '100%',
                      height: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      cursor: 'pointer',
                      textAlign: 'center',
                      padding: '12px 8px',
                    }}
                  >
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: '50%',
                        background: 'var(--elevated)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <ImagePlus size={20} color="var(--primary)" />
                    </div>
                    <span style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--text)' }}>
                      اختر صورة غلاف للمصحف
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                      PNG أو WebP أو JPG (يُستخدم غلاف الحزمة افتراضياً)
                    </span>
                  </label>
                )}

                <input
                  id="cover-upload"
                  type="file"
                  accept="image/png,image/webp,image/jpeg"
                  style={{ display: 'none' }}
                  onChange={(e) => setCoverFile(e.target.files?.[0] ?? null)}
                />
              </div>
            </div>
          </div>

          {errorMsg && (
            <div
              style={{
                padding: 14,
                borderRadius: 8,
                background: 'var(--danger-soft)',
                color: 'var(--danger)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
              }}
            >
              <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>{errorMsg}</div>
                {validationReport && validationReport.surahMismatches.length > 0 && (
                  <div style={{ fontSize: 13, marginTop: 8 }}>
                    السور غير المطابقة للعدّ القياسي:
                    <ul style={{ margin: '6px 0 0 0', paddingRight: 18 }}>
                      {validationReport.surahMismatches.slice(0, 8).map((m) => (
                        <li key={m.surahNumber}>
                          سورة {m.surahNameAr} ({m.surahNumber}): متوقع {m.expectedCount} آية، رُصد{' '}
                          {m.detectedCount} آية.
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}

          {createdMushafId && validationReport?.valid && (
            <div
              style={{
                padding: 14,
                borderRadius: 8,
                background: 'var(--success-soft)',
                color: 'var(--success)',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <CheckCircle2 size={20} />
              <div>
                <strong>تم التحقق والاستيراد بنجاح!</strong> ({validationReport.totalPagesChecked}{' '}
                صفحة • {validationReport.totalCompletedAyahs} آية محققة في ١١٤ سورة). جاري فتح
                معاينة المصحف...
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Link href="/mushafs" className="btn btn-secondary">
              إلغاء
            </Link>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              <Upload size={16} />
              {submitting ? 'جاري فحص الأقنعة واستيراد المصحف...' : 'فحص واستيراد المصحف'}
            </button>
          </div>
        </div>
      </form>
    </main>
  );
}
