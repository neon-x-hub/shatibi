import 'dart:convert';
import 'dart:math' as math;
import 'package:flutter/services.dart';
import '../../domain/common/errors.dart';
import '../../domain/deck/entities.dart';
import '../../domain/quran/types.dart';
import '../../domain/storage/provider.dart';
import 'static_reference_service.dart';

class UnifiedQuranPartitioner {
  final StaticQuranReferenceService _refService;
  final MushafPackageStore _packageStore;
  final AssetBundle _bundle;

  List<Map<String, dynamic>>? _warshThumunsCache;
  List<Map<String, dynamic>>? _hafsQuartersCache;
  final Map<String, bool> _mushafThumunSupportCache = {};

  static const _thumunOrdinalAr = [
    '',
    'الثمن الأول',
    'الثمن الثاني',
    'الثمن الثالث',
    'الثمن الرابع',
    'الثمن الخامس',
    'الثمن السادس',
    'الثمن السابع',
    'الثمن الثامن',
  ];

  static const _rubOrdinalAr = [
    '',
    'الربع الأول',
    'الربع الثاني',
    'الربع الثالث',
    'الربع الرابع',
  ];

  UnifiedQuranPartitioner({
    required StaticQuranReferenceService refService,
    required MushafPackageStore packageStore,
    AssetBundle? bundle,
  })  : _refService = refService,
        _packageStore = packageStore,
        _bundle = bundle ?? rootBundle;

  Future<bool> _mushafHasThumunMarkers(String? mushafSlug) async {
    if (mushafSlug == null || mushafSlug.isEmpty) return false;
    final cached = _mushafThumunSupportCache[mushafSlug];
    if (cached != null) return cached;
    try {
      final summaries = await _packageStore.getPageSummary(mushafSlug);
      final supported = summaries.any((p) => p.hasThumun);
      _mushafThumunSupportCache[mushafSlug] = supported;
      return supported;
    } catch (_) {
      _mushafThumunSupportCache[mushafSlug] = false;
      return false;
    }
  }

  Future<List<Map<String, dynamic>>> _loadWarshThumuns() async {
    if (_warshThumunsCache == null) {
      final raw = await _bundle
          .loadString('assets/data/quran-catalog/warsh_thumuns.json');
      final parsed = jsonDecode(raw) as Map<String, dynamic>;
      _warshThumunsCache = (parsed['thumuns'] as List)
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();
    }
    return _warshThumunsCache!;
  }

  Future<List<Map<String, dynamic>>> _loadHafsQuarters() async {
    if (_hafsQuartersCache == null) {
      final raw = await _bundle
          .loadString('assets/data/quran-catalog/hafs_quarters.json');
      final parsed = jsonDecode(raw) as Map<String, dynamic>;
      _hafsQuartersCache = (parsed['quarters'] as List)
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();
    }
    return _hafsQuartersCache!;
  }

  Future<String?> _resolveOpeningSnippet(int surahKufi, int ayahKufi,
      [String? explicitSnippet]) async {
    if (explicitSnippet != null && explicitSnippet.trim().isNotEmpty) {
      return explicitSnippet.trim();
    }
    final text = await _refService.getAyahTextKufi(surahKufi, ayahKufi);
    if (text == null || text.isEmpty) return null;
    final words = text.trim().split(RegExp(r'\s+')).take(5).toList();
    return words.join(' ');
  }

  String _formatAyahCountAr(int count) {
    if (count == 1) return 'آية واحدة';
    if (count == 2) return 'آيتان';
    if (count <= 10) return '$count آيات';
    return '$count آية';
  }

  String _normalizeAr(String s) {
    return s
        .replaceAll(RegExp(r'[\u064b-\u065f\u0670\u06d6-\u06ed\u0640]'), '')
        .replaceAll(RegExp(r'[أإآٱ]'), 'ا')
        .replaceAll('ى', 'ي')
        .trim();
  }

  Future<bool> _shouldIncludeMidSplitAyahInFirstHalf(
    int surahKufi,
    int ayahKufi,
    String? midStartsWithAr,
  ) async {
    if (midStartsWithAr == null || midStartsWithAr.isEmpty) return false;
    final rawText = await _refService.getAyahTextKufi(surahKufi, ayahKufi);
    if (rawText == null || rawText.isEmpty) return false;
    final normText = _normalizeAr(rawText);
    final words = _normalizeAr(midStartsWithAr)
        .split(RegExp(r'\s+'))
        .where((w) => w.isNotEmpty)
        .toList();
    if (normText.isEmpty || words.isEmpty) return false;

    var pos =
        words.length >= 2 ? normText.indexOf(words.take(2).join(' ')) : -1;
    if (pos < 0) pos = normText.indexOf(words[0]);
    if (pos < 0) return false;
    return pos / normText.length >= 0.5;
  }

