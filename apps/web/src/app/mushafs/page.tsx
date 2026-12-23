import React from 'react';
import Link from 'next/link';
import { BookOpen, Cloud, HardDrive, Upload } from 'lucide-react';
import { RIWAYAH_LABELS_AR, SCHEME_LABELS_AR } from '@/domain/quran/types';
import { getAppContainer } from '@/infrastructure/container';

export const dynamic = 'force-dynamic';

export default async function MushafsCatalogPage() {
  const { mushafRepo } = await getAppContainer();
  const mushafs = await mushafRepo.findAll();

  return (
    <main className="page-container">
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: 16,
          marginBottom: 28,
        }}
      >
        <div>
          <h1 style={{ margin: '0 0 6px 0', fontSize: 28, fontWeight: 800, color: 'var(--primary)' }}>
            مكتبة المصاحف الشريفة
          </h1>
          <p style={{ margin: 0, color: 'var(--muted)', fontSize: 15.5 }}>
            تصفّح الطبعات المتوفرة وفق رواياتها وأنظمة عدّ الآيات، أو استورد مصحفاً جديداً بصيغة حزمة
            قياسية (.zip).
          </p>
        </div>

        <Link href="/mushafs/new" className="btn btn-primary" style={{ height: 42, padding: '0 20px' }}>
          <Upload size={16} />
          استيراد مصحف جديد
        </Link>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
          gap: 22,
        }}
      >
        {mushafs.map((m) => (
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
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                  <span
                    className="badge"
                    style={{
                      fontSize: 11.5,
                      background: m.pagesDelivery === 'remote' ? 'var(--accent-soft)' : 'var(--elevated)',
                    }}
                  >
                    {m.pagesDelivery === 'remote' ? (
                      <>
                        <Cloud size={12} /> صفحات مستضافة سحابياً
                      </>
                    ) : (
                      <>
                        <HardDrive size={12} /> صفحات محلية
                      </>
                    )}
                  </span>
                </div>

                <h2 style={{ margin: '0 0 6px 0', fontSize: 20, fontWeight: 800, color: 'var(--text)' }}>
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
                </div>
              </div>
            </div>

            <div style={{ padding: 18, flex: 1, display: 'flex', flexDirection: 'column', gap: 14 }}>
              {m.description && (
                <p style={{ margin: 0, fontSize: 14, color: 'var(--muted)', lineHeight: 1.7 }}>
                  {m.description}
                </p>
              )}

              <div
                style={{
                  marginTop: 'auto',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <Link
                  href={`/mushafs/${m.id}`}
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                >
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
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
