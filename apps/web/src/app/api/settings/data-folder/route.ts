import { NextRequest, NextResponse } from 'next/server';
import { ValidationError } from '@/domain/common/errors';
import { getDataFolderStatusSummary, switchBaseDataFolder } from '@/infrastructure/container';
import { handleApiError } from '../../_utils';

export async function GET() {
  try {
    const dataFolder = await getDataFolderStatusSummary();
    return NextResponse.json({ dataFolder });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    if (typeof body.path !== 'string' || !body.path.trim()) {
      throw new ValidationError('EMPTY_DATA_FOLDER_PATH', 'يرجى إدخال مسار مجلد البيانات.');
    }
    if (body.mode !== 'move' && body.mode !== 'initialize') {
      throw new ValidationError(
        'INVALID_SWITCH_MODE',
        'وضع التبديل غير صالح؛ يجب اختيار نقل البيانات الحالية أو التهيئة من المجلد المحدّد.'
      );
    }

    const result = await switchBaseDataFolder({
      targetPath: body.path,
      mode: body.mode,
    });

    const [settings, cacheStats] = await Promise.all([
      result.container.settingsRepo.get(),
      result.container.mushafDiskCache.getStats(),
    ]);

    return NextResponse.json({
      dataFolder: result.summary,
      previousDataRoot: result.previousDataRoot,
      settings,
      cacheStats,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
