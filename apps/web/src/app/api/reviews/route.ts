import { NextRequest, NextResponse } from 'next/server';
import { ReviewRating } from '@/domain/scheduling/types';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../_utils';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { deckService } = await getAppContainer();
    const result = await deckService.submitReview({
      idempotencyKey: String(body.idempotencyKey ?? ''),
      deckId: String(body.deckId ?? ''),
      cardId: String(body.cardId ?? ''),
      rating: body.rating as ReviewRating,
      revelationMode: body.revelationMode === 'auto' ? 'auto' : 'manual',
      durationMs: typeof body.durationMs === 'number' ? body.durationMs : undefined,
    });
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
