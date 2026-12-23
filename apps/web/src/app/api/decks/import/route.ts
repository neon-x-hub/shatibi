import { NextRequest, NextResponse } from 'next/server';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../../_utils';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const bundle = body?.bundle ?? body;
    const mushafIdOverride =
      typeof body?.mushafIdOverride === 'string' && body.mushafIdOverride
        ? body.mushafIdOverride
        : undefined;
    const titleOverride =
      typeof body?.titleOverride === 'string' && body.titleOverride.trim()
        ? body.titleOverride.trim()
        : undefined;

    const { deckService } = await getAppContainer();
    const result = await deckService.importDeckBundle(bundle, {
      mushafIdOverride,
      titleOverride,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
