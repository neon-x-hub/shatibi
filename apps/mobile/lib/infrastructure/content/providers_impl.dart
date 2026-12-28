import 'dart:convert';
import 'dart:io';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:path/path.dart' as p;
import '../../domain/content/providers.dart';
import '../../domain/quran/types.dart';
import '../quran/static_reference_service.dart';

const builtInTafseerSources = <TafseerSource>[
  TafseerSource(
    id: '38',
    slug: 'ar-tafsir-muyassar',
    title: 'التفسير الميسر',
    author: 'مجمع الملك فهد لطباعة المصحف الشريف',
    languageCode: 'ar',
    languageName: 'العربية',
    isRtl: true,
    nativeScheme: AyahNumberingScheme.kufi,
  ),
  TafseerSource(
    id: '22',
    slug: 'ar-tafsir-ibn-kathir',
    title: 'تفسير ابن كثير',
    author: 'الحافظ عماد الدين إسماعيل بن كثير',
    languageCode: 'ar',
    languageName: 'العربية',
    isRtl: true,
    nativeScheme: AyahNumberingScheme.kufi,
  ),
  TafseerSource(
    id: '37',
    slug: 'ar-tafsir-al-tabari',
    title: 'جامع البيان (تفسير الطبري)',
    author: 'الإمام محمد بن جرير الطبري',
    languageCode: 'ar',
    languageName: 'العربية',
    isRtl: true,
    nativeScheme: AyahNumberingScheme.kufi,
  ),
  TafseerSource(
    id: '27',
    slug: 'ar-tafsir-al-baghawi',
    title: 'معالم التنزيل (تفسير البغوي)',
    author: 'الإمام الحسين بن مسعود البغوي',
    languageCode: 'ar',
    languageName: 'العربية',
    isRtl: true,
    nativeScheme: AyahNumberingScheme.kufi,
  ),
  TafseerSource(
    id: '308',
    slug: 'ar-tafsir-as-saadi',
    title: 'تيسير الكريم الرحمن (تفسير السعدي)',
    author: 'الشيخ عبد الرحمن بن ناصر السعدي',
    languageCode: 'ar',
    languageName: 'العربية',
    isRtl: true,
    nativeScheme: AyahNumberingScheme.kufi,
  ),
  TafseerSource(
    id: '24',
    slug: 'ar-tafseer-al-saddi',
    title: 'تفسير السعدي (نسخة بديلة)',
    author: 'الشيخ عبد الرحمن بن ناصر السعدي',
    languageCode: 'ar',
    languageName: 'العربية',
    isRtl: true,
    nativeScheme: AyahNumberingScheme.kufi,
  ),
  TafseerSource(
    id: '251',
    slug: 'ar-tafsir-al-mukhtasar',
    title: 'المختصر في تفسير القرآن الكريم',
    author: 'مركز تفسير للدراسات القرآنية',
    languageCode: 'ar',
    languageName: 'العربية',
    isRtl: true,
    nativeScheme: AyahNumberingScheme.kufi,
  ),
  TafseerSource(
    id: '486',
    slug: 'tafsir-ibn-uthaymeen',
    title: 'تفسير القرآن الكريم (ابن عثيمين)',
    author: 'الشيخ محمد بن صالح العثيمين',
    languageCode: 'ar',
    languageName: 'العربية',
    isRtl: true,
    nativeScheme: AyahNumberingScheme.kufi,
  ),
  TafseerSource(
    id: '525',
    slug: 'adwa-al-bayan',
    title: 'أضواء البيان في إيضاح القرآن بالقرآن',
    author: 'الشيخ محمد الأمين الشنقيطي',
    languageCode: 'ar',
    languageName: 'العربية',
    isRtl: true,
    nativeScheme: AyahNumberingScheme.kufi,
  ),
  TafseerSource(
    id: '507',
    slug: 'abu-bakr-jabir-al-jazairi',
    title: 'أيسر التفاسير لكلام العلي الكبير',
    author: 'الشيخ أبو بكر جابر الجزائري',
    languageCode: 'ar',
    languageName: 'العربية',
    isRtl: true,
    nativeScheme: AyahNumberingScheme.kufi,
  ),
  TafseerSource(
    id: '500',
    slug: 'tafsir-ibn-al-qayyim',
    title: 'التفسير القيم (ابن القيم)',
    author: 'الإمام شمس الدين ابن قيم الجوزية',
    languageCode: 'ar',
    languageName: 'العربية',
    isRtl: true,
    nativeScheme: AyahNumberingScheme.kufi,
  ),
  TafseerSource(
    id: '502',
    slug: 'tafsir-ibn-abi-hatim',
    title: 'تفسير القرآن العظيم (ابن أبي حاتم)',
    author: 'الإمام عبد الرحمن بن أبي حاتم الرازي',
    languageCode: 'ar',
    languageName: 'العربية',
    isRtl: true,
    nativeScheme: AyahNumberingScheme.kufi,
  ),
  TafseerSource(
    id: '494',
    slug: 'fath-al-qadir-al-shawkani',
    title: 'فتح القدير',
    author: 'الإمام محمد بن علي الشوكاني',
    languageCode: 'ar',
    languageName: 'العربية',
    isRtl: true,
    nativeScheme: AyahNumberingScheme.kufi,
  ),
  TafseerSource(
    id: '495',
    slug: 'fath-al-bayan-li-al-qanuji',
    title: 'فتح البيان في مقاصد القرآن',
    author: 'العلامة صديق حسن خان القنوجي',
    languageCode: 'ar',
    languageName: 'العربية',
    isRtl: true,
    nativeScheme: AyahNumberingScheme.kufi,
  ),
  TafseerSource(
    id: '9006',
    slug: 'ar-tafsir-abd-al-razzaq',
    title: 'تفسير عبد الرزاق الصنعاني',
    author: 'الإمام عبد الرزاق بن همام الصنعاني',
    languageCode: 'ar',
    languageName: 'العربية',
    isRtl: true,
    nativeScheme: AyahNumberingScheme.kufi,
  ),
  TafseerSource(
    id: '9026',
    slug: 'ar-tafsir-mujahid',
    title: 'تفسير مجاهد',
    author: 'الإمام مجاهد بن جبر المكي',
    languageCode: 'ar',
    languageName: 'العربية',
    isRtl: true,
    nativeScheme: AyahNumberingScheme.kufi,
  ),
  TafseerSource(
    id: '9027',
    slug: 'ar-tafsir-sufyan-al-thawri',
    title: 'تفسير سفيان الثوري',
    author: 'الإمام سفيان بن سعيد الثوري',
    languageCode: 'ar',
    languageName: 'العربية',
    isRtl: true,
    nativeScheme: AyahNumberingScheme.kufi,
  ),
  TafseerSource(
    id: '35',
    slug: 'en-tafisr-ibn-kathir',
    title: 'Tafsir Ibn Kathir',
    author: 'Hafiz Imaduddin Ibn Kathir',
    languageCode: 'en',
    languageName: 'English',
    isRtl: false,
    nativeScheme: AyahNumberingScheme.kufi,
  ),
  TafseerSource(
    id: '266',
    slug: 'en-tafsir-al-mukhtasar',
    title: 'Al-Mukhtasar in Interpreting the Noble Quran',
    author: 'Tafsir Center for Quranic Studies',
    languageCode: 'en',
    languageName: 'English',
    isRtl: false,
    nativeScheme: AyahNumberingScheme.kufi,
  ),
];