  ({int from, int to}) _validateHizbRange(int? fromHizb, int? toHizb) {
    final from = fromHizb ?? 1;
    final to = toHizb ?? 60;
    if (from < 1 || to > 60 || from > to) {
      throw ValidationError(
        'INVALID_HIZB_RANGE',
        'نطاق الأحزاب غير صالح ($from..$to). يجب أن يكون بين ١ و ٦٠.',
      );
    }
    return (from: from, to: to);
  }

  void validateConfig(PartitionConfig config, {int? mushafPageCount}) {
    switch (config.strategy) {
      case PartitionStrategyId.thumun:
        if (config.fromGlobalThumun != null || config.toGlobalThumun != null) {
          final from = config.fromGlobalThumun ?? 1;
          final to = config.toGlobalThumun ?? 480;
          if (from < 1 || to > 480 || from > to) {
            throw ValidationError(
                'INVALID_THUMUN_RANGE', 'نطاق الأثمان غير صالح ($from..$to).');
          }
        } else {
          _validateHizbRange(config.fromHizb, config.toHizb);
        }
        break;
      case PartitionStrategyId.hafsRub:
        if (config.unit == DivisionUnit.thumun) {
          throw const ValidationError('INVALID_HAFS_UNIT',
              'تقسيم حفص القياسي يدعم الربع والحزب والجزء فقط (لا يدعم الثمن).');
        }
        _validateHizbRange(config.fromHizb, config.toHizb);
        break;
      case PartitionStrategyId.hafsRubWarshThumun:
        _validateHizbRange(config.fromHizb, config.toHizb);
        break;
      case PartitionStrategyId.ayahCount:
        final n = config.ayahsPerCard ?? 0;
        if (n < 1 || n > 300) {
          throw const ValidationError('INVALID_AYAH_COUNT',
              'عدد الآيات لكل بطاقة يجب أن يكون بين ١ و ٣٠٠.');
        }
        if (config.rangeMode == 'surah_range') {
          final fs = config.fromSurah ?? 1;
          final ts = config.toSurah ?? 114;
          if (fs < 1 || ts > 114 || fs > ts) {
            throw ValidationError(
                'INVALID_SURAH_RANGE', 'نطاق السور غير صالح ($fs..$ts).');
          }
        } else if (config.rangeMode == 'hizb_range') {
          _validateHizbRange(config.fromHizb, config.toHizb);
        }
        break;
      case PartitionStrategyId.page:
        final p = config.pagesPerCard ?? 0;
        if (p < 1 || p > 30) {
          throw const ValidationError('INVALID_PAGES_PER_CARD',
              'عدد الصفحات لكل بطاقة يجب أن يكون بين ١ و ٣٠.');
        }
        final maxP = mushafPageCount ?? 606;
        final fp = config.fromPage ?? 1;
        final tp = config.toPage ?? maxP;
        if (fp < 1 || tp > maxP || fp > tp) {
          throw ValidationError(
              'INVALID_PAGE_RANGE', 'نطاق الصفحات غير صالح ($fp..$tp).');
        }
        break;
    }
  }

  List<({int surah, int ayah, String surahNameAr})> _buildLinearRefs(
    AyahNumberingScheme scheme, [
    int fromSurah = 1,
    int toSurah = 114,
  ]) {
    final catalog = _refService.getSurahCatalog(scheme);
    final out = <({int surah, int ayah, String surahNameAr})>[];
    for (int s = fromSurah; s <= toSurah; s++) {
      final meta = catalog[s - 1];
      for (int a = 1; a <= meta.ayahCount; a++) {
        out.add((surah: s, ayah: a, surahNameAr: meta.nameAr));
      }
    }
    return out;
  }

  List<({int surah, int ayah, String surahNameAr})> _sliceLinearRefs(
    List<({int surah, int ayah, String surahNameAr})> refs,
    ({int surah, int ayah}) start,
    ({int surah, int ayah}) end,
  ) {
    final sIdx =
        refs.indexWhere((r) => r.surah == start.surah && r.ayah == start.ayah);
    final eIdx =
        refs.indexWhere((r) => r.surah == end.surah && r.ayah == end.ayah);
    if (sIdx < 0 || eIdx < 0 || eIdx < sIdx) return [];
    return refs.sublist(sIdx, eIdx + 1);
  }

