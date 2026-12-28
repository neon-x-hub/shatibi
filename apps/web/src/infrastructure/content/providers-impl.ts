import fs from 'fs/promises';
import path from 'path';
import {
  AyahMutashabihatProfile,
  ConfusableCompetitor,
  MutashabihatProvider,
  RecitationProvider,
  Reciter,
  TafseerEntry,
  TafseerProvider,
  TafseerSource,
} from '@/domain/content/providers';
import { QiraahRiwayah, QualifiedAyahRef } from '@/domain/quran/types';
import { QuranReferenceService } from '@/domain/quran/reference-service';
import { MushafRepository } from '@/domain/repositories';
import { resolveStaticAssetPath } from '@/infrastructure/storage/data-folder';

export const BUILTIN_TAFSEER_SOURCES: TafseerSource[] = [
  {
    id: '38',
    slug: 'ar-tafsir-muyassar',
    title: 'التفسير الميسر',
    author: 'مجمع الملك فهد لطباعة المصحف الشريف',
    languageCode: 'ar',
    languageName: 'العربية',
    direction: 'rtl',
    nativeScheme: 'kufi',
  },
  {
    id: '22',
    slug: 'ar-tafsir-ibn-kathir',
    title: 'تفسير ابن كثير',
    author: 'الحافظ عماد الدين إسماعيل بن كثير',
    languageCode: 'ar',
    languageName: 'العربية',
    direction: 'rtl',
    nativeScheme: 'kufi',
  },
  {
    id: '37',
    slug: 'ar-tafsir-al-tabari',
    title: 'جامع البيان (تفسير الطبري)',
    author: 'الإمام محمد بن جرير الطبري',
    languageCode: 'ar',
    languageName: 'العربية',
    direction: 'rtl',
    nativeScheme: 'kufi',
  },
  {
    id: '27',
    slug: 'ar-tafsir-al-baghawi',
    title: 'معالم التنزيل (تفسير البغوي)',
    author: 'الإمام الحسين بن مسعود البغوي',
    languageCode: 'ar',
    languageName: 'العربية',
    direction: 'rtl',
    nativeScheme: 'kufi',
  },
  {
    id: '308',
    slug: 'ar-tafsir-as-saadi',
    title: 'تيسير الكريم الرحمن (تفسير السعدي)',
    author: 'الشيخ عبد الرحمن بن ناصر السعدي',
    languageCode: 'ar',
    languageName: 'العربية',
    direction: 'rtl',
    nativeScheme: 'kufi',
  },
  {
    id: '24',
    slug: 'ar-tafseer-al-saddi',
    title: 'تفسير السعدي (نسخة بديلة)',
    author: 'الشيخ عبد الرحمن بن ناصر السعدي',
    languageCode: 'ar',
    languageName: 'العربية',
    direction: 'rtl',
    nativeScheme: 'kufi',
  },
  {
    id: '251',
    slug: 'ar-tafsir-al-mukhtasar',
    title: 'المختصر في تفسير القرآن الكريم',
    author: 'مركز تفسير للدراسات القرآنية',
    languageCode: 'ar',
    languageName: 'العربية',
    direction: 'rtl',
    nativeScheme: 'kufi',
  },
  {
    id: '486',
    slug: 'tafsir-ibn-uthaymeen',
    title: 'تفسير القرآن الكريم (ابن عثيمين)',
    author: 'الشيخ محمد بن صالح العثيمين',
    languageCode: 'ar',
    languageName: 'العربية',
    direction: 'rtl',
    nativeScheme: 'kufi',
  },
  {
    id: '525',
    slug: 'adwa-al-bayan',
    title: 'أضواء البيان في إيضاح القرآن بالقرآن',
    author: 'الشيخ محمد الأمين الشنقيطي',
    languageCode: 'ar',
    languageName: 'العربية',
    direction: 'rtl',
    nativeScheme: 'kufi',
  },
  {
    id: '507',
    slug: 'abu-bakr-jabir-al-jazairi',
    title: 'أيسر التفاسير لكلام العلي الكبير',
    author: 'الشيخ أبو بكر جابر الجزائري',
    languageCode: 'ar',
    languageName: 'العربية',
    direction: 'rtl',
    nativeScheme: 'kufi',
  },
  {
    id: '500',
    slug: 'tafsir-ibn-al-qayyim',
    title: 'التفسير القيم (ابن القيم)',
    author: 'الإمام شمس الدين ابن قيم الجوزية',
    languageCode: 'ar',
    languageName: 'العربية',
    direction: 'rtl',
    nativeScheme: 'kufi',
  },
  {
    id: '502',
    slug: 'tafsir-ibn-abi-hatim',
    title: 'تفسير القرآن العظيم (ابن أبي حاتم)',
    author: 'الإمام عبد الرحمن بن أبي حاتم الرازي',
    languageCode: 'ar',
    languageName: 'العربية',
    direction: 'rtl',
    nativeScheme: 'kufi',
  },
  {
    id: '494',
    slug: 'fath-al-qadir-al-shawkani',
    title: 'فتح القدير',
    author: 'الإمام محمد بن علي الشوكاني',
    languageCode: 'ar',
    languageName: 'العربية',
    direction: 'rtl',
    nativeScheme: 'kufi',
  },
  {
    id: '495',
    slug: 'fath-al-bayan-li-al-qanuji',
    title: 'فتح البيان في مقاصد القرآن',
    author: 'العلامة صديق حسن خان القنوجي',
    languageCode: 'ar',
    languageName: 'العربية',
    direction: 'rtl',
    nativeScheme: 'kufi',
  },
  {
    id: '9006',
    slug: 'ar-tafsir-abd-al-razzaq',
    title: 'تفسير عبد الرزاق الصنعاني',
    author: 'الإمام عبد الرزاق بن همام الصنعاني',
    languageCode: 'ar',
    languageName: 'العربية',
    direction: 'rtl',
    nativeScheme: 'kufi',
  },
  {
    id: '9026',
    slug: 'ar-tafsir-mujahid',
    title: 'تفسير مجاهد',
    author: 'الإمام مجاهد بن جبر المكي',
    languageCode: 'ar',
    languageName: 'العربية',
    direction: 'rtl',
    nativeScheme: 'kufi',
  },
  {
    id: '9027',
    slug: 'ar-tafsir-sufyan-al-thawri',
    title: 'تفسير سفيان الثوري',
    author: 'الإمام سفيان بن سعيد الثوري',
    languageCode: 'ar',
    languageName: 'العربية',
    direction: 'rtl',
    nativeScheme: 'kufi',
  },
  {
    id: '35',
    slug: 'en-tafisr-ibn-kathir',
    title: 'Tafsir Ibn Kathir',
    author: 'Hafiz Imaduddin Ibn Kathir',
    languageCode: 'en',
    languageName: 'English',
    direction: 'ltr',
    nativeScheme: 'kufi',
  },
  {
    id: '266',
    slug: 'en-tafsir-al-mukhtasar',
    title: 'Al-Mukhtasar in Interpreting the Noble Quran',
    author: 'Tafsir Center for Quranic Studies',
    languageCode: 'en',
    languageName: 'English',
    direction: 'ltr',
    nativeScheme: 'kufi',
  },
];

