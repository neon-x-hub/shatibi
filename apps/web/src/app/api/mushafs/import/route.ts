import { NextRequest, NextResponse } from 'next/server';
import { ValidationError } from '@/domain/common/errors';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../../_utils';

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      throw new ValidationError('MISSING_ZIP_FILE', 'يرجى اختيار ملف أرشيف المصحف (.zip).');
    }

    const titleOverride = formData.get('title');
    const descriptionOverride = formData.get('description');
    const coverFile = formData.get('cover');

    const zipBytes = new Uint8Array(await file.arrayBuffer());
    const coverBytes =
      coverFile instanceof File && coverFile.size > 0
        ? new Uint8Array(await coverFile.arrayBuffer())
        : undefined;

    const { mushafImporter } = await getAppContainer();
    const result = await mushafImporter.importZipBuffer(zipBytes, {
      title: typeof titleOverride === 'string' ? titleOverride : undefined,
      description: typeof descriptionOverride === 'string' ? descriptionOverride : undefined,
      coverBytes,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