  ({({int surah, int ayah}) start, ({int surah, int ayah}) end})
      _mapKufiPairToScheme(
    ({int surah, int ayah}) startKufi,
    ({int surah, int ayah}) endKufi,
    AyahNumberingScheme scheme,
  ) {
    if (scheme == AyahNumberingScheme.kufi) {
      return (start: startKufi, end: endKufi);
    }
    final mappedStart = _refService.mapAyahBetweenSchemes(
      QualifiedAyahRef(
          scheme: AyahNumberingScheme.kufi,
          surah: startKufi.surah,
          ayah: startKufi.ayah),
      scheme,
    );
    final mappedEnd = _refService.mapAyahBetweenSchemes(
      QualifiedAyahRef(
          scheme: AyahNumberingScheme.kufi,
          surah: endKufi.surah,
          ayah: endKufi.ayah),
      scheme,
    );
    return (
      start: (
        surah: mappedStart.first.surah,
        ayah: mappedStart.first.ayah,
      ),
      end: (
        surah: mappedEnd.last.surah,
        ayah: mappedEnd.last.ayah,
      ),
    );
  }

  List<QuranRangeAyahItem> _mergeAdjacentAyahItems(
      List<QuranRangeAyahItem> items) {
    final out = <QuranRangeAyahItem>[];
    for (final item in items) {
      if (out.isNotEmpty &&
          out.last.surah == item.surah &&
          out.last.ayah == item.ayah) {
        final prev = out.last;
        if ((prev.portion == AyahPortion.firstPart &&
                item.portion == AyahPortion.secondPart) ||
            (prev.portion == AyahPortion.secondPart &&
                item.portion == AyahPortion.firstPart) ||
            item.portion == AyahPortion.full) {
          out[out.length - 1] = QuranRangeAyahItem(
            surah: prev.surah,
            ayah: prev.ayah,
            portion: AyahPortion.full,
          );
        }
      } else {
        out.add(item);
      }
    }
    return out;
  }

  Future<List<GeneratedCardSeed>> generatePartitions({
    required QiraahRiwayah riwayah,
    required AyahNumberingScheme numberingScheme,
    required PartitionConfig config,
    String? mushafSlug,
    int? mushafPageCount,
  }) async {
    await _refService.ensureInitialized();
    validateConfig(config, mushafPageCount: mushafPageCount);

    switch (config.strategy) {
      case PartitionStrategyId.thumun:
        return _generateWarshDivisions(numberingScheme, config);
      case PartitionStrategyId.hafsRub:
        return _generateHafsDivisions(numberingScheme, config);
      case PartitionStrategyId.hafsRubWarshThumun:
        return _generateHafsWithWarshThumuns(
            numberingScheme, config, mushafSlug);
      case PartitionStrategyId.ayahCount:
        return _generateByAyahCount(riwayah, numberingScheme, config);
      case PartitionStrategyId.page:
        return _generateByPages(
            numberingScheme, config, mushafSlug, mushafPageCount);
    }
  }

