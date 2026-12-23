import { NextRequest, NextResponse } from 'next/server';
import { CustomStudyMode } from '@/application/services';
import {
  arabicAyahToSkeleton,
  extractAyahPortionText,
} from '@/domain/recitation/ayah-matcher';
import { mapMushafRiwayahToTajweedModel } from '@/domain/recitation/tajweed-model';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../../../_utils';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const sp = req.nextUrl.searchParams;
    const mode = (sp.get('mode') ?? 'planned') as CustomStudyMode;
    const extraNewCount = sp.get('extraNew') ? Number(sp.get('extraNew')) : undefined;
    const aheadDays = sp.get('aheadDays') ? Number(sp.get('aheadDays')) : undefined;
    const fromHizb = sp.get('fromHizb') ? Number(sp.get('fromHizb')) : undefined;
    const toHizb = sp.get('toHizb') ? Number(sp.get('toHizb')) : undefined;
    const sinceMs = sp.get('since') ? Number(sp.get('since')) : undefined;

    const { deckService, refService, recitationProvider, settingsRepo } = await getAppContainer();
    const [session, settings] = await Promise.all([
      deckService.getPlaygroundSession(id, Date.now(), {
        mode,
        extraNewCount,
        aheadDays,
        fromHizb,
        toHizb,
        sinceMs,
      }),
      settingsRepo.get(),
    ]);

    const reciters = await recitationProvider.listReciters();
    const reciterId =
      settings.preferredReciterId && reciters.some((r) => r.id === settings.preferredReciterId)
        ? settings.preferredReciterId
        : reciters[0]?.id ?? 'yassin-al-jazaery-warsh';
    const activeReciter = reciters.find((r) => r.id === reciterId) ?? reciters[0] ?? null;

    let resolvedCardRange: {
      startPage: number;
      endPage: number;
      ayahSteps: Array<{
        stepIndex: number;
        ayahKey: `${number}:${number}`;
        surah: number;
        ayah: number;
        portion: 'full' | 'first_part' | 'second_part';
        canonicalPage: number;
        lineLengthUnits: number;
        audioUrl: string | null;
        audioUrlsByReciter: Record<string, string>;
        expectedSkeletons: { hafs: string; warsh: string };
      }>;
    } | null = null;

    if (session.nextCard) {
      const range = session.nextCard.contentRef;
      const rangeLoc = await refService.resolveRangeInMushaf(session.mushaf.id, range);

      const portionMap = new Map<string, 'full' | 'first_part' | 'second_part'>();
      if (range.ayahItems) {
        for (const item of range.ayahItems) {
          portionMap.set(`${item.surah}:${item.ayah}`, item.portion);
        }
      } else {
        if (range.start.anchor === 'from_thumun_marker') {
          portionMap.set(`${range.start.surah}:${range.start.ayah}`, 'second_part');
        }
        if (range.end.anchor === 'until_thumun_marker') {
          portionMap.set(`${range.end.surah}:${range.end.ayah}`, 'first_part');
        }
      }

      const ayahSteps = await Promise.all(
        rangeLoc.ayahLocations.map(async (loc, idx) => {
          const ayahKey = `${loc.surah}:${loc.ayah}` as const;
          const portion = portionMap.get(ayahKey) ?? 'full';
          const totalLineUnits = loc.slices.reduce((acc, s) => acc + s.lineLengthUnits, 0);
          const adjustedUnits =
            portion === 'full' ? totalLineUnits : Math.max(0.35, totalLineUnits * 0.5);

          const audioUrlsByReciter: Record<string, string> = {};
          await Promise.all(
            reciters.map(async (r) => {
              const resolved = await recitationProvider.resolveAyahAudioUrl(
                r.id,
                {
                  scheme: session.mushaf.numberingScheme,
                  surah: loc.surah,
                  ayah: loc.ayah,
                },
                session.mushaf.riwayah
              );
              if (resolved?.audioUrl) {
                audioUrlsByReciter[r.id] = resolved.audioUrl;
              }
            })
          );

          const kufiRefs = refService.mapAyahBetweenSchemes(
            {
              scheme: session.mushaf.numberingScheme,
              surah: loc.surah,
              ayah: loc.ayah,
            },
            'kufi'
          );
          const kufiTextParts = await Promise.all(
            kufiRefs.map((kRef) => refService.getAyahTextKufi(kRef.surah, kRef.ayah))
          );
          const fullTextAr = kufiTextParts.filter(Boolean).join(' ');
          const boundarySnippetAr =
            portion === 'second_part' &&
            range.start.surah === loc.surah &&
            range.start.ayah === loc.ayah
              ? range.start.snippetAr
              : portion === 'first_part' &&
                range.end.surah === loc.surah &&
                range.end.ayah === loc.ayah
              ? range.end.snippetAr
              : null;

          const portionTextAr = extractAyahPortionText({
            fullTextAr,
            portion,
            boundarySnippetAr,
          });

          const expectedSkeletons = {
            hafs: arabicAyahToSkeleton(portionTextAr, 'hafs'),
            warsh: arabicAyahToSkeleton(portionTextAr, 'warsh'),
          };

          return {
            stepIndex: idx,
            ayahKey,
            surah: loc.surah,
            ayah: loc.ayah,
            portion,
            canonicalPage: loc.slices[0]?.canonicalPage ?? rangeLoc.startPage,
            lineLengthUnits: Math.round(adjustedUnits * 1000) / 1000,
            audioUrl: audioUrlsByReciter[reciterId] ?? null,
            audioUrlsByReciter,
            expectedSkeletons,
          };
        })
      );

      resolvedCardRange = {
        startPage: rangeLoc.startPage,
        endPage: rangeLoc.endPage,
        ayahSteps,
      };
    }

    return NextResponse.json({
      ...session,
      resolvedCardRange,
      revealDefaults: settings.revealDefaults,
      tajweedRiwayahMapping: mapMushafRiwayahToTajweedModel(session.mushaf.riwayah),
      reciters,
      preferredReciterId: reciterId,
      autoPlayRecitationAfterReveal: Boolean(settings.autoPlayRecitationAfterReveal),
      autoRecitationSpeed: settings.autoRecitationSpeed ?? 1.0,
      autoRecitationVolume: settings.autoRecitationVolume ?? 1.0,
      autoRecitationRepeat: settings.autoRecitationRepeat ?? 1,
      reciterNameAr: activeReciter?.nameAr ?? 'القارئ ياسين الجزائري',
    });
  } catch (err) {
    return handleApiError(err);
  }
}
