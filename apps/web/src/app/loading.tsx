import React from 'react';
import { BrandLoadingState } from '@/presentation/design-system/LoadingShimmer';

export default function GlobalRouteLoading() {
  return (
    <main className="page-container">
      <BrandLoadingState text="جاري تحضير الصفحة..." size="md" />
    </main>
  );
}
