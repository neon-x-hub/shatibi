import 'dart:convert';
import 'package:flutter/services.dart';
import '../../domain/quran/types.dart';
import '../../domain/storage/provider.dart';

class MushafSearchResult {
  final String matchType; // 'page' | 'reference' | 'surah' | 'ayah'
  final int surah;
  final int ayah;
  final String surahNameAr;
  final int canonicalPage;
  final String textAr;

  const MushafSearchResult({
    required this.matchType,
    required this.surah,
    required this.ayah,
    required this.surahNameAr,
    required this.canonicalPage,
    required this.textAr,
  });
}

final _arabicDiacriticsRe =
    RegExp(r'[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]');

String normalizeArabicForSearch(String input) {
  return input
      .replaceAll(_arabicDiacriticsRe, '')
      .replaceAll(RegExp(r'[أإآٱ]'), 'ا')
      .replaceAll('ى', 'ي')
      .replaceAll('ة', 'ه')
      .replaceAll('ؤ', 'و')
      .replaceAll('ئ', 'ي')
      .replaceAll(RegExp(r'[^\u0621-\u064A0-9\s:]'), ' ')
      .replaceAll(RegExp(r'\s+'), ' ')
      .trim();
}

class _SearchIndexEntry {
  final int kufiSurah;
  final int kufiAyah;
  final String surahNameAr;
  final String surahNameNorm;
  final String textAr;
  final String textNorm;

  const _SearchIndexEntry({
    required this.kufiSurah,
    required this.kufiAyah,
    required this.surahNameAr,
    required this.surahNameNorm,
    required this.textAr,
    required this.textNorm,
  });
}

class StaticQuranReferenceService {
  final MushafRepository _mushafRepo;
  final MushafPackageStore _packageStore;
  final AssetBundle _bundle;

  final Map<AyahNumberingScheme, Map<String, int>> _surahCounts = {};
  final Map<AyahNumberingScheme, Map<String, dynamic>> _toKufi = {};
  final Map<AyahNumberingScheme, Map<String, dynamic>> _fromKufi = {};
  List<Map<String, dynamic>>? _kufiSurahs;
  List<_SearchIndexEntry>? _searchIndex;
  final Map<String, Map<String, List<MushafAyahSlice>>> _mushafMapCache = {};
  bool _initialized = false;

  StaticQuranReferenceService({
    required MushafRepository mushafRepo,
    required MushafPackageStore packageStore,
    AssetBundle? bundle,
  })  : _mushafRepo = mushafRepo,
        _packageStore = packageStore,
        _bundle = bundle ?? rootBundle;

  Future<void> ensureInitialized() async {
    if (_initialized) return;

    for (final scheme in AyahNumberingScheme.values) {
      final wsName = scheme.quranWsName;
      final countRaw = await _bundle
          .loadString('assets/data/qiraat-map/surah-counts/$wsName.json');
      final countJson = jsonDecode(countRaw) as Map<String, dynamic>;
      final rawSurahs = Map<String, dynamic>.from(countJson['surahs'] as Map);
      _surahCounts[scheme] =
          rawSurahs.map((k, v) => MapEntry(k, (v as num).toInt()));

      if (scheme != AyahNumberingScheme.kufi) {
        final revRaw = await _bundle.loadString(
          'assets/data/qiraat-map/mappings/by-counting-system/$wsName-to-kufi.json',
        );
        final fwdRaw = await _bundle.loadString(
          'assets/data/qiraat-map/mappings/by-counting-system/kufi-to-$wsName.json',
        );
        _toKufi[scheme] = jsonDecode(revRaw) as Map<String, dynamic>;
        _fromKufi[scheme] = jsonDecode(fwdRaw) as Map<String, dynamic>;
      }
    }

    final kufiTextRaw =
        await _bundle.loadString('assets/data/quran-catalog/quran_kufi.json');
    _kufiSurahs = (jsonDecode(kufiTextRaw) as List)
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    _initialized = true;
  }