const builtInReciters = <Reciter>[
  Reciter(
    id: 'yassin-al-jazaery-warsh',
    nameAr: 'القارئ ياسين الجزائري',
    nameEn: 'Yassin Al-Jazaery',
    riwayah: QiraahRiwayah.warshAzraq,
    nativeScheme: AyahNumberingScheme.kufi,
    urlTemplate:
        'https://everyayah.com/data/warsh/warsh_yassin_al_jazaery_64kbps/{surah3}{ayah3}.mp3',
  ),
  Reciter(
    id: 'ibrahim-aldosary-warsh',
    nameAr: 'القارئ إبراهيم الدوسري',
    nameEn: 'Ibrahim Al-Dosary',
    riwayah: QiraahRiwayah.warshAzraq,
    nativeScheme: AyahNumberingScheme.kufi,
    urlTemplate:
        'https://everyayah.com/data/warsh/warsh_ibrahim_aldosary_128kbps/{surah3}{ayah3}.mp3',
  ),
  Reciter(
    id: 'abdul-basit-warsh',
    nameAr: 'القارئ عبد الباسط عبد الصمد (ورش)',
    nameEn: 'Abdul Basit Abdul Samad',
    riwayah: QiraahRiwayah.warshAzraq,
    nativeScheme: AyahNumberingScheme.madaniAkhir,
    urlTemplate:
        'https://everyayah.com/data/warsh/warsh_Abdul_Basit_128kbps/{surah3}{ayah3}.mp3',
  ),
  Reciter(
    id: 'husary-hafs',
    nameAr: 'القارئ محمود خليل الحصري',
    nameEn: 'Mahmoud Khalil Al-Husary',
    riwayah: QiraahRiwayah.hafsAsim,
    nativeScheme: AyahNumberingScheme.kufi,
    urlTemplate:
        'https://everyayah.com/data/Husary_128kbps/{surah3}{ayah3}.mp3',
  ),
  Reciter(
    id: 'fares-abbad-hafs',
    nameAr: 'القارئ فارس عباد',
    nameEn: 'Fares Abbad',
    riwayah: QiraahRiwayah.hafsAsim,
    nativeScheme: AyahNumberingScheme.kufi,
    urlTemplate:
        'https://everyayah.com/data/Fares_Abbad_64kbps/{surah3}{ayah3}.mp3',
  ),
  Reciter(
    id: 'ali-jaber-hafs',
    nameAr: 'القارئ علي جابر',
    nameEn: 'Ali Jaber',
    riwayah: QiraahRiwayah.hafsAsim,
    nativeScheme: AyahNumberingScheme.kufi,
    urlTemplate:
        'https://everyayah.com/data/Ali_Jaber_64kbps/{surah3}{ayah3}.mp3',
  ),
];

