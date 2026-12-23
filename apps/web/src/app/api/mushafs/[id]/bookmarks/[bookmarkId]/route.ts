import { NextRequest, NextResponse } from 'next/server';
import { NotFoundError } from '@/domain/common/errors';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../../../../_utils';

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string; bookmarkId: string }> }
) {
  try {
    const { id, bookmarkId } = await context.params;
    const { bookmarkRepo } = await getAppContainer();
    const existing = await bookmarkRepo.findById(bookmarkId);
    if (!existing || existing.mushafId !== id) {
      throw new NotFoundError('MushafBookmark', bookmarkId);
    }

    await bookmarkRepo.delete(bookmarkId);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