  List<SurahMetadata> getSurahCatalog(AyahNumberingScheme scheme) {
    final counts = _surahCounts[scheme];
    final kufi = _kufiSurahs;
    if (counts == null || kufi == null) {
      throw StateError('StaticQuranReferenceService not initialized.');
    }

    return kufi.map((s) {
      final id = (s['id'] as num).toInt();
      return SurahMetadata(
        number: id,
        nameAr: s['name'] as String,
        nameEn: (s['transliteration'] as String?) ?? '',
        ayahCount: counts['$id'] ?? (s['total_verses'] as num).toInt(),
        hasBasmalaHeader:
            id != 9 && !(scheme == AyahNumberingScheme.kufi && id == 1),
      );
    }).toList();
  }

  int getTotalAyahCount(AyahNumberingScheme scheme) {
    return getSurahCatalog(scheme).fold(0, (acc, s) => acc + s.ayahCount);
  }

  Future<String?> getAyahTextKufi(int surah, int ayah) async {
    await ensureInitialized();
    final surahs = _kufiSurahs;
    if (surahs == null || surah < 1 || surah > surahs.length) return null;
    final verses = surahs[surah - 1]['verses'] as List;
    if (ayah < 1 || ayah > verses.length) return null;
    return (verses[ayah - 1] as Map)['text'] as String?;
  }

  List<QualifiedAyahRef> mapAyahBetweenSchemes(
    QualifiedAyahRef source,
    AyahNumberingScheme targetScheme,
  ) {
    if (source.scheme == targetScheme) {
      return [source];
    }

    List<int> kufiAyahs = [source.ayah];
    if (source.scheme != AyahNumberingScheme.kufi) {
      final rev = _toKufi[source.scheme];
      final surahsMap = rev?['surahs'] as Map?;
      final sEntry = surahsMap?['${source.surah}'] as Map?;
      final ayahsMap = sEntry?['ayahs'] as Map?;
      final entry = ayahsMap?['${source.ayah}'] as Map?;
      if (entry != null) {
        final list = entry['hafs_ayahs'] as List?;
        if (list != null && list.isNotEmpty) {
          kufiAyahs = list.map((e) => (e as num).toInt()).toList();
        } else if (entry['hafs_ayah'] != null) {
          kufiAyahs = [(entry['hafs_ayah'] as num).toInt()];
        }
      }
    }

    if (targetScheme == AyahNumberingScheme.kufi) {
      final dedup = kufiAyahs.toSet().toList()..sort();
      return dedup
          .map((a) => QualifiedAyahRef(
              scheme: AyahNumberingScheme.kufi, surah: source.surah, ayah: a))
          .toList();
    }

    final fwd = _fromKufi[targetScheme];
    final surahsMap = fwd?['surahs'] as Map?;
    final sEntry = surahsMap?['${source.surah}'] as Map?;
    final ayahsMap = sEntry?['ayahs'] as Map?;

    final targetSet = <int>{};
    for (final kAyah in kufiAyahs) {
      final entry = ayahsMap?['$kAyah'] as Map?;
      if (entry != null) {
        final splits = entry['splits_into'] as List?;
        if (splits != null && splits.isNotEmpty) {
          for (final t in splits) {
            targetSet.add((t as num).toInt());
          }
        } else if (entry['target_ayah'] != null) {
          targetSet.add((entry['target_ayah'] as num).toInt());
        } else {
          targetSet.add(kAyah);
        }
      } else {
        targetSet.add(kAyah);
      }
    }

    final sorted = targetSet.toList()..sort();
    return sorted
        .map((a) => QualifiedAyahRef(
            scheme: targetScheme, surah: source.surah, ayah: a))
        .toList();
  }

  List<QualifiedAyahRef> expandRange(QuranRangeRef range) {
    final items = range.ayahItems;
    if (items != null && items.isNotEmpty) {
      return items
          .map((item) => QualifiedAyahRef(
                scheme: range.scheme,
                surah: item.surah,
                ayah: item.ayah,
              ))
          .toList();
    }

    final catalog = getSurahCatalog(range.scheme);
    final results = <QualifiedAyahRef>[];
    for (int s = range.start.surah; s <= range.end.surah; s++) {
      if (s < 1 || s > catalog.length) continue;
      final meta = catalog[s - 1];
      final minA = s == range.start.surah ? range.start.ayah : 1;
      final maxA = s == range.end.surah ? range.end.ayah : meta.ayahCount;
      for (int a = minA; a <= maxA; a++) {
        results.add(QualifiedAyahRef(scheme: range.scheme, surah: s, ayah: a));
      }
    }
    return results;
  }