  Future<List<GeneratedCardSeed>> _generateWarshDivisions(
    AyahNumberingScheme scheme,
    PartitionConfig config,
  ) async {
    final all = await _loadWarshThumuns();
    final unit = config.unit ?? DivisionUnit.thumun;
    int fromT;
    int toT;
    if (config.fromGlobalThumun != null || config.toGlobalThumun != null) {
      fromT = config.fromGlobalThumun ?? 1;
      toT = config.toGlobalThumun ?? 480;
    } else {
      final range = _validateHizbRange(config.fromHizb, config.toHizb);
      fromT = (range.from - 1) * 8 + 1;
      toT = range.to * 8;
    }

    final selected = all.where((t) {
      final n = (t['thumun_number'] as num).toInt();
      return n >= fromT && n <= toT;
    }).toList();

    final groupSize = unit == DivisionUnit.thumun
        ? 1
        : unit == DivisionUnit.rub
            ? 2
            : unit == DivisionUnit.hizb
                ? 8
                : 16;

    final seeds = <GeneratedCardSeed>[];
    for (int i = 0; i < selected.length; i += groupSize) {
      final chunk =
          selected.sublist(i, math.min(selected.length, i + groupSize));
      final first = chunk.first;
      final last = chunk.last;
      final fStart = Map<String, dynamic>.from(first['start'] as Map);
      final lEnd = Map<String, dynamic>.from(last['end'] as Map);

      final fSurah = (fStart['surah_number'] as num).toInt();
      final fAyah = (fStart['ayah_number'] as num).toInt();
      final lSurah = (lEnd['surah_number'] as num).toInt();
      final lAyah = (lEnd['ayah_number'] as num).toInt();

      final openingSnippet = await _resolveOpeningSnippet(
        fSurah,
        fAyah,
        fStart['mid_ayah_starts_with_ar'] as String?,
      );

      final mapped = _mapKufiPairToScheme(
        (surah: fSurah, ayah: fAyah),
        (surah: lSurah, ayah: lAyah),
        scheme,
      );

      final ayahItems = scheme == AyahNumberingScheme.kufi
          ? _mergeAdjacentAyahItems(
              chunk.expand((t) {
                return (t['ayahs'] as List).map((a) {
                  final m = Map<String, dynamic>.from(a as Map);
                  return QuranRangeAyahItem(
                    surah: (m['surah_number'] as num).toInt(),
                    ayah: (m['ayah_number'] as num).toInt(),
                    portion: AyahPortion.fromWire(m['portion'] as String?),
                  );
                });
              }).toList(),
            )
          : null;

      final hizbNum = (first['hizb_number'] as num).toInt();
      final thumunInHizb = (first['thumun_in_hizb'] as num).toInt();
      final juzNum = (first['juz_number'] as num).toInt();
      final thumunNum = (first['thumun_number'] as num).toInt();

      String ordinalLabel;
      if (unit == DivisionUnit.thumun) {
        ordinalLabel = 'الحزب $hizbNum • ${_thumunOrdinalAr[thumunInHizb]}';
      } else if (unit == DivisionUnit.rub) {
        final rubIdx = (thumunInHizb / 2).ceil();
        ordinalLabel = 'الحزب $hizbNum • ${_rubOrdinalAr[rubIdx]}';
      } else if (unit == DivisionUnit.hizb) {
        ordinalLabel = 'الحزب $hizbNum';
      } else {
        ordinalLabel = 'الجزء $juzNum';
      }

      final fSurahName = fStart['surah_name_ar'] as String;
      final lSurahName = lEnd['surah_name_ar'] as String;
      final labelAr = '$ordinalLabel ($fSurahName $fAyah – $lSurahName $lAyah)';

      seeds.add(
        GeneratedCardSeed(
          partitionIndex: seeds.length,
          ordinalLabel: ordinalLabel,
          contentRef: QuranRangeRef(
            scheme: scheme,
            start: PartitionBoundaryPoint(
              surah: mapped.start.surah,
              ayah: mapped.start.ayah,
              anchor: fStart['is_mid_ayah'] == true
                  ? 'from_thumun_marker'
                  : 'start_of_ayah',
              snippetAr: fStart['mid_ayah_starts_with_ar'] as String?,
            ),
            end: PartitionBoundaryPoint(
              surah: mapped.end.surah,
              ayah: mapped.end.ayah,
              anchor: lEnd['is_mid_ayah'] == true
                  ? 'until_thumun_marker'
                  : 'end_of_ayah',
              snippetAr: lEnd['mid_ayah_ends_with_ar'] as String?,
            ),
            ayahItems: ayahItems,
            meta: QuranRangeMeta(
              juz: juzNum,
              hizb: hizbNum,
              thumunInHizb: unit == DivisionUnit.thumun ? thumunInHizb : null,
              globalThumun: unit == DivisionUnit.thumun ? thumunNum : null,
              quarterInHizb:
                  unit == DivisionUnit.rub ? (thumunInHizb / 2).ceil() : null,
              divisionType: unit.wire,
              surahNameAr: fSurahName,
              openingSnippetAr: openingSnippet,
              labelAr: labelAr,
            ),
          ),
        ),
      );
    }
    return seeds;
  }