export const BUILTIN_RECITERS: Reciter[] = [
  {
    id: 'yassin-al-jazaery-warsh',
    nameAr: 'القارئ ياسين الجزائري',
    nameEn: 'Yassin Al-Jazaery',
    riwayah: 'warsh_azraq',
    nativeScheme: 'kufi',
    urlTemplate:
      'https://everyayah.com/data/warsh/warsh_yassin_al_jazaery_64kbps/{surah3}{ayah3}.mp3',
  },
  {
    id: 'ibrahim-aldosary-warsh',
    nameAr: 'القارئ إبراهيم الدوسري',
    nameEn: 'Ibrahim Al-Dosary',
    riwayah: 'warsh_azraq',
    nativeScheme: 'kufi',
    urlTemplate:
      'https://everyayah.com/data/warsh/warsh_ibrahim_aldosary_128kbps/{surah3}{ayah3}.mp3',
  },
  {
    id: 'abdul-basit-warsh',
    nameAr: 'القارئ عبد الباسط عبد الصمد',
    nameEn: 'Abdul Basit Abdul Samad',
    riwayah: 'warsh_azraq',
    nativeScheme: 'madani_akhir',
    urlTemplate:
      'https://everyayah.com/data/warsh/warsh_Abdul_Basit_128kbps/{surah3}{ayah3}.mp3',
  },
  {
    id: 'husary-hafs',
    nameAr: 'القارئ محمود خليل الحصري',
    nameEn: 'Mahmoud Khalil Al-Husary',
    riwayah: 'hafs_asim',
    nativeScheme: 'kufi',
    urlTemplate: 'https://everyayah.com/data/Husary_128kbps/{surah3}{ayah3}.mp3',
  },
  {
    id: 'fares-abbad-hafs',
    nameAr: 'القارئ فارس عباد',
    nameEn: 'Fares Abbad',
    riwayah: 'hafs_asim',
    nativeScheme: 'kufi',
    urlTemplate: 'https://everyayah.com/data/Fares_Abbad_64kbps/{surah3}{ayah3}.mp3',
  },
  {
    id: 'ali-jaber-hafs',
    nameAr: 'القارئ علي جابر',
    nameEn: 'Ali Jaber',
    riwayah: 'hafs_asim',
    nativeScheme: 'kufi',
    urlTemplate: 'https://everyayah.com/data/Ali_Jaber_64kbps/{surah3}{ayah3}.mp3',
  },
];

