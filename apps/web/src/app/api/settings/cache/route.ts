import { NextResponse } from 'next/server';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../../_utils';

export async function GET() {
  try {
    const { mushafDiskCache } = await getAppContainer();
    const cacheStats = await mushafDiskCache.getStats();
    return NextResponse.json({ cacheStats });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE() {
  try {
    const { mushafDiskCache } = await getAppContainer();
    const cacheStats = await mushafDiskCache.clear();
    return NextResponse.json({ cacheStats });
  } catch (err) {
    return handleApiError(err);
  }
}
