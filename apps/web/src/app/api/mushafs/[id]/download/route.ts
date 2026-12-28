import { NextRequest, NextResponse } from 'next/server';
import { getAppContainer } from '@/infrastructure/container';
import { MushafDownloadProgress } from '@/infrastructure/mushaf/release-downloader';
import { handleApiError } from '../../../_utils';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { mushafRepo, mushafDownloader } = await getAppContainer();
    const mushaf = await mushafRepo.findById(id);
    if (!mushaf) {
      return NextResponse.json({ error: 'لم يُعثر على المصحف.' }, { status: 404 });
    }

    const wantStream = req.nextUrl.searchParams.get('stream') === 'true';
    const current = mushafDownloader.getProgress(id);

    if (!wantStream) {
      return NextResponse.json({
        mushaf,
        progress: current,
      });
    }

    const encoder = new TextEncoder();
    let unsubscribe: (() => void) | null = null;
    const stream = new ReadableStream({
      start(controller) {
        const send = (payload: MushafDownloadProgress) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
          if (
            payload.phase === 'complete' ||
            payload.phase === 'error' ||
            payload.phase === 'cancelled'
          ) {
            unsubscribe?.();
            try {
              controller.close();
            } catch {
              // stream already closed
            }
          }
        };

        if (current) {
          send(current);
          if (
            current.phase === 'complete' ||
            current.phase === 'error' ||
            current.phase === 'cancelled'
          ) {
            return;
          }
        }

        unsubscribe = mushafDownloader.subscribe(id, send);
      },
      cancel() {
        unsubscribe?.();
      },
    });

    return new NextResponse(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { mushafDownloader } = await getAppContainer();
    const progress = await mushafDownloader.startDownload(id);
    return NextResponse.json({ progress }, { status: 202 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const action = req.nextUrl.searchParams.get('action');
    const { mushafDownloader, mushafRepo } = await getAppContainer();

    const active = mushafDownloader.getProgress(id);
    const isActive =
      active &&
      (active.phase === 'downloading' ||
        active.phase === 'extracting' ||
        active.phase === 'verifying');

    if (action === 'cancel' || isActive) {
      const progress = await mushafDownloader.cancelDownload(id);
      return NextResponse.json({ cancelled: true, progress });
    }

    const result = await mushafDownloader.deleteDownloadedPages(id);
    const mushaf = await mushafRepo.findById(id);
    return NextResponse.json({ ...result, mushaf });
  } catch (err) {
    return handleApiError(err);
  }
}
