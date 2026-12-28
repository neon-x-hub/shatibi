import { NextResponse } from 'next/server';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../_utils';

export async function GET() {
  try {
    const { mushafRepo, deckRepo, mushafDownloader } = await getAppContainer();
    const [mushafs, decks] = await Promise.all([mushafRepo.findAll(), deckRepo.findAll()]);
    const dependentDeckCounts: Record<string, number> = {};
    for (const d of decks) {
      dependentDeckCounts[d.mushafId] = (dependentDeckCounts[d.mushafId] ?? 0) + 1;
    }
    return NextResponse.json({
      mushafs,
      dependentDeckCounts,
      downloadStates: mushafDownloader.getAllProgress(),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
