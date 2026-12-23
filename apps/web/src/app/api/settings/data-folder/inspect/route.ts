import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { ValidationError } from '@/domain/common/errors';
import { getAppContainer } from '@/infrastructure/container';
import { isSubpathOrSame } from '@/infrastructure/storage/data-folder';
import { handleApiError } from '../../../_utils';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    if (typeof body.path !== 'string' || !body.path.trim()) {
      throw new ValidationError('EMPTY_DATA_FOLDER_PATH', 'يرجى إدخال مسار المجلد للفحص.');
    }

    const targetRoot = path.resolve(body.path.trim());
    const container = await getAppContainer();
    const currentRoot = path.resolve(container.dataRoot);

    const verification = await container.storageProvider.verifyLocation(targetRoot);

    return NextResponse.json({
      verification,
      isCurrent: targetRoot === currentRoot,
      isNestedWithCurrent:
        targetRoot !== currentRoot &&
        (isSubpathOrSame(currentRoot, targetRoot) || isSubpathOrSame(targetRoot, currentRoot)),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