  Future<MushafAyahLocation?> resolveAyahInMushaf(
    String mushafId,
    QualifiedAyahRef ref,
  ) async {
    await ensureInitialized();
    final record = await _mushafRepo.findById(mushafId);
    if (record == null) return null;

    var map = _mushafMapCache[record.slug];
    if (map == null) {
      map = await _packageStore.getSurahAyahMap(record.slug);
      _mushafMapCache[record.slug] = map;
    }

    final mapped = mapAyahBetweenSchemes(ref, record.numberingScheme);
    final target = mapped.isNotEmpty ? mapped.first : ref;
    final slices = map['${target.surah}:${target.ayah}'];
    if (slices == null || slices.isEmpty) return null;

    return MushafAyahLocation(
      mushafId: mushafId,
      surah: target.surah,
      ayah: target.ayah,
      slices: slices,
    );
  }

  Future<List<_SearchIndexEntry>> _ensureSearchIndex() async {
    await ensureInitialized();
    final existing = _searchIndex;
    if (existing != null) return existing;

    final entries = <_SearchIndexEntry>[];
    for (final surah in _kufiSurahs ?? const <Map<String, dynamic>>[]) {
      final sId = (surah['id'] as num).toInt();
      final sName = (surah['name'] as String?) ?? '';
      final sNameNorm = normalizeArabicForSearch(sName);
      final verses = (surah['verses'] as List?) ?? const [];
      for (final v in verses) {
        final vm = v as Map;
        final aId = (vm['id'] as num).toInt();
        final text = (vm['text'] as String?) ?? '';
        entries.add(_SearchIndexEntry(
          kufiSurah: sId,
          kufiAyah: aId,
          surahNameAr: sName,
          surahNameNorm: sNameNorm,
          textAr: text,
          textNorm: normalizeArabicForSearch(text),
        ));
      }
    }
    _searchIndex = entries;
    return entries;
  }

