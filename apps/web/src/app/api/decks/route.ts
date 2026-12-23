import { NextRequest, NextResponse } from 'next/server';
import { ContentCategory } from '@/domain/deck/entities';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../_utils';

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const searchQuery = sp.get('q') ?? undefined;
    const category = (sp.get('category') ?? undefined) as ContentCategory | undefined;
    const mushafId = sp.get('mushafId') ?? undefined;
    const tagId = sp.get('tagId') ?? undefined;

    const { deckService } = await getAppContainer();
    const summaries = await deckService.listDecksWithSummaries({
      searchQuery,
      category,
      mushafId,
      tagIds: tagId ? [tagId] : undefined,
    });

    return NextResponse.json({ decks: summaries });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { deckService } = await getAppContainer();
    const created = await deckService.createDeck({
      title: body.title,
      description: body.description,
      mushafId: body.mushafId,
      partitioningConfig: body.partitioningConfig ?? { strategy: 'thumun' },
      dailyNewLimit: Number(body.dailyNewLimit ?? 2),
      tagIds: Array.isArray(body.tagIds) ? body.tagIds : [],
    });

    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
