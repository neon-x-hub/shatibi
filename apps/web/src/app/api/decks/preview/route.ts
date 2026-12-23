import { NextRequest, NextResponse } from 'next/server';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../../_utils';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { deckService } = await getAppContainer();
    const preview = await deckService.previewPartitions({
      mushafId: body.mushafId,
      partitioningConfig: body.partitioningConfig ?? { strategy: 'thumun' },
    });
    return NextResponse.json(preview);
  } catch (err) {
    return handleApiError(err);
  }
}