  Future<List<GeneratedCardSeed>> _generateHafsDivisions(
    AyahNumberingScheme scheme,
    PartitionConfig config,
  ) async {
    final allQuarters = await _loadHafsQuarters();
    final kufiRefs = _buildLinearRefs(AyahNumberingScheme.kufi);
    final range = _validateHizbRange(config.fromHizb, config.toHizb);
    final unit = config.unit ?? DivisionUnit.rub;

    final fromQ = (range.from - 1) * 4 + 1;
    final toQ = range.to * 4;
    final selected = allQuarters.where((q) {
      final n = (q['quarter_number'] as num).toInt();
      return n >= fromQ && n <= toQ;
    }).toList();

    final groupSize = unit == DivisionUnit.rub
        ? 1
        : unit == DivisionUnit.hizb
            ? 4
            : 8;

    final seeds = <GeneratedCardSeed>[];
    for (int i = 0; i < selected.length; i += groupSize) {
      final chunk =
          selected.sublist(i, math.min(selected.length, i + groupSize));
      final first = chunk.first;
      final last = chunk.last;
      final fStart = Map<String, dynamic>.from(first['start'] as Map);
      final lEnd = Map<String, dynamic>.from(last['end'] as Map);

      final fSurah = (fStart['surah_number'] as num).toInt();
      final fAyah = (fStart['ayah_number'] as num).toInt();
      final lSurah = (lEnd['surah_number'] as num).toInt();
      final lAyah = (lEnd['ayah_number'] as num).toInt();

      final openingSnippet = await _resolveOpeningSnippet(fSurah, fAyah);
      final kufiSlice = _sliceLinearRefs(
          kufiRefs, (surah: fSurah, ayah: fAyah), (surah: lSurah, ayah: lAyah));
      final mapped = _mapKufiPairToScheme(
        (surah: fSurah, ayah: fAyah),
        (surah: lSurah, ayah: lAyah),
        scheme,
      );

      final ayahItems = scheme == AyahNumberingScheme.kufi
          ? kufiSlice
              .map((r) => QuranRangeAyahItem(surah: r.surah, ayah: r.ayah))
              .toList()
          : null;

      final hizbNum = (first['hizb_number'] as num).toInt();
      final qInHizb = (first['quarter_in_hizb'] as num).toInt();
      final juzNum = (first['juz_number'] as num).toInt();
      final qNum = (first['quarter_number'] as num).toInt();

      String ordinalLabel;
      if (unit == DivisionUnit.rub) {
        ordinalLabel = 'الحزب $hizbNum • ${_rubOrdinalAr[qInHizb]}';
      } else if (unit == DivisionUnit.hizb) {
        ordinalLabel = 'الحزب $hizbNum';
      } else {
        ordinalLabel = 'الجزء $juzNum';
      }

      final fSurahName = fStart['surah_name_ar'] as String;
      final lSurahName = lEnd['surah_name_ar'] as String;
      final labelAr = '$ordinalLabel ($fSurahName $fAyah – $lSurahName $lAyah)';

      seeds.add(
        GeneratedCardSeed(
          partitionIndex: seeds.length,
          ordinalLabel: ordinalLabel,
          contentRef: QuranRangeRef(
            scheme: scheme,
            start: PartitionBoundaryPoint(
              surah: mapped.start.surah,
              ayah: mapped.start.ayah,
              anchor: 'start_of_ayah',
            ),
            end: PartitionBoundaryPoint(
              surah: mapped.end.surah,
              ayah: mapped.end.ayah,
              anchor: 'end_of_ayah',
            ),
            ayahItems: ayahItems,
            meta: QuranRangeMeta(
              juz: juzNum,
              hizb: hizbNum,
              quarterInHizb: unit == DivisionUnit.rub ? qInHizb : null,
              globalQuarter: unit == DivisionUnit.rub ? qNum : null,
              divisionType: unit.wire,
              surahNameAr: fSurahName,
              openingSnippetAr: openingSnippet,
              labelAr: labelAr,
            ),
          ),
        ),
      );
    }
    return seeds;
  }

