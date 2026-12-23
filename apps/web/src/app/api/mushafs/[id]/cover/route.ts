import fs from 'fs/promises';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { NotFoundError } from '@/domain/common/errors';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../../../_utils';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { mushafRepo, mushafPackageStore } = await getAppContainer();
    const mushaf = await mushafRepo.findById(id);
    if (!mushaf) throw new NotFoundError('Mushaf', id);

    const coverBytes = await mushafPackageStore.readCoverImage(mushaf.slug);
    const fallbackPath = path.join(process.cwd(), 'public', 'brand', 'shathili_cover.png');
    const payload = coverBytes ?? new Uint8Array(await fs.readFile(fallbackPath));

    return new NextResponse(new Uint8Array(payload), {
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=86400',
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
