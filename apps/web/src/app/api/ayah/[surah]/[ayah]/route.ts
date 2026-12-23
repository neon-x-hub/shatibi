import { NextRequest, NextResponse } from 'next/server';
import { AyahNumberingScheme, QualifiedAyahRef } from '@/domain/quran/types';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../../../_utils';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ surah: string; ayah: string }> }
) {
  try {
    const { surah: sStr, ayah: aStr } = await context.params;
    const surah = Number(sStr);
    const ayah = Number(aStr);
    const scheme = (req.nextUrl.searchParams.get('scheme') ?? 'kufi') as AyahNumberingScheme;
    const mushafId = req.nextUrl.searchParams.get('mushafId') ?? undefined;
    const tafseerIdParam = req.nextUrl.searchParams.get('tafseerId');
    const reciterIdParam = req.nextUrl.searchParams.get('reciterId');

    const {
      mushafRepo,
      refService,
      tafseerProvider,
      recitationProvider,
      mutashabihatProvider,
      settingsRepo,
    } = await getAppContainer();

    const settings = await settingsRepo.get();
    const tafseerId = tafseerIdParam ?? settings.preferredTafseerId ?? '38';
    const reciterId = reciterIdParam ?? settings.preferredReciterId ?? 'yassin-al-jazaery-warsh';

    const ref: QualifiedAyahRef = { scheme, surah, ayah };
    const mushaf = mushafId ? await mushafRepo.findById(mushafId) : null;

    const [tafseerSources, reciters, mutashabihat, audio] = await Promise.all([
      tafseerProvider.listSources(),
      recitationProvider.listReciters(),
      mutashabihatProvider.getProfileForAyah(ref, mushafId),
      recitationProvider.resolveAyahAudioUrl(reciterId, ref, mushaf?.riwayah),
    ]);

    const activeReciter = reciters.find((r) => r.id === reciterId) ?? reciters[0] ?? null;

    const resolvedTafseer = tafseerProvider.resolveSourceAndKufiRefs(tafseerId, ref);
    const surahCatalog = refService.getSurahCatalog(scheme);
    const surahMeta = surahCatalog[surah - 1];
    const kufiRefs = refService.mapAyahBetweenSchemes(ref, 'kufi');
    const verseTextAr =
      (await refService.getAyahTextKufi(kufiRefs[0]?.surah ?? surah, kufiRefs[0]?.ayah ?? ayah)) ??
      '';

    return NextResponse.json({
      ref,
      surahNameAr: surahMeta?.nameAr ?? '',
      verseTextAr,
      tafseerSources,
      tafseerResolution: resolvedTafseer,
      reciters,
      activeReciterId: activeReciter?.id ?? reciterId,
      audio,
      mutashabihat,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