  Future<({List<MushafSearchResult> results, int totalMatches})> searchInMushaf(
    String mushafId,
    String rawQuery, {
    int limit = 30,
  }) async {
    final trimmed = rawQuery.trim();
    if (trimmed.isEmpty) {
      return (results: const <MushafSearchResult>[], totalMatches: 0);
    }

    final mushaf = await _mushafRepo.findById(mushafId);
    if (mushaf == null) {
      return (results: const <MushafSearchResult>[], totalMatches: 0);
    }

    final index = await _ensureSearchIndex();
    final results = <MushafSearchResult>[];
    final seen = <String>{};
    final maxResults = limit.clamp(1, 50);

    Future<void> pushResolved(
      String matchType,
      int kufiSurah,
      int kufiAyah,
      String surahNameAr,
      String textAr,
    ) async {
      final loc = await resolveAyahInMushaf(
        mushafId,
        QualifiedAyahRef(
          scheme: AyahNumberingScheme.kufi,
          surah: kufiSurah,
          ayah: kufiAyah,
        ),
      );
      if (loc == null || loc.slices.isEmpty) return;
      final page = loc.slices.first.canonicalPage;
      final dedup = '$matchType:${loc.surah}:${loc.ayah}:$page';
      if (!seen.add(dedup)) return;
      results.add(MushafSearchResult(
        matchType: matchType,
        surah: loc.surah,
        ayah: loc.ayah,
        surahNameAr: surahNameAr,
        canonicalPage: page,
        textAr: textAr,
      ));
    }

    // 1. Page number query
    final pageMatch = RegExp(r'^(?:ص|صفحة)?\s*(\d{1,3})$').firstMatch(trimmed);
    if (pageMatch != null) {
      final pageNum = int.tryParse(pageMatch.group(1)!);
      if (pageNum != null && pageNum >= 1 && pageNum <= mushaf.pageCount) {
        results.add(MushafSearchResult(
          matchType: 'page',
          surah: 0,
          ayah: 0,
          surahNameAr: 'صفحة $pageNum',
          canonicalPage: pageNum,
          textAr: 'الانتقال مباشرةً إلى الصفحة $pageNum من ${mushaf.pageCount}',
        ));
      }
    }

    // 2. Direct reference "2:255"
    final refMatch =
        RegExp(r'^(\d{1,3})\s*[:：]\s*(\d{1,3})$').firstMatch(trimmed);
    if (refMatch != null) {
      final sNum = int.parse(refMatch.group(1)!);
      final aNum = int.parse(refMatch.group(2)!);
      if (sNum >= 1 && sNum <= (_kufiSurahs?.length ?? 0)) {
        final sData = _kufiSurahs![sNum - 1];
        final verses = sData['verses'] as List;
        if (aNum >= 1 && aNum <= verses.length) {
          final text = (verses[aNum - 1] as Map)['text'] as String? ?? '';
          await pushResolved(
            'reference',
            sNum,
            aNum,
            sData['name'] as String? ?? '',
            text,
          );
        }
      }
    }

    final normQuery = normalizeArabicForSearch(trimmed);
    if (normQuery.isEmpty) {
      final capped = results.take(maxResults).toList();
      return (results: capped, totalMatches: results.length);
    }

    // 3. "<SurahName> <AyahNum>"
    final surahAyahMatch = RegExp(r'^(.+?)\s+(\d{1,3})$').firstMatch(normQuery);
    if (surahAyahMatch != null) {
      final sQuery =
          surahAyahMatch.group(1)!.replaceFirst(RegExp(r'^سوره\s+'), '').trim();
      final aNum = int.parse(surahAyahMatch.group(2)!);
      if (sQuery.length >= 2) {
        for (final s in _kufiSurahs ?? const <Map<String, dynamic>>[]) {
          final sName = s['name'] as String? ?? '';
          final sNorm = normalizeArabicForSearch(sName);
          if (sNorm == sQuery || sNorm.contains(sQuery)) {
            final verses = s['verses'] as List;
            if (aNum >= 1 && aNum <= verses.length) {
              final text = (verses[aNum - 1] as Map)['text'] as String? ?? '';
              await pushResolved(
                'reference',
                (s['id'] as num).toInt(),
                aNum,
                sName,
                text,
              );
            }
          }
        }
      }
    }

    // 4. Surah name jump
    final cleanSurahQuery =
        normQuery.replaceFirst(RegExp(r'^سوره\s+'), '').trim();
    if (cleanSurahQuery.length >= 2) {
      for (final s in _kufiSurahs ?? const <Map<String, dynamic>>[]) {
        final sName = s['name'] as String? ?? '';
        final sNorm = normalizeArabicForSearch(sName);
        if (sNorm.contains(cleanSurahQuery)) {
          final verses = s['verses'] as List;
          final firstText = verses.isNotEmpty
              ? (verses.first as Map)['text'] as String? ?? ''
              : '';
          await pushResolved(
            'surah',
            (s['id'] as num).toInt(),
            1,
            sName,
            firstText,
          );
          if (results.length >= maxResults) break;
        }
      }
    }

    // 5. Ayah text search
    final tokens = normQuery.split(' ').where((t) => t.isNotEmpty).toList();
    if (tokens.isNotEmpty && normQuery.length >= 2) {
      final scored = <({int score, _SearchIndexEntry entry})>[];
      for (final entry in index) {
        if (entry.textNorm.contains(normQuery)) {
          scored.add((score: 2, entry: entry));
        } else if (tokens.length > 1 &&
            tokens.every((tok) => entry.textNorm.includesOrContains(tok))) {
          scored.add((score: 1, entry: entry));
        }
      }
      scored.sort((a, b) {
        final cmpScore = b.score.compareTo(a.score);
        if (cmpScore != 0) return cmpScore;
        final cmpSurah = a.entry.kufiSurah.compareTo(b.entry.kufiSurah);
        if (cmpSurah != 0) return cmpSurah;
        return a.entry.kufiAyah.compareTo(b.entry.kufiAyah);
      });

      final totalMatches = results.length + scored.length;
      for (final item in scored) {
        if (results.length >= maxResults) break;
        await pushResolved(
          'ayah',
          item.entry.kufiSurah,
          item.entry.kufiAyah,
          item.entry.surahNameAr,
          item.entry.textAr,
        );
      }
      return (
        results: results.take(maxResults).toList(),
        totalMatches: totalMatches
      );
    }

    return (
      results: results.take(maxResults).toList(),
      totalMatches: results.length
    );
  }
}

extension _StringSearchExt on String {
  bool includesOrContains(String token) => contains(token);
}
