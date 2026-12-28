import { NextRequest, NextResponse } from 'next/server';
import { NotFoundError } from '@/domain/common/errors';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../../../_utils';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const query = req.nextUrl.searchParams.get('q') ?? '';
    const limitParam = Number(req.nextUrl.searchParams.get('limit') ?? '30');
    const limit = Number.isFinite(limitParam) ? Math.max(1, Math.min(50, limitParam)) : 30;

    const { mushafRepo, refService } = await getAppContainer();
    const mushaf = await mushafRepo.findById(id);
    if (!mushaf) throw new NotFoundError('Mushaf', id);

    const { results, totalMatches } = await refService.searchInMushaf(id, query, limit);
    return NextResponse.json({ query, totalMatches, results });
  } catch (err) {
    return handleApiError(err);
  }
}
