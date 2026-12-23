import { NextRequest, NextResponse } from 'next/server';
import { EffectiveCardBucket } from '@/domain/statistics/types';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../../../_utils';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const sp = req.nextUrl.searchParams;
    const suspendedOnly = sp.get('suspendedOnly') === 'true';

    const { deckService, deckRepo, refService, cardRepo } = await getAppContainer();

    if (suspendedOnly) {
      const cards = await cardRepo.findByDeckId(id);
      return NextResponse.json({ cards: cards.filter((c) => c.suspendedAt !== null) });
    }

    const page = Number(sp.get('page')) || 1;
    const pageSize = Number(sp.get('pageSize')) || 20;
    const bucket = (sp.get('bucket') ?? 'all') as EffectiveCardBucket | 'all';
    const searchQuery = sp.get('q') ?? '';

    const deck = await deckRepo.findById(id);
    const paginated = await deckService.listDeckCardsPaginated({
      deckId: id,
      page,
      pageSize,
      bucket,
      searchQuery,
    });

    // Resolve Mushaf start/end page numbers for just the current page slice
    const itemsWithPages = await Promise.all(
      paginated.items.map(async (c) => {
        let startPage = 1;
        let endPage = 1;
        if (deck) {
          const [startLoc, endLoc] = await Promise.all([
            refService.resolveAyahInMushaf(deck.mushafId, {
              scheme: c.contentRef.scheme,
              surah: c.contentRef.start.surah,
              ayah: c.contentRef.start.ayah,
            }),
            refService.resolveAyahInMushaf(deck.mushafId, {
              scheme: c.contentRef.scheme,
              surah: c.contentRef.end.surah,
              ayah: c.contentRef.end.ayah,
            }),
          ]);
          startPage = startLoc?.slices[0]?.canonicalPage ?? 1;
          const endSlices = endLoc?.slices ?? [];
          endPage = endSlices[endSlices.length - 1]?.canonicalPage ?? startPage;
        }
        return {
          ...c,
          startPage,
          endPage,
        };
      })
    );

    return NextResponse.json({
      ...paginated,
      items: itemsWithPages,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