  Future<List<GeneratedCardSeed>> _generateHafsWithWarshThumuns(
    AyahNumberingScheme scheme,
    PartitionConfig config,
    String? mushafSlug,
  ) async {
    final unit = config.unit ?? DivisionUnit.thumun;
    if (unit != DivisionUnit.thumun) {
      return _generateHafsDivisions(
        scheme,
        PartitionConfig(
          strategy: PartitionStrategyId.hafsRub,
          unit: unit,
          fromHizb: config.fromHizb,
          toHizb: config.toHizb,
        ),
      );
    }

    final allQuarters = await _loadHafsQuarters();
    final warshThumuns = await _loadWarshThumuns();
    final hasThumunMarkers = await _mushafHasThumunMarkers(mushafSlug);
    final kufiRefs = _buildLinearRefs(AyahNumberingScheme.kufi);
    final range = _validateHizbRange(config.fromHizb, config.toHizb);

    final fromQ = (range.from - 1) * 4 + 1;
    final toQ = range.to * 4;
    final selectedQuarters = allQuarters.where((q) {
      final n = (q['quarter_number'] as num).toInt();
      return n >= fromQ && n <= toQ;
    }).toList();

    final seeds = <GeneratedCardSeed>[];

    for (final q in selectedQuarters) {
      final qNum = (q['quarter_number'] as num).toInt();
      final qStartMap = Map<String, dynamic>.from(q['start'] as Map);
      final qEndMap = Map<String, dynamic>.from(q['end'] as Map);
      final prevWarshThumun = warshThumuns[(qNum - 1) * 2];
      final midWarshThumun = warshThumuns[(qNum - 1) * 2 + 1];
      final midStartMap =
          Map<String, dynamic>.from(midWarshThumun['start'] as Map);
      final prevEndMap =
          Map<String, dynamic>.from(prevWarshThumun['end'] as Map);

      final qStart = (
        surah: (qStartMap['surah_number'] as num).toInt(),
        ayah: (qStartMap['ayah_number'] as num).toInt(),
      );
      final qEnd = (
        surah: (qEndMap['surah_number'] as num).toInt(),
        ayah: (qEndMap['ayah_number'] as num).toInt(),
      );
      final midStart = (
        surah: (midStartMap['surah_number'] as num).toInt(),
        ayah: (midStartMap['ayah_number'] as num).toInt(),
      );
      final isMidAyah = midStartMap['is_mid_ayah'] == true;

      final sIdx = kufiRefs
          .indexWhere((r) => r.surah == qStart.surah && r.ayah == qStart.ayah);
      final midIdx = kufiRefs.indexWhere(
          (r) => r.surah == midStart.surah && r.ayah == midStart.ayah);
      final eIdx = kufiRefs
          .indexWhere((r) => r.surah == qEnd.surah && r.ayah == qEnd.ayah);

      final effectiveMidAyah = isMidAyah && hasThumunMarkers;
      late ({int surah, int ayah}) firstEnd;
      late ({int surah, int ayah, String surahNameAr}) secondStart;

      if (effectiveMidAyah) {
        firstEnd = midStart;
        secondStart = (
          surah: midStart.surah,
          ayah: midStart.ayah,
          surahNameAr: midStartMap['surah_name_ar'] as String,
        );
      } else if (isMidAyah) {
        final includeInFirst = await _shouldIncludeMidSplitAyahInFirstHalf(
          midStart.surah,
          midStart.ayah,
          midStartMap['mid_ayah_starts_with_ar'] as String?,
        );
        final firstEndIdx = (includeInFirst && midIdx < eIdx)
            ? midIdx
            : (midIdx > sIdx ? midIdx - 1 : midIdx);
        final secondStartIdx = math.min(eIdx, firstEndIdx + 1);
        final fe = kufiRefs[math.max(0, firstEndIdx)];
        firstEnd = (surah: fe.surah, ayah: fe.ayah);
        secondStart = kufiRefs[math.max(0, secondStartIdx)];
      } else {
        final fe = kufiRefs[math.max(0, midIdx - 1)];
        firstEnd = (surah: fe.surah, ayah: fe.ayah);
        secondStart = kufiRefs[math.max(0, midIdx)];
      }

      final firstHalfRefs = _sliceLinearRefs(kufiRefs, qStart, firstEnd);
      final secondHalfRefs = _sliceLinearRefs(
          kufiRefs, (surah: secondStart.surah, ayah: secondStart.ayah), qEnd);

      final hizbNum = (q['hizb_number'] as num).toInt();
      final juzNum = (q['juz_number'] as num).toInt();
      final qInHizb = (q['quarter_in_hizb'] as num).toInt();
      final thumun1InHizb = (qInHizb - 1) * 2 + 1;
      final thumun2InHizb = thumun1InHizb + 1;
      final globalT1 = (qNum - 1) * 2 + 1;
      final globalT2 = globalT1 + 1;

      final mapped1 = _mapKufiPairToScheme(qStart, firstEnd, scheme);
      final ordinal1 = 'الحزب $hizbNum • ${_thumunOrdinalAr[thumun1InHizb]}';
      final fSurahName = qStartMap['surah_name_ar'] as String;
      final l1SurahName =
          firstHalfRefs.isNotEmpty ? firstHalfRefs.last.surahNameAr : '';

      seeds.add(
        GeneratedCardSeed(
          partitionIndex: seeds.length,
          ordinalLabel: ordinal1,
          contentRef: QuranRangeRef(
            scheme: scheme,
            start: PartitionBoundaryPoint(
              surah: mapped1.start.surah,
              ayah: mapped1.start.ayah,
              anchor: 'start_of_ayah',
            ),
            end: PartitionBoundaryPoint(
              surah: mapped1.end.surah,
              ayah: mapped1.end.ayah,
              anchor: effectiveMidAyah ? 'until_thumun_marker' : 'end_of_ayah',
              snippetAr: effectiveMidAyah
                  ? prevEndMap['mid_ayah_ends_with_ar'] as String?
                  : null,
            ),
            ayahItems: scheme == AyahNumberingScheme.kufi
                ? [
                    for (int idx = 0; idx < firstHalfRefs.length; idx++)
                      QuranRangeAyahItem(
                        surah: firstHalfRefs[idx].surah,
                        ayah: firstHalfRefs[idx].ayah,
                        portion:
                            effectiveMidAyah && idx == firstHalfRefs.length - 1
                                ? AyahPortion.firstPart
                                : AyahPortion.full,
                      ),
                  ]
                : null,
            meta: QuranRangeMeta(
              juz: juzNum,
              hizb: hizbNum,
              thumunInHizb: thumun1InHizb,
              globalThumun: globalT1,
              divisionType: 'thumun',
              surahNameAr: fSurahName,
              openingSnippetAr:
                  await _resolveOpeningSnippet(qStart.surah, qStart.ayah),
              labelAr:
                  '$ordinal1 ($fSurahName ${qStart.ayah} – $l1SurahName ${firstEnd.ayah})',
            ),
          ),
        ),
      );

      final mapped2 = _mapKufiPairToScheme(
          (surah: secondStart.surah, ayah: secondStart.ayah), qEnd, scheme);
      final ordinal2 = 'الحزب $hizbNum • ${_thumunOrdinalAr[thumun2InHizb]}';
      final qEndSurahName = qEndMap['surah_name_ar'] as String;

      seeds.add(
        GeneratedCardSeed(
          partitionIndex: seeds.length,
          ordinalLabel: ordinal2,
          contentRef: QuranRangeRef(
            scheme: scheme,
            start: PartitionBoundaryPoint(
              surah: mapped2.start.surah,
              ayah: mapped2.start.ayah,
              anchor: effectiveMidAyah ? 'from_thumun_marker' : 'start_of_ayah',
              snippetAr: effectiveMidAyah
                  ? midStartMap['mid_ayah_starts_with_ar'] as String?
                  : null,
            ),
            end: PartitionBoundaryPoint(
              surah: mapped2.end.surah,
              ayah: mapped2.end.ayah,
              anchor: 'end_of_ayah',
            ),
            ayahItems: scheme == AyahNumberingScheme.kufi
                ? [
                    for (int idx = 0; idx < secondHalfRefs.length; idx++)
                      QuranRangeAyahItem(
                        surah: secondHalfRefs[idx].surah,
                        ayah: secondHalfRefs[idx].ayah,
                        portion: effectiveMidAyah && idx == 0
                            ? AyahPortion.secondPart
                            : AyahPortion.full,
                      ),
                  ]
                : null,
            meta: QuranRangeMeta(
              juz: juzNum,
              hizb: hizbNum,
              thumunInHizb: thumun2InHizb,
              globalThumun: globalT2,
              divisionType: 'thumun',
              surahNameAr: secondStart.surahNameAr,
              openingSnippetAr: await _resolveOpeningSnippet(
                secondStart.surah,
                secondStart.ayah,
                effectiveMidAyah
                    ? midStartMap['mid_ayah_starts_with_ar'] as String?
                    : null,
              ),
              labelAr:
                  '$ordinal2 (${secondStart.surahNameAr} ${secondStart.ayah} – $qEndSurahName ${qEnd.ayah})',
            ),
          ),
        ),
      );
    }

    return seeds;
  }

