import React from 'react';
import Link from 'next/link';
import { Upload } from 'lucide-react';
import { getAppContainer } from '@/infrastructure/container';
import { MushafCatalogClient } from '@/presentation/mushafs/MushafCatalogClient';

export const dynamic = 'force-dynamic';

export default async function MushafsCatalogPage() {
  const { mushafRepo, deckRepo, mushafDownloader } = await getAppContainer();
  const [mushafs, decks] = await Promise.all([mushafRepo.findAll(), deckRepo.findAll()]);

  const dependentDeckCounts: Record<string, number> = {};
  for (const d of decks) {
    dependentDeckCounts[d.mushafId] = (dependentDeckCounts[d.mushafId] ?? 0) + 1;
  }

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
            تصفّح الطبعات المتوفرة وفق رواياتها وأنظمة عدّ الآيات، حمّلها للاستخدام دون إنترنت، أو
            استورد مصحفاً جديداً بصيغة حزمة قياسية (.zip).
          </p>
        </div>

        <Link href="/mushafs/new" className="btn btn-primary" style={{ height: 42, padding: '0 20px' }}>
          <Upload size={16} />
          استيراد مصحف جديد
        </Link>
      </div>

      <MushafCatalogClient
        initialMushafs={mushafs}
        initialDependentDeckCounts={dependentDeckCounts}
        initialDownloadStates={mushafDownloader.getAllProgress()}
      />
    </main>
  );
}
