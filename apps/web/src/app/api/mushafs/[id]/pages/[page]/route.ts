import { NextRequest, NextResponse } from 'next/server';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../../../../_utils';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string; page: string }> }
) {
  try {
    const { id, page } = await context.params;
    const pageNum = Number(page) || 1;
    const isSpread = req.nextUrl.searchParams.get('spread') === 'true';

    const { mushafProvider } = await getAppContainer();

    if (isSpread) {
      const spread = await mushafProvider.getSpreadPayload(id, pageNum);
      return NextResponse.json(spread);
    }

    const single = await mushafProvider.getPagePayload(id, pageNum);
    return NextResponse.json(single);
  } catch (err) {
    return handleApiError(err);
  }
}
