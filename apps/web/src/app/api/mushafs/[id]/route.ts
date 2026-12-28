import fs from 'fs/promises';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { NotFoundError } from '@/domain/common/errors';
import { getAppContainer } from '@/infrastructure/container';
import { resolveStaticAssetPath } from '@/infrastructure/storage/data-folder';
import { handleApiError } from '../../_utils';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const {
      mushafRepo,
      deckRepo,
      refService,
      mushafPackageStore,
      mushafDownloader,
      dataRoot,
    } = await getAppContainer();
    const mushaf = await mushafRepo.findById(id);
    if (!mushaf) throw new NotFoundError('Mushaf', id);

    const dependentDecks = await deckRepo.findAll({ mushafId: id });
    const downloadProgress = mushafDownloader.getProgress(id);

    const surahs = refService.getSurahCatalog(mushaf.numberingScheme);

    // Load page-summary & hizbs_summary for fast Surah / Juz / Hizb navigation
    let pageSummaries: Array<{
      canonicalPage: number;
      surahs: number[];
      firstAyahKey: string | null;
      lastAyahKey: string | null;
    }> = [];
    try {
      pageSummaries = await mushafPackageStore.getPageSummary(mushaf.slug);
    } catch {
      pageSummaries = [];
    }

    // Build first-page-per-surah lookup
    const surahStartPages: Record<number, number> = {};
    for (const ps of pageSummaries) {
      for (const sNum of ps.surahs) {
        if (!surahStartPages[sNum]) {
          surahStartPages[sNum] = ps.canonicalPage;
        }
      }
    }

    // Load hizb start pages if Warsh/Kufi Hizb summary is available
    let hizbStartPages: Array<{ hizb: number; juz: number; canonicalPage: number; labelAr: string }> = [];
    try {
      const hizbPath = await resolveStaticAssetPath(
        dataRoot,
        'quran-catalog',
        'hizbs_summary.json'
      );
      const hizbRaw = JSON.parse(
        await fs.readFile(hizbPath, 'utf8')
      ) as {
        hizbs?: Array<{
          hizb_number: number;
          juz_number: number;
          start: { surah_number: number; surah_name_ar: string; ayah_number: number; shathili_page?: number };
        }>;
      };
      if (Array.isArray(hizbRaw.hizbs)) {
        for (const h of hizbRaw.hizbs) {
          const loc = await refService.resolveAyahInMushaf(mushaf.id, {
            scheme: 'kufi',
            surah: h.start.surah_number,
            ayah: h.start.ayah_number,
          });
          const canonicalPage =
            loc?.slices[0]?.canonicalPage ??
            (typeof h.start.shathili_page === 'number' ? h.start.shathili_page + 1 : 1);
          hizbStartPages.push({
            hizb: h.hizb_number,
            juz: h.juz_number,
            canonicalPage,
            labelAr: `الحزب ${h.hizb_number} (${h.start.surah_name_ar} ${h.start.ayah_number})`,
          });
        }
      }
    } catch {
      hizbStartPages = [];
    }

    return NextResponse.json({
      mushaf,
      dependentDecksCount: dependentDecks.length,
      downloadProgress,
      surahs: surahs.map((s) => ({
        ...s,
        startPage: surahStartPages[s.number] ?? 1,
      })),
      hizbs: hizbStartPages,
    });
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
    const forceCascade = req.nextUrl.searchParams.get('cascade') === 'true';
    const { mushafDownloader } = await getAppContainer();
    const result = await mushafDownloader.deleteMushaf(id, { forceCascade });
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