class TafsirApiCdnProvider implements TafseerProvider {
  final StaticQuranReferenceService _refService;
  final String _cacheRoot;
  final http.Client _httpClient;
  final Map<String, String> _memoryCache = {};

  TafsirApiCdnProvider({
    required StaticQuranReferenceService refService,
    required String dataRoot,
    http.Client? httpClient,
  })  : _refService = refService,
        _cacheRoot = p.join(dataRoot, 'cache', 'tafseer'),
        _httpClient = httpClient ?? http.Client();

  @override
  List<TafseerSource> getSources() => builtInTafseerSources;

  @override
  Future<TafseerEntry> getTafseer(String sourceId, QualifiedAyahRef ref) async {
    final source = builtInTafseerSources.firstWhere(
      (s) => s.id == sourceId,
      orElse: () => builtInTafseerSources.first,
    );
    await _refService.ensureInitialized();
    final mappedRefs =
        _refService.mapAyahBetweenSchemes(ref, source.nativeScheme);

    final parts = <String>[];
    for (final kRef in mappedRefs) {
      final cacheKey = '${source.slug}:${kRef.surah}:${kRef.ayah}';
      var text = _memoryCache[cacheKey];
      if (text == null || text.isEmpty) {
        final diskFile = File(p.join(
          _cacheRoot,
          source.slug,
          '${kRef.surah}_${kRef.ayah}.json',
        ));
        if (await diskFile.exists()) {
          try {
            final decoded = jsonDecode(await diskFile.readAsString()) as Map;
            text = (decoded['text'] as String?)?.trim() ?? '';
          } catch (_) {}
        }
      }
      if (text == null || text.isEmpty) {
        try {
          final url =
              'https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/${source.slug}/${kRef.surah}/${kRef.ayah}.json';
          final res = await _httpClient
              .get(Uri.parse(url))
              .timeout(const Duration(seconds: 12));
          if (res.statusCode == 200) {
            final decoded = jsonDecode(utf8.decode(res.bodyBytes)) as Map;
            text = (decoded['text'] as String?)?.trim() ?? '';
          } else {
            final surahUrl =
                'https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/${source.slug}/${kRef.surah}.json';
            final sRes = await _httpClient
                .get(Uri.parse(surahUrl))
                .timeout(const Duration(seconds: 12));
            if (sRes.statusCode == 200) {
              final decoded = jsonDecode(utf8.decode(sRes.bodyBytes)) as Map;
              final ayahs = decoded['ayahs'];
              if (ayahs is List) {
                for (final item in ayahs) {
                  if (item is Map && item['ayah'] == kRef.ayah) {
                    text = (item['text'] as String?)?.trim() ?? '';
                    break;
                  }
                }
              }
            }
          }
          if (text != null && text.isNotEmpty) {
            _memoryCache[cacheKey] = text;
            final diskFile = File(p.join(
              _cacheRoot,
              source.slug,
              '${kRef.surah}_${kRef.ayah}.json',
            ));
            await diskFile.parent.create(recursive: true);
            await diskFile.writeAsString(jsonEncode({'text': text}));
          }
        } catch (_) {
          // Offline / CDN unreachable
        }
      }
      if (text != null && text.isNotEmpty) {
        _memoryCache[cacheKey] = text;
        parts.add(text);
      }
    }

    return TafseerEntry(
      sourceId: source.id,
      languageCode: source.languageCode,
      isRtl: source.isRtl,
      requestedRef: ref,
      resolvedRefs: mappedRefs,
      text: parts.join('\n\n'),
    );
  }
}

