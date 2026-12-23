'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { MushafRecord } from '@/domain/deck/entities';
import { BrandLoadingState } from '@/presentation/design-system/LoadingShimmer';
import {
  HizbNavOption,
  MushafSpreadViewer,
  SurahNavOption,
} from '@/presentation/mushaf-player/MushafSpreadViewer';

function MushafPreviewInner() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const initialPage = Number(searchParams.get('page')) || 1;

  const [mushaf, setMushaf] = useState<MushafRecord | null>(null);
  const [surahs, setSurahs] = useState<SurahNavOption[]>([]);
  const [hizbs, setHizbs] = useState<HizbNavOption[]>([]);
  const [currentPage, setCurrentPage] = useState<number>(initialPage);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/mushafs/${params.id}`)
      .then(async (r) => {
        if (!r.ok) throw new Error('لم يُعثر على المصحف المطلوب.');
        return r.json();
      })
      .then((data) => {
        if (cancelled) return;
        setMushaf(data.mushaf);
        setSurahs(data.surahs ?? []);
        setHizbs(data.hizbs ?? []);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });

    return () => {
      cancelled = true;
    };
  }, [params.id]);

  if (error) {
    return (
      <main className="page-container">
        <div className="surface-card" style={{ padding: 24, color: 'var(--danger)' }}>
          {error}
        </div>
      </main>
    );
  }

  if (!mushaf) {
    return (
      <main className="page-container">
        <BrandLoadingState text="جاري تحميل بيانات المصحف الشريف..." />
      </main>
    );
  }

  return (
    <MushafSpreadViewer
      mushaf={mushaf}
      mode="preview"
      currentPage={currentPage}
      onPageChange={setCurrentPage}
      surahOptions={surahs}
      hizbOptions={hizbs}
    />
  );
}

export default function MushafPreviewPage() {
  return (
    <Suspense
      fallback={
        <main className="page-container">
          <BrandLoadingState text="جاري تحميل المصحف..." />
        </main>
      }
    >
      <MushafPreviewInner />
    </Suspense>
  );
}
