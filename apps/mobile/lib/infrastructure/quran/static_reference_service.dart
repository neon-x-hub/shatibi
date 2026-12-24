import 'dart:convert';
import 'package:flutter/services.dart';
import '../../domain/quran/types.dart';
import '../../domain/storage/provider.dart';

class StaticQuranReferenceService {
  final MushafRepository _mushafRepo;
  final MushafPackageStore _packageStore;
  final AssetBundle _bundle;

  final Map<AyahNumberingScheme, Map<String, int>> _surahCounts = {};
  final Map<AyahNumberingScheme, Map<String, dynamic>> _toKufi = {};
  final Map<AyahNumberingScheme, Map<String, dynamic>> _fromKufi = {};
  List<Map<String, dynamic>>? _kufiSurahs;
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
}