class EveryAyahRecitationProvider implements RecitationProvider {
  final StaticQuranReferenceService _refService;

  EveryAyahRecitationProvider(this._refService);

  @override
  List<Reciter> getReciters() => builtInReciters;

  List<Reciter> listReciters({QiraahRiwayah? riwayah}) {
    if (riwayah == null) return builtInReciters;
    final exact = builtInReciters.where((r) => r.riwayah == riwayah).toList();
    return exact.isNotEmpty ? exact : builtInReciters;
  }

  @override
  Future<ResolvedAyahAudio> resolveAyahAudio(
    String reciterId,
    QualifiedAyahRef ref, {
    QiraahRiwayah? activeMushafRiwayah,
  }) async {
    final reciter = builtInReciters.firstWhere(
      (r) => r.id == reciterId,
      orElse: () => builtInReciters.first,
    );
    await _refService.ensureInitialized();
    final mapped = _refService.mapAyahBetweenSchemes(ref, reciter.nativeScheme);
    final target = mapped.isNotEmpty ? mapped.first : ref;
    final surah3 = target.surah.toString().padLeft(3, '0');
    final ayah3 = target.ayah.toString().padLeft(3, '0');
    final url = reciter.urlTemplate
        .replaceAll('{surah3}', surah3)
        .replaceAll('{ayah3}', ayah3);

    return ResolvedAyahAudio(
      audioUrl: url,
      isRiwayahExactMatch:
          activeMushafRiwayah == null || reciter.riwayah == activeMushafRiwayah,
      resolvedRef: target,
    );
  }
}

String _scoreToTier(double score) {
  if (score >= 600) return 'extreme';
  if (score >= 250) return 'high';
  if (score >= 80) return 'moderate';
  return 'low';
}

