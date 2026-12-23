import { NextRequest, NextResponse } from 'next/server';
import { encodeDeckExportBundle } from '@/application/deck-export-codec';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../../../_utils';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { deckService } = await getAppContainer();
    const bundle = await deckService.exportDeckBundle(id);
    const compact = encodeDeckExportBundle(bundle);

    const safeAscii = bundle.deck.title
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const fileName = `${safeAscii || `shatibi-deck-${id}`}.json`;
    const utf8Name = `${encodeURIComponent(bundle.deck.title.trim() || id)}.json`;

    return new NextResponse(JSON.stringify(compact), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${fileName}"; filename*=UTF-8''${utf8Name}`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