export class TafsirApiCdnProvider implements TafseerProvider {
  private memoryCache = new Map<string, string>();

  constructor(private readonly refService: QuranReferenceService) {}

  async listSources(filter?: { languageCode?: string }): Promise<TafseerSource[]> {
    if (!filter?.languageCode) return BUILTIN_TAFSEER_SOURCES;
    return BUILTIN_TAFSEER_SOURCES.filter((s) => s.languageCode === filter.languageCode);
  }

  resolveSourceAndKufiRefs(
    sourceId: string,
    ref: QualifiedAyahRef
  ): { source: TafseerSource; kufiRefs: QualifiedAyahRef[] } | null {
    const source = BUILTIN_TAFSEER_SOURCES.find((s) => s.id === sourceId) ?? BUILTIN_TAFSEER_SOURCES[0];
    if (!source) return null;
    const kufiRefs = this.refService.mapAyahBetweenSchemes(ref, source.nativeScheme);
    return { source, kufiRefs };
  }

  async getCommentary(sourceId: string, ref: QualifiedAyahRef): Promise<TafseerEntry | null> {
    const resolved = this.resolveSourceAndKufiRefs(sourceId, ref);
    if (!resolved) return null;

    const { source, kufiRefs } = resolved;
    const parts: string[] = [];

    for (const kRef of kufiRefs) {
      const cacheKey = `${source.slug}:${kRef.surah}:${kRef.ayah}`;
      let text = this.memoryCache.get(cacheKey);
      if (!text) {
        try {
          const url = `https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/${source.slug}/${kRef.surah}/${kRef.ayah}.json`;
          const res = await fetch(url);
          if (res.ok) {
            const data = (await res.json()) as { text?: string };
            text = data.text?.trim() ?? '';
          } else {
            const surahUrl = `https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/${source.slug}/${kRef.surah}.json`;
            const sRes = await fetch(surahUrl);
            if (sRes.ok) {
              const sJson = (await sRes.json()) as {
                ayahs?: Array<{ ayah: number; text: string }>;
              };
              text = sJson.ayahs?.find((x) => x.ayah === kRef.ayah)?.text?.trim() ?? '';
            }
          }
          if (text) this.memoryCache.set(cacheKey, text);
        } catch {
          // Server environment may be offline/sandboxed; client fetches directly from CDN if empty
          text = '';
        }
      }
      if (text) parts.push(text);
    }

    return {
      sourceId: source.id,
      languageCode: source.languageCode,
      direction: source.direction,
      requestedRef: ref,
      resolvedRefs: kufiRefs,
      text: parts.join('\n\n'),
    };
  }
}

export class EveryAyahRecitationProvider implements RecitationProvider {
  constructor(
    private readonly refService: QuranReferenceService,
    private readonly mushafRepo: MushafRepository
  ) {}

  async listReciters(filter?: { riwayah?: QiraahRiwayah }): Promise<Reciter[]> {
    if (!filter?.riwayah) return BUILTIN_RECITERS;
    return BUILTIN_RECITERS.filter((r) => r.riwayah === filter.riwayah);
  }