  Future<List<GeneratedCardSeed>> _generateByAyahCount(
    QiraahRiwayah riwayah,
    AyahNumberingScheme scheme,
    PartitionConfig config,
  ) async {
    final rangeMode = config.rangeMode ?? 'full';
    List<({int surah, int ayah, String surahNameAr})> refs;

    if (rangeMode == 'surah_range') {
      refs = _buildLinearRefs(
          scheme, config.fromSurah ?? 1, config.toSurah ?? 114);
    } else if (rangeMode == 'hizb_range') {
      final range = _validateHizbRange(config.fromHizb, config.toHizb);
      late ({int surah, int ayah}) startKufi;
      late ({int surah, int ayah}) endKufi;
      if (riwayah.wire.startsWith('warsh')) {
        final wt = await _loadWarshThumuns();
        final firstT =
            Map<String, dynamic>.from(wt[(range.from - 1) * 8]['start'] as Map);
        final lastT =
            Map<String, dynamic>.from(wt[range.to * 8 - 1]['end'] as Map);
        startKufi = (
          surah: (firstT['surah_number'] as num).toInt(),
          ayah: (firstT['ayah_number'] as num).toInt()
        );
        endKufi = (
          surah: (lastT['surah_number'] as num).toInt(),
          ayah: (lastT['ayah_number'] as num).toInt()
        );
      } else {
        final hq = await _loadHafsQuarters();
        final firstQ =
            Map<String, dynamic>.from(hq[(range.from - 1) * 4]['start'] as Map);
        final lastQ =
            Map<String, dynamic>.from(hq[range.to * 4 - 1]['end'] as Map);
        startKufi = (
          surah: (firstQ['surah_number'] as num).toInt(),
          ayah: (firstQ['ayah_number'] as num).toInt()
        );
        endKufi = (
          surah: (lastQ['surah_number'] as num).toInt(),
          ayah: (lastQ['ayah_number'] as num).toInt()
        );
      }
      final mapped = _mapKufiPairToScheme(startKufi, endKufi, scheme);
      refs =
          _sliceLinearRefs(_buildLinearRefs(scheme), mapped.start, mapped.end);
    } else {
      refs = _buildLinearRefs(scheme);
    }

    final step = config.ayahsPerCard ?? 10;
    final seeds = <GeneratedCardSeed>[];

    for (int i = 0; i < refs.length; i += step) {
      final chunk = refs.sublist(i, math.min(refs.length, i + step));
      final first = chunk.first;
      final last = chunk.last;
      final firstKufi = _refService
          .mapAyahBetweenSchemes(
            QualifiedAyahRef(
                scheme: scheme, surah: first.surah, ayah: first.ayah),
            AyahNumberingScheme.kufi,
          )
          .first;

      final ordinalLabel =
          'المقطع ${seeds.length + 1} • ${_formatAyahCountAr(chunk.length)}';
      final labelAr =
          '$ordinalLabel (${first.surahNameAr} ${first.ayah} – ${last.surahNameAr} ${last.ayah})';

      seeds.add(
        GeneratedCardSeed(
          partitionIndex: seeds.length,
          ordinalLabel: ordinalLabel,
          contentRef: QuranRangeRef(
            scheme: scheme,
            start: PartitionBoundaryPoint(
              surah: first.surah,
              ayah: first.ayah,
              anchor: 'start_of_ayah',
            ),
            end: PartitionBoundaryPoint(
              surah: last.surah,
              ayah: last.ayah,
              anchor: 'end_of_ayah',
            ),
            ayahItems: chunk
                .map((r) => QuranRangeAyahItem(surah: r.surah, ayah: r.ayah))
                .toList(),
            meta: QuranRangeMeta(
              ayahCount: chunk.length,
              divisionType: 'ayah_count',
              surahNameAr: first.surahNameAr,
              openingSnippetAr:
                  await _resolveOpeningSnippet(firstKufi.surah, firstKufi.ayah),
              labelAr: labelAr,
            ),
          ),
        ),
      );
    }
    return seeds;
  }

