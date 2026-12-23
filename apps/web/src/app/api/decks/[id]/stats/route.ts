import { NextRequest, NextResponse } from 'next/server';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../../../_utils';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const forecastDays = Math.max(
      7,
      Math.min(90, Number(req.nextUrl.searchParams.get('forecastDays')) || 30)
    );
    const { deckService, deckRepo, mushafRepo } = await getAppContainer();
    const [stats, deck] = await Promise.all([
      deckService.computeDeckStatistics(id, forecastDays),
      deckRepo.findById(id),
    ]);
    const mushaf = deck ? await mushafRepo.findById(deck.mushafId) : null;
    return NextResponse.json({ stats, deck, mushaf });
  } catch (err) {
    return handleApiError(err);
  }
}