  async resolveAyahAudioUrl(
    reciterId: string,
    ref: QualifiedAyahRef,
    activeMushafRiwayah?: QiraahRiwayah
  ): Promise<{
    audioUrl: string;
    isRiwayahExactMatch: boolean;
    resolvedRef: QualifiedAyahRef;
  } | null> {
    const reciter = BUILTIN_RECITERS.find((r) => r.id === reciterId) ?? BUILTIN_RECITERS[0];
    if (!reciter) return null;

    const mapped = this.refService.mapAyahBetweenSchemes(ref, reciter.nativeScheme);
    const target = mapped[0];
    if (!target) return null;

    const surah3 = String(target.surah).padStart(3, '0');
    const ayah3 = String(target.ayah).padStart(3, '0');
    const audioUrl = reciter.urlTemplate
      .replace('{surah3}', surah3)
      .replace('{ayah3}', ayah3);

    return {
      audioUrl,
      isRiwayahExactMatch: activeMushafRiwayah ? reciter.riwayah === activeMushafRiwayah : true,
      resolvedRef: target,
    };
  }
}

interface RawConfScoreSurahFile {
  [ayahNumber: string]: {
    score: number;
    competitors: Array<{
      id: string;
      sim: number;
      ngrams: string[];
    }>;
  };
}

function scoreToTier(score: number): AyahMutashabihatProfile['tier'] {
  if (score >= 600) return 'extreme';
  if (score >= 250) return 'high';
  if (score >= 80) return 'moderate';
  return 'low';
}

export class ConfScoreMutashabihatProvider implements MutashabihatProvider {
  private surahCache = new Map<number, RawConfScoreSurahFile>();

  constructor(
    private readonly refService: QuranReferenceService,
    private readonly dataRoot: string = path.join(process.cwd(), 'data')
  ) {}

  private async loadSurahScores(surah: number): Promise<RawConfScoreSurahFile> {
    let cached = this.surahCache.get(surah);
    if (!cached) {
      const filePath = await resolveStaticAssetPath(
        this.dataRoot,
        'mutashabihat',
        `surah_${String(surah).padStart(3, '0')}.json`
      );
      try {
        cached = JSON.parse(await fs.readFile(filePath, 'utf8')) as RawConfScoreSurahFile;
      } catch {
        cached = {};
      }
      this.surahCache.set(surah, cached);
    }
    return cached;
  }

  async getProfileForAyah(
    ref: QualifiedAyahRef,
    activeMushafId?: string
  ): Promise<AyahMutashabihatProfile | null> {
    const kufiRefs = this.refService.mapAyahBetweenSchemes(ref, 'kufi');
    const kRef = kufiRefs[0];
    if (!kRef) return null;

    const catalog = this.refService.getSurahCatalog('kufi');
    const surahNameAr = catalog[kRef.surah - 1]?.nameAr ?? '';
    const textAr = (await this.refService.getAyahTextKufi(kRef.surah, kRef.ayah)) ?? '';

    const surahScores = await this.loadSurahScores(kRef.surah);
    const entry = surahScores[String(kRef.ayah)];
    if (!entry) {
      return {
        ref: kRef,
        surahNameAr,
        textAr,
        confusabilityScore: 0,
        tier: 'low',
        competitors: [],
      };
    }

    const competitors: ConfusableCompetitor[] = [];
    for (const c of entry.competitors) {
      const [cSurahStr, cAyahStr] = c.id.split(':');
      const cSurah = Number(cSurahStr);
      const cAyah = Number(cAyahStr);
      if (!cSurah || !cAyah) continue;

      const cRefKufi: QualifiedAyahRef = { scheme: 'kufi', surah: cSurah, ayah: cAyah };
      const cText = (await this.refService.getAyahTextKufi(cSurah, cAyah)) ?? '';
      let canonicalPageInMushaf: number | undefined;
      if (activeMushafId) {
        const loc = await this.refService.resolveAyahInMushaf(activeMushafId, cRefKufi);
        canonicalPageInMushaf = loc?.slices[0]?.canonicalPage;
      }

      competitors.push({
        ref: cRefKufi,
        surahNameAr: catalog[cSurah - 1]?.nameAr ?? '',
        textAr: cText,
        similarityScore: c.sim,
        sharedNgrams: c.ngrams,
        canonicalPageInMushaf,
      });
    }

    return {
      ref: kRef,
      surahNameAr,
      textAr,
      confusabilityScore: entry.score,
      tier: scoreToTier(entry.score),
      competitors,
    };
  }
}