  Future<List<GeneratedCardSeed>> _generateByPages(
    AyahNumberingScheme scheme,
    PartitionConfig config,
    String? mushafSlug,
    int? mushafPageCount,
  ) async {
    if (mushafSlug == null || mushafPageCount == null) {
      throw const ValidationError('MISSING_MUSHAF_CONTEXT',
          'تعذّر قراءة صفحات المصحف المحدد للتقسيم بالصفحات.');
    }

    final fromPage = config.fromPage ?? 1;
    final toPage = config.toPage ?? mushafPageCount;
    final step = config.pagesPerCard ?? 1;
    final catalog = _refService.getSurahCatalog(scheme);
    final seeds = <GeneratedCardSeed>[];

    for (int pStart = fromPage; pStart <= toPage; pStart += step) {
      final pEnd = math.min(toPage, pStart + step - 1);
      final ayahItems = <QuranRangeAyahItem>[];
      final seenKeys = <String>{};

      for (int p = pStart; p <= pEnd; p++) {
        final mask = await _packageStore.getMask(mushafSlug, p);
        for (final a in mask.ayahs) {
          final key = '${a.surahNumber}:${a.ayahNumber}';
          if (seenKeys.add(key)) {
            ayahItems.add(QuranRangeAyahItem(
              surah: a.surahNumber,
              ayah: a.ayahNumber,
            ));
          }
        }
      }

      if (ayahItems.isEmpty) continue;
      final first = ayahItems.first;
      final last = ayahItems.last;
      final firstSurahName = catalog[first.surah - 1].nameAr;
      final lastSurahName = catalog[last.surah - 1].nameAr;
      final firstKufi = _refService
          .mapAyahBetweenSchemes(
            QualifiedAyahRef(
                scheme: scheme, surah: first.surah, ayah: first.ayah),
            AyahNumberingScheme.kufi,
          )
          .first;

      final ordinalLabel =
          pStart == pEnd ? 'صفحة $pStart' : 'الصفحات $pStart – $pEnd';
      final labelAr =
          '$ordinalLabel ($firstSurahName ${first.ayah} – $lastSurahName ${last.ayah})';

      seeds.add(
        GeneratedCardSeed(
          partitionIndex: seeds.length,
          ordinalLabel: ordinalLabel,
          contentRef: QuranRangeRef(
            scheme: scheme,
            start: PartitionBoundaryPoint(
              surah: first.surah,
              ayah: first.ayah,
              anchor: 'start_of_ayah',
            ),
            end: PartitionBoundaryPoint(
              surah: last.surah,
              ayah: last.ayah,
              anchor: 'end_of_ayah',
            ),
            ayahItems: ayahItems,
            meta: QuranRangeMeta(
              startPage: pStart,
              endPage: pEnd,
              ayahCount: ayahItems.length,
              divisionType: 'page',
              surahNameAr: firstSurahName,
              openingSnippetAr:
                  await _resolveOpeningSnippet(firstKufi.surah, firstKufi.ayah),
              labelAr: labelAr,
            ),
          ),
        ),
      );
    }

    return seeds;
  }
}
