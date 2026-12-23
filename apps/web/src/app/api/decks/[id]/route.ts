import { NextRequest, NextResponse } from 'next/server';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../../_utils';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { deckService } = await getAppContainer();
    const overview = await deckService.getDeckOverviewWithAvailability(id);
    return NextResponse.json(overview);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const { deckService, tagRepo } = await getAppContainer();
    const updated = await deckService.updateDeck(id, {
      title: typeof body.title === 'string' ? body.title : undefined,
      description: typeof body.description === 'string' ? body.description : undefined,
      dailyNewLimit:
        body.dailyNewLimit !== undefined ? Number(body.dailyNewLimit) : undefined,
      tagIds: Array.isArray(body.tagIds) ? body.tagIds : undefined,
    });
    const tags = await tagRepo.findByIds(updated.tagIds);
    return NextResponse.json({ deck: updated, tags });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { deckService } = await getAppContainer();
    const deleted = await deckService.deleteDeckCascade(id);
    return NextResponse.json({ deleted });
  } catch (err) {
    return handleApiError(err);
  }
}
