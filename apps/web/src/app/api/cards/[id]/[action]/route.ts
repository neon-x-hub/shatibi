import { NextRequest, NextResponse } from 'next/server';
import { ValidationError } from '@/domain/common/errors';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../../../_utils';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string; action: string }> }
) {
  try {
    const { id, action } = await context.params;
    const { deckService } = await getAppContainer();

    if (action === 'suspend') {
      const card = await deckService.suspendCard(id);
      return NextResponse.json({ card });
    }
    if (action === 'unsuspend') {
      const card = await deckService.unsuspendCard(id);
      return NextResponse.json({ card });
    }
    if (action === 'bury') {
      const card = await deckService.buryCard(id);
      return NextResponse.json({ card });
    }
    if (action === 'unbury') {
      const card = await deckService.unburyCard(id);
      return NextResponse.json({ card });
    }

    throw new ValidationError('UNKNOWN_CARD_ACTION', `عملية غير مدعومة: ${action}`);
  } catch (err) {
    return handleApiError(err);
  }
}
