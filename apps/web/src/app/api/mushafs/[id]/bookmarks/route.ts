import { NextRequest, NextResponse } from 'next/server';
import { NotFoundError, ValidationError } from '@/domain/common/errors';
import { MushafBookmarkKind } from '@/domain/deck/entities';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../../../_utils';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { mushafRepo, bookmarkRepo } = await getAppContainer();
    const mushaf = await mushafRepo.findById(id);
    if (!mushaf) throw new NotFoundError('Mushaf', id);

    const bookmarks = await bookmarkRepo.findByMushafId(id);
    return NextResponse.json({ bookmarks });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { mushafRepo, bookmarkRepo, refService } = await getAppContainer();
    const mushaf = await mushafRepo.findById(id);
    if (!mushaf) throw new NotFoundError('Mushaf', id);

    const body = await req.json();
    const kind = body.kind as MushafBookmarkKind;
    if (kind !== 'page' && kind !== 'ayah') {
      throw new ValidationError('INVALID_BOOKMARK_KIND', 'نوع العلامة غير صالح.');
    }

    const canonicalPage = Number(body.canonicalPage);
    if (
      !Number.isInteger(canonicalPage) ||
      canonicalPage < 1 ||
      canonicalPage > mushaf.pageCount
    ) {
      throw new ValidationError(
        'INVALID_BOOKMARK_PAGE',
        `رقم الصفحة يجب أن يكون بين ١ و ${mushaf.pageCount}.`
      );
    }

    const rawLabel = typeof body.label === 'string' ? body.label.trim().slice(0, 60) : '';
    const label = rawLabel || undefined;

    if (kind === 'page') {
      const bookmark = await bookmarkRepo.create({
        mushafId: id,
        kind: 'page',
        canonicalPage,
        label,
      });
      return NextResponse.json({ bookmark }, { status: 201 });
    }

    const surah = Number(body.surah);
    const ayah = Number(body.ayah);
    if (!refService.isValidAyah({ scheme: mushaf.numberingScheme, surah, ayah })) {
      throw new ValidationError('INVALID_BOOKMARK_AYAH', 'رقم السورة أو الآية غير صالح.');
    }

    const catalog = refService.getSurahCatalog(mushaf.numberingScheme);
    const surahNameAr = catalog[surah - 1]?.nameAr;

    const bookmark = await bookmarkRepo.create({
      mushafId: id,
      kind: 'ayah',
      canonicalPage,
      surah,
      ayah,
      surahNameAr,
      label,
    });
    return NextResponse.json({ bookmark }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
