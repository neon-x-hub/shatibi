enum QiraahRiwayah {
  warshAzraq('warsh_azraq', 'ورش عن نافع (من طريق الأزرق)'),
  warshAsbahani('warsh_asbahani', 'ورش عن نافع (من طريق الأصبهاني)'),
  qalunNafi('qalun_nafi', 'قالون عن نافع'),
  hafsAsim('hafs_asim', 'حفص عن عاصم'),
  shubahAsim('shubah_asim', 'شعبة عن عاصم'),
  duriAbiAmr('duri_abi_amr', 'الدوري عن أبي عمرو'),
  susiAbiAmr('susi_abi_amr', 'السوسي عن أبي عمرو'),
  other('other', 'رواية أخرى');

  final String wire;
  final String labelAr;
  const QiraahRiwayah(this.wire, this.labelAr);

  static QiraahRiwayah fromWire(String? value) {
    return QiraahRiwayah.values.firstWhere(
      (e) => e.wire == value,
      orElse: () => QiraahRiwayah.other,
    );
  }
}

enum AyahNumberingScheme {
  kufi('kufi', 'kufi', 'العدّ الكوفي (٦٢٣٦ آية)'),
  madaniAkhir('madani_akhir', 'madani-last', 'العدّ المدني الأخير (٦٢١٤ آية)'),
  madaniAwwal('madani_awwal', 'madani-first', 'العدّ المدني الأول (٦٢١٧ آية)'),
  makki('makki', 'makki', 'العدّ المكي (٦٢١٠ آية)'),
  basri('basri', 'basri', 'العدّ البصري (٦٢٠٤ آية)'),
  shami('shami', 'dimashqi', 'العدّ الشامي (٦٢٢٦ آية)');

  final String wire;
  final String quranWsName;
  final String labelAr;
  const AyahNumberingScheme(this.wire, this.quranWsName, this.labelAr);

  static AyahNumberingScheme fromWire(String? value) {
    return AyahNumberingScheme.values.firstWhere(
      (e) => e.wire == value,
      orElse: () => AyahNumberingScheme.kufi,
    );
  }
}

enum AyahPortion {
  full('full'),
  firstPart('first_part'),
  secondPart('second_part');

  final String wire;
  const AyahPortion(this.wire);

  static AyahPortion fromWire(String? value) {
    return AyahPortion.values.firstWhere(
      (e) => e.wire == value,
      orElse: () => AyahPortion.full,
    );
  }
}

class QualifiedAyahRef {
  final AyahNumberingScheme scheme;
  final int surah;
  final int ayah;

  const QualifiedAyahRef({
    required this.scheme,
    required this.surah,
    required this.ayah,
  });

  String get key => '$surah:$ayah';

  Map<String, dynamic> toJson() => {
        'scheme': scheme.wire,
        'surah': surah,
        'ayah': ayah,
      };

  factory QualifiedAyahRef.fromJson(Map<String, dynamic> json) =>
      QualifiedAyahRef(
        scheme: AyahNumberingScheme.fromWire(json['scheme'] as String?),
        surah: (json['surah'] as num).toInt(),
        ayah: (json['ayah'] as num).toInt(),
      );
}

class PartitionBoundaryPoint {
  final int surah;
  final int ayah;
  final String?
      anchor; // start_of_ayah | from_thumun_marker | end_of_ayah | until_thumun_marker
  final String? snippetAr;

  const PartitionBoundaryPoint({
    required this.surah,
    required this.ayah,
    this.anchor,
    this.snippetAr,
  });

  Map<String, dynamic> toJson() => {
        'surah': surah,
        'ayah': ayah,
        if (anchor != null) 'anchor': anchor,
        if (snippetAr != null) 'snippetAr': snippetAr,
      };

  factory PartitionBoundaryPoint.fromJson(Map<String, dynamic> json) =>
      PartitionBoundaryPoint(
        surah: (json['surah'] as num).toInt(),
        ayah: (json['ayah'] as num).toInt(),
        anchor: json['anchor'] as String?,
        snippetAr: json['snippetAr'] as String?,
      );
}

class QuranRangeAyahItem {
  final int surah;
  final int ayah;
  final AyahPortion portion;

  const QuranRangeAyahItem({
    required this.surah,
    required this.ayah,
    this.portion = AyahPortion.full,
  });

  String get key => '$surah:$ayah';

  Map<String, dynamic> toJson() => {
        'surah': surah,
        'ayah': ayah,
        'portion': portion.wire,
      };

  factory QuranRangeAyahItem.fromJson(Map<String, dynamic> json) =>
      QuranRangeAyahItem(
        surah: (json['surah'] as num).toInt(),
        ayah: (json['ayah'] as num).toInt(),
        portion: AyahPortion.fromWire(json['portion'] as String?),
      );
}

class QuranRangeMeta {
  final int? juz;
  final int? hizb;
  final int? thumunInHizb;
  final int? globalThumun;
  final int? quarterInHizb;
  final int? globalQuarter;
  final int? startPage;
  final int? endPage;
  final int? ayahCount;
  final String? divisionType;
  final String? surahNameAr;
  final String? openingSnippetAr;
  final String? labelAr;