class ConfScoreMutashabihatProvider implements MutashabihatProvider {
  final StaticQuranReferenceService _refService;
  final AssetBundle _bundle;
  final Map<int, Map<String, dynamic>> _surahCache = {};

  ConfScoreMutashabihatProvider({
    required StaticQuranReferenceService refService,
    AssetBundle? bundle,
  })  : _refService = refService,
        _bundle = bundle ?? rootBundle;

  Future<Map<String, dynamic>> _loadSurahScores(int surah) async {
    final cached = _surahCache[surah];
    if (cached != null) return cached;
    final padded = surah.toString().padLeft(3, '0');
    try {
      final raw = await _bundle
          .loadString('assets/data/mutashabihat/surah_$padded.json');
      final decoded = Map<String, dynamic>.from(jsonDecode(raw) as Map);
      _surahCache[surah] = decoded;
      return decoded;
    } catch (_) {
      return const {};
    }
  }

  @override
  Future<AyahMutashabihatProfile?> getAyahProfile(
    QualifiedAyahRef ref, {
    String? mushafId,
  }) async {
    await _refService.ensureInitialized();
    final kufiRefs =
        _refService.mapAyahBetweenSchemes(ref, AyahNumberingScheme.kufi);
    if (kufiRefs.isEmpty) return null;
    final kRef = kufiRefs.first;

    final catalog = _refService.getSurahCatalog(AyahNumberingScheme.kufi);
    final surahNameAr = catalog[kRef.surah - 1].nameAr;
    final textAr =
        (await _refService.getAyahTextKufi(kRef.surah, kRef.ayah)) ?? '';

    final surahScores = await _loadSurahScores(kRef.surah);
    final rawEntry = surahScores['${kRef.ayah}'];
    if (rawEntry is! Map) {
      return AyahMutashabihatProfile(
        ref: kRef,
        surahNameAr: surahNameAr,
        textAr: textAr,
        confusabilityScore: 0,
        tier: 'low',
        competitors: const [],
      );
    }

    final entry = Map<String, dynamic>.from(rawEntry);
    final score = (entry['score'] as num?)?.toDouble() ?? 0.0;
    final rawCompetitors = (entry['competitors'] as List?) ?? const [];
    final competitors = <ConfusableCompetitor>[];

    for (final item in rawCompetitors) {
      if (item is! Map) continue;
      final cm = Map<String, dynamic>.from(item);
      final idStr = (cm['id'] as String?) ?? '';
      final parts = idStr.split(':');
      if (parts.length != 2) continue;
      final cSurah = int.tryParse(parts[0]);
      final cAyah = int.tryParse(parts[1]);
      if (cSurah == null || cAyah == null) continue;

      final cRefKufi = QualifiedAyahRef(
        scheme: AyahNumberingScheme.kufi,
        surah: cSurah,
        ayah: cAyah,
      );
      final cText = (await _refService.getAyahTextKufi(cSurah, cAyah)) ?? '';
      int? pageInMushaf;
      if (mushafId != null) {
        final loc = await _refService.resolveAyahInMushaf(mushafId, cRefKufi);
        if (loc != null && loc.slices.isNotEmpty) {
          pageInMushaf = loc.slices.first.canonicalPage;
        }
      }

      competitors.add(ConfusableCompetitor(
        ref: cRefKufi,
        surahNameAr: catalog[cSurah - 1].nameAr,
        textAr: cText,
        similarityScore: (cm['sim'] as num?)?.toDouble() ?? 0.0,
        sharedNgrams: ((cm['ngrams'] as List?) ?? const [])
            .map((e) => e.toString())
            .toList(),
        canonicalPageInMushaf: pageInMushaf,
      ));
    }

    return AyahMutashabihatProfile(
      ref: kRef,
      surahNameAr: surahNameAr,
      textAr: textAr,
      confusabilityScore: score,
      tier: _scoreToTier(score),
      competitors: competitors,
    );
  }
}
