import fs from 'fs/promises';
import { NextRequest, NextResponse } from 'next/server';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../../../../../_utils';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string; page: string }> }
) {
  try {
    const { id, page } = await context.params;
    const pageNum = Number(page) || 1;
    const { mushafProvider } = await getAppContainer();
    const resolved = await mushafProvider.resolvePageImage(id, pageNum);

    if (resolved.kind === 'redirect') {
      return NextResponse.redirect(resolved.redirectUrl, {
        status: 307,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    if (resolved.kind === 'cached') {
      return new NextResponse(new Uint8Array(resolved.bytes), {
        headers: {
          'Content-Type': resolved.contentType,
          'Cache-Control': 'private, max-age=3600',
          'X-Shatibi-Cache': resolved.cacheStatus,
        },
      });
    }

    const buf = await fs.readFile(resolved.filePath);
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        'Content-Type': resolved.contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