  const QuranRangeMeta({
    this.juz,
    this.hizb,
    this.thumunInHizb,
    this.globalThumun,
    this.quarterInHizb,
    this.globalQuarter,
    this.startPage,
    this.endPage,
    this.ayahCount,
    this.divisionType,
    this.surahNameAr,
    this.openingSnippetAr,
    this.labelAr,
  });

  Map<String, dynamic> toJson() => {
        if (juz != null) 'juz': juz,
        if (hizb != null) 'hizb': hizb,
        if (thumunInHizb != null) 'thumunInHizb': thumunInHizb,
        if (globalThumun != null) 'globalThumun': globalThumun,
        if (quarterInHizb != null) 'quarterInHizb': quarterInHizb,
        if (globalQuarter != null) 'globalQuarter': globalQuarter,
        if (startPage != null) 'startPage': startPage,
        if (endPage != null) 'endPage': endPage,
        if (ayahCount != null) 'ayahCount': ayahCount,
        if (divisionType != null) 'divisionType': divisionType,
        if (surahNameAr != null) 'surahNameAr': surahNameAr,
        if (openingSnippetAr != null) 'openingSnippetAr': openingSnippetAr,
        if (labelAr != null) 'labelAr': labelAr,
      };

  factory QuranRangeMeta.fromJson(Map<String, dynamic> json) => QuranRangeMeta(
        juz: (json['juz'] as num?)?.toInt(),
        hizb: (json['hizb'] as num?)?.toInt(),
        thumunInHizb: (json['thumunInHizb'] as num?)?.toInt(),
        globalThumun: (json['globalThumun'] as num?)?.toInt(),
        quarterInHizb: (json['quarterInHizb'] as num?)?.toInt(),
        globalQuarter: (json['globalQuarter'] as num?)?.toInt(),
        startPage: (json['startPage'] as num?)?.toInt(),
        endPage: (json['endPage'] as num?)?.toInt(),
        ayahCount: (json['ayahCount'] as num?)?.toInt(),
        divisionType: json['divisionType'] as String?,
        surahNameAr: json['surahNameAr'] as String?,
        openingSnippetAr: json['openingSnippetAr'] as String?,
        labelAr: json['labelAr'] as String?,
      );
}

class QuranRangeRef {
  final String kind;
  final AyahNumberingScheme scheme;
  final PartitionBoundaryPoint start;
  final PartitionBoundaryPoint end;
  final List<QuranRangeAyahItem>? ayahItems;
  final QuranRangeMeta? meta;

  const QuranRangeRef({
    this.kind = 'quran_range',
    required this.scheme,
    required this.start,
    required this.end,
    this.ayahItems,
    this.meta,
  });

  Map<String, dynamic> toJson() => {
        'kind': kind,
        'scheme': scheme.wire,
        'start': start.toJson(),
        'end': end.toJson(),
        if (ayahItems != null)
          'ayahItems': ayahItems!.map((e) => e.toJson()).toList(),
        if (meta != null) 'meta': meta!.toJson(),
      };

  factory QuranRangeRef.fromJson(Map<String, dynamic> json) => QuranRangeRef(
        kind: (json['kind'] as String?) ?? 'quran_range',
        scheme: AyahNumberingScheme.fromWire(json['scheme'] as String?),
        start: PartitionBoundaryPoint.fromJson(
            Map<String, dynamic>.from(json['start'] as Map)),
        end: PartitionBoundaryPoint.fromJson(
            Map<String, dynamic>.from(json['end'] as Map)),
        ayahItems: (json['ayahItems'] as List?)
            ?.map((e) => QuranRangeAyahItem.fromJson(
                Map<String, dynamic>.from(e as Map)))
            .toList(),
        meta: json['meta'] != null
            ? QuranRangeMeta.fromJson(
                Map<String, dynamic>.from(json['meta'] as Map))
            : null,
      );
}

class MushafAyahSlice {
  final int canonicalPage;
  final int ayahIndexOnPage;
  final double lineLengthUnits;
  final bool hasThumunMarker;

  const MushafAyahSlice({
    required this.canonicalPage,
    required this.ayahIndexOnPage,
    required this.lineLengthUnits,
    required this.hasThumunMarker,
  });

  Map<String, dynamic> toJson() => {
        'canonicalPage': canonicalPage,
        'ayahIndexOnPage': ayahIndexOnPage,
        'lineLengthUnits': lineLengthUnits,
        'hasThumunMarker': hasThumunMarker,
      };

  factory MushafAyahSlice.fromJson(Map<String, dynamic> json) =>
      MushafAyahSlice(
        canonicalPage: (json['canonicalPage'] as num).toInt(),
        ayahIndexOnPage: (json['ayahIndexOnPage'] as num).toInt(),
        lineLengthUnits: (json['lineLengthUnits'] as num).toDouble(),
        hasThumunMarker: json['hasThumunMarker'] == true,
      );
}

class MushafAyahLocation {
  final String mushafId;
  final int surah;
  final int ayah;
  final List<MushafAyahSlice> slices;

  const MushafAyahLocation({
    required this.mushafId,
    required this.surah,
    required this.ayah,
    required this.slices,
  });
}

class SurahMetadata {
  final int number;
  final String nameAr;
  final String nameEn;
  final int ayahCount;
  final bool hasBasmalaHeader;

  const SurahMetadata({
    required this.number,
    required this.nameAr,
    required this.nameEn,
    required this.ayahCount,
    required this.hasBasmalaHeader,
  });
}
