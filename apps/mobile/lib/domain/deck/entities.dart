import '../quran/mask_schema.dart';
import '../quran/types.dart';

enum PartitionStrategyId {
  thumun('thumun'),
  hafsRub('hafs_rub'),
  hafsRubWarshThumun('hafs_rub_warsh_thumun'),
  ayahCount('ayah_count'),
  page('page');

  final String wire;
  const PartitionStrategyId(this.wire);

  static PartitionStrategyId fromWire(String? value) {
    return PartitionStrategyId.values.firstWhere(
      (e) => e.wire == value,
      orElse: () => PartitionStrategyId.thumun,
    );
  }
}

enum DivisionUnit {
  thumun('thumun'),
  rub('rub'),
  hizb('hizb'),
  juz('juz');

  final String wire;
  const DivisionUnit(this.wire);

  static DivisionUnit fromWire(String? value) {
    return DivisionUnit.values.firstWhere(
      (e) => e.wire == value,
      orElse: () => DivisionUnit.thumun,
    );
  }
}

class PartitionConfig {
  final PartitionStrategyId strategy;
  final DivisionUnit? unit;
  final int? fromGlobalThumun;
  final int? toGlobalThumun;
  final int? fromHizb;
  final int? toHizb;
  final int? ayahsPerCard;
  final String? rangeMode; // full | surah_range | hizb_range
  final int? fromSurah;
  final int? toSurah;
  final int? pagesPerCard;
  final int? fromPage;
  final int? toPage;

  const PartitionConfig({
    required this.strategy,
    this.unit,
    this.fromGlobalThumun,
    this.toGlobalThumun,
    this.fromHizb,
    this.toHizb,
    this.ayahsPerCard,
    this.rangeMode,
    this.fromSurah,
    this.toSurah,
    this.pagesPerCard,
    this.fromPage,
    this.toPage,
  });

  Map<String, dynamic> toJson() => {
        'strategy': strategy.wire,
        if (unit != null) 'unit': unit!.wire,
        if (fromGlobalThumun != null) 'fromGlobalThumun': fromGlobalThumun,
        if (toGlobalThumun != null) 'toGlobalThumun': toGlobalThumun,
        if (fromHizb != null) 'fromHizb': fromHizb,
        if (toHizb != null) 'toHizb': toHizb,
        if (ayahsPerCard != null) 'ayahsPerCard': ayahsPerCard,
        if (rangeMode != null) 'rangeMode': rangeMode,
        if (fromSurah != null) 'fromSurah': fromSurah,
        if (toSurah != null) 'toSurah': toSurah,
        if (pagesPerCard != null) 'pagesPerCard': pagesPerCard,
        if (fromPage != null) 'fromPage': fromPage,
        if (toPage != null) 'toPage': toPage,
      };

  factory PartitionConfig.fromJson(Map<String, dynamic> json) =>
      PartitionConfig(
        strategy: PartitionStrategyId.fromWire(json['strategy'] as String?),
        unit: json['unit'] != null
            ? DivisionUnit.fromWire(json['unit'] as String?)
            : null,
        fromGlobalThumun: (json['fromGlobalThumun'] as num?)?.toInt(),
        toGlobalThumun: (json['toGlobalThumun'] as num?)?.toInt(),
        fromHizb: (json['fromHizb'] as num?)?.toInt(),
        toHizb: (json['toHizb'] as num?)?.toInt(),
        ayahsPerCard: (json['ayahsPerCard'] as num?)?.toInt(),
        rangeMode: json['rangeMode'] as String?,
        fromSurah: (json['fromSurah'] as num?)?.toInt(),
        toSurah: (json['toSurah'] as num?)?.toInt(),
        pagesPerCard: (json['pagesPerCard'] as num?)?.toInt(),
        fromPage: (json['fromPage'] as num?)?.toInt(),
        toPage: (json['toPage'] as num?)?.toInt(),
      );
}

class GeneratedCardSeed {
  final int partitionIndex;
  final String ordinalLabel;
  final QuranRangeRef contentRef;

  const GeneratedCardSeed({
    required this.partitionIndex,
    required this.ordinalLabel,
    required this.contentRef,
  });
}

class DeckUnitLabels {
  final String singular;
  final String plural;
  final String definitePlural;

  const DeckUnitLabels({
    required this.singular,
    required this.plural,
    required this.definitePlural,
  });
}

DeckUnitLabels getDeckUnitLabels(PartitionConfig? config) {
  if (config == null) {
    return const DeckUnitLabels(
        singular: 'ثُمُن', plural: 'أثمان', definitePlural: 'الأثمان');
  }
  if (config.strategy == PartitionStrategyId.ayahCount) {
    return const DeckUnitLabels(
        singular: 'مقطع', plural: 'مقاطع', definitePlural: 'المقاطع');
  }
  if (config.strategy == PartitionStrategyId.page) {
    return (config.pagesPerCard ?? 1) == 1
        ? const DeckUnitLabels(
            singular: 'صفحة', plural: 'صفحات', definitePlural: 'الصفحات')
        : const DeckUnitLabels(
            singular: 'بطاقة', plural: 'بطاقات', definitePlural: 'البطاقات');
  }
  final unit = config.unit ??
      (config.strategy == PartitionStrategyId.hafsRub
          ? DivisionUnit.rub
          : DivisionUnit.thumun);
  switch (unit) {
    case DivisionUnit.rub:
      return const DeckUnitLabels(
          singular: 'رُبع', plural: 'أرباع', definitePlural: 'الأرباع');
    case DivisionUnit.hizb:
      return const DeckUnitLabels(
          singular: 'حزب', plural: 'أحزاب', definitePlural: 'الأحزاب');
    case DivisionUnit.juz:
      return const DeckUnitLabels(
          singular: 'جزء', plural: 'أجزاء', definitePlural: 'الأجزاء');
    case DivisionUnit.thumun:
      return const DeckUnitLabels(
          singular: 'ثُمُن', plural: 'أثمان', definitePlural: 'الأثمان');
  }
}

class MushafRecord {
  final String id;
  final String slug;
  final String schemaVersion;
  final String title;
  final String? titleEn;
  final String? description;
  final Map<String, dynamic>? attribution;
  final QiraahRiwayah riwayah;
  final AyahNumberingScheme numberingScheme;
  final int pageCount;
  final int standardLinesPerPage;
  final PageDimensions defaultDimensions;
  final String pagesDelivery;
  final MushafReleaseInfo? release;
  final String localPagesStatus; // 'none' | 'downloading' | 'complete'
  final int localPagesCount;
  final int localPagesSizeBytes;
  final int? downloadedAt;
  final String spreadParity;
  final bool isPageAyahAligned;
  final bool hasCoverImage;
  final int createdAt;
  final int updatedAt;

  const MushafRecord({
    required this.id,
    required this.slug,
    this.schemaVersion = '1.0',
    required this.title,
    this.titleEn,
    this.description,
    this.attribution,
    required this.riwayah,
    required this.numberingScheme,
    required this.pageCount,
    required this.standardLinesPerPage,
    required this.defaultDimensions,
    required this.pagesDelivery,
    this.release,
    this.localPagesStatus = 'none',
    this.localPagesCount = 0,
    this.localPagesSizeBytes = 0,
    this.downloadedAt,
    required this.spreadParity,
    required this.isPageAyahAligned,
    required this.hasCoverImage,
    required this.createdAt,
    required this.updatedAt,
  });

  MushafRecord copyWith({
    String? schemaVersion,
    String? title,
    String? titleEn,
    String? description,
    Map<String, dynamic>? attribution,
    MushafReleaseInfo? release,
    bool clearRelease = false,
    String? localPagesStatus,
    int? localPagesCount,
    int? localPagesSizeBytes,
    int? downloadedAt,
    bool clearDownloadedAt = false,
    bool? hasCoverImage,
    int? updatedAt,
  }) {
    return MushafRecord(
      id: id,
      slug: slug,
      schemaVersion: schemaVersion ?? this.schemaVersion,
      title: title ?? this.title,
      titleEn: titleEn ?? this.titleEn,
      description: description ?? this.description,
      attribution: attribution ?? this.attribution,
      riwayah: riwayah,
      numberingScheme: numberingScheme,
      pageCount: pageCount,
      standardLinesPerPage: standardLinesPerPage,
      defaultDimensions: defaultDimensions,
      pagesDelivery: pagesDelivery,
      release: clearRelease ? null : (release ?? this.release),
      localPagesStatus: localPagesStatus ?? this.localPagesStatus,
      localPagesCount: localPagesCount ?? this.localPagesCount,
      localPagesSizeBytes: localPagesSizeBytes ?? this.localPagesSizeBytes,
      downloadedAt:
          clearDownloadedAt ? null : (downloadedAt ?? this.downloadedAt),
      spreadParity: spreadParity,
      isPageAyahAligned: isPageAyahAligned,
      hasCoverImage: hasCoverImage ?? this.hasCoverImage,
      createdAt: createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
    );
  }
}

class Deck {
  final String id;
  final String title;
  final String? description;
  final String category; // 'quran' | 'hadith' | 'mutoun' | 'other'
  final String mushafId;
  final PartitionStrategyId partitioningStrategy;
  final PartitionConfig partitioningConfig;
  final int dailyNewLimit;
  final List<String> tagIds;
  final int totalCards;
  final int createdAt;
  final int updatedAt;

  const Deck({
    required this.id,
    required this.title,
    this.description,
    required this.category,
    required this.mushafId,
    required this.partitioningStrategy,
    required this.partitioningConfig,
    required this.dailyNewLimit,
    required this.tagIds,
    required this.totalCards,
    required this.createdAt,
    required this.updatedAt,
  });
}

class CardRecord {
  final String id;
  final String deckId;
  final int partitionIndex;
  final String ordinalLabel;
  final QuranRangeRef contentRef;
  final String schedulingState; // new | learning | relearning | young | mature
  final int? dueAt;
  final int? lastReviewedAt;
  final int intervalDays;
  final int reviewCount;
  final int lapseCount;
  final Map<String, dynamic> algorithmState;
  final int? suspendedAt;
  final int? buriedUntil;
  final int createdAt;
  final int updatedAt;

  const CardRecord({
    required this.id,
    required this.deckId,
    required this.partitionIndex,
    required this.ordinalLabel,
    required this.contentRef,
    required this.schedulingState,
    this.dueAt,
    this.lastReviewedAt,
    required this.intervalDays,
    required this.reviewCount,
    required this.lapseCount,
    required this.algorithmState,
    this.suspendedAt,
    this.buriedUntil,
    required this.createdAt,
    required this.updatedAt,
  });

  CardRecord copyWith({
    String? schedulingState,
    int? dueAt,
    bool clearDueAt = false,
    int? lastReviewedAt,
    int? intervalDays,
    int? reviewCount,
    int? lapseCount,
    Map<String, dynamic>? algorithmState,
    int? suspendedAt,
    bool clearSuspendedAt = false,
    int? buriedUntil,
    bool clearBuriedUntil = false,
    int? updatedAt,
  }) {
    return CardRecord(
      id: id,
      deckId: deckId,
      partitionIndex: partitionIndex,
      ordinalLabel: ordinalLabel,
      contentRef: contentRef,
      schedulingState: schedulingState ?? this.schedulingState,
      dueAt: clearDueAt ? null : (dueAt ?? this.dueAt),
      lastReviewedAt: lastReviewedAt ?? this.lastReviewedAt,
      intervalDays: intervalDays ?? this.intervalDays,
      reviewCount: reviewCount ?? this.reviewCount,
      lapseCount: lapseCount ?? this.lapseCount,
      algorithmState: algorithmState ?? this.algorithmState,
      suspendedAt: clearSuspendedAt ? null : (suspendedAt ?? this.suspendedAt),
      buriedUntil: clearBuriedUntil ? null : (buriedUntil ?? this.buriedUntil),
      createdAt: createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
    );
  }
}

class TagRecord {
  final String id;
  final String name;
  final String color;
  final int createdAt;

  const TagRecord({
    required this.id,
    required this.name,
    required this.color,
    required this.createdAt,
  });
}

class MushafBookmark {
  final String id;
  final String mushafId;
  final String kind; // 'page' | 'ayah'
  final int canonicalPage;
  final int? surah;
  final int? ayah;
  final String? surahNameAr;
  final String? label;
  final int createdAt;

  const MushafBookmark({
    required this.id,
    required this.mushafId,
    required this.kind,
    required this.canonicalPage,
    this.surah,
    this.ayah,
    this.surahNameAr,
    this.label,
    required this.createdAt,
  });
}

class MushafDiskCacheSettings {
  final String mode; // 'disabled' | 'capped'
  final int maxSizeMb;

  const MushafDiskCacheSettings({
    this.mode = 'capped',
    this.maxSizeMb = 250,
  });

  Map<String, dynamic> toJson() => {'mode': mode, 'maxSizeMb': maxSizeMb};

  factory MushafDiskCacheSettings.fromJson(Map<String, dynamic> json) =>
      MushafDiskCacheSettings(
        mode: json['mode'] == 'disabled' ? 'disabled' : 'capped',
        maxSizeMb:
            ((json['maxSizeMb'] as num?)?.toInt() ?? 250).clamp(1, 10240),
      );
}

class RevealDefaults {
  final String mode; // 'manual' | 'auto'
  final int baseMs;
  final int perLineMs;
  final int minMs;
  final int maxMs;
  final double speedMultiplier;

  const RevealDefaults({
    this.mode = 'manual',
    this.baseMs = 800,
    this.perLineMs = 3200,
    this.minMs = 1200,
    this.maxMs = 25000,
    this.speedMultiplier = 1.0,
  });

  Map<String, dynamic> toJson() => {
        'mode': mode,
        'baseMs': baseMs,
        'perLineMs': perLineMs,
        'minMs': minMs,
        'maxMs': maxMs,
        'speedMultiplier': speedMultiplier,
      };

  factory RevealDefaults.fromJson(Map<String, dynamic> json) => RevealDefaults(
        mode: json['mode'] == 'auto' ? 'auto' : 'manual',
        baseMs: (json['baseMs'] as num?)?.toInt() ?? 800,
        perLineMs: (json['perLineMs'] as num?)?.toInt() ?? 3200,
        minMs: (json['minMs'] as num?)?.toInt() ?? 1200,
        maxMs: (json['maxMs'] as num?)?.toInt() ?? 25000,
        speedMultiplier: (json['speedMultiplier'] as num?)?.toDouble() ?? 1.0,
      );
}

class UserSettings {
  final String id;
  final String language;
  final String themeMode; // 'light' | 'dark' | 'system'
  final bool hasSeededBuiltInMushafs;
  final MushafDiskCacheSettings mushafCache;
  final String timezone;
  final int dayRolloverHour;
  final RevealDefaults revealDefaults;
  final String preferredTafseerId;
  final String preferredReciterId;
  final bool autoPlayRecitationAfterReveal;
  final double autoRecitationSpeed;
  final double autoRecitationVolume;
  final int autoRecitationRepeat;
  final String mushafFitMode; // fallback default: 'fill_screen' | 'floating'
  final Map<String, String> mushafFitModes; // per-mushaf fitMode persistence
  final Map<String, int> mushafLastPages; // per-mushaf last visited page
  final bool gooeyMasks;
  final bool experimentalVoiceReveal;
  final int updatedAt;

  const UserSettings({
    required this.id,
    this.language = 'ar',
    this.themeMode = 'light',
    this.hasSeededBuiltInMushafs = false,
    this.mushafCache = const MushafDiskCacheSettings(),
    this.timezone = 'Africa/Algiers',
    this.dayRolloverHour = 4,
    this.revealDefaults = const RevealDefaults(),
    this.preferredTafseerId = '38',
    this.preferredReciterId = 'yassin-al-jazaery-warsh',
    this.autoPlayRecitationAfterReveal = false,
    this.autoRecitationSpeed = 1.0,
    this.autoRecitationVolume = 1.0,
    this.autoRecitationRepeat = 1,
    this.mushafFitMode = 'fill_screen',
    this.mushafFitModes = const {},
    this.mushafLastPages = const {},
    this.gooeyMasks = true,
    this.experimentalVoiceReveal = false,
    required this.updatedAt,
  });

  String fitModeForMushaf(String mushafId) {
    final v = mushafFitModes[mushafId] ?? mushafFitMode;
    return v == 'floating' ? 'floating' : 'fill_screen';
  }

  UserSettings withMushafFitMode(String mushafId, String mode) {
    final normalized = mode == 'floating' ? 'floating' : 'fill_screen';
    final nextMap = Map<String, String>.from(mushafFitModes);
    nextMap[mushafId] = normalized;
    return copyWith(mushafFitModes: nextMap);
  }

  int lastPageForMushaf(String mushafId) => mushafLastPages[mushafId] ?? 1;

  UserSettings withMushafLastPage(String mushafId, int page) {
    final nextMap = Map<String, int>.from(mushafLastPages);
    nextMap[mushafId] = page < 1 ? 1 : page;
    return copyWith(mushafLastPages: nextMap);
  }

  UserSettings copyWith({
    String? id,
    String? language,
    String? themeMode,
    bool? hasSeededBuiltInMushafs,
    MushafDiskCacheSettings? mushafCache,
    String? timezone,
    int? dayRolloverHour,
    RevealDefaults? revealDefaults,
    String? preferredTafseerId,
    String? preferredReciterId,
    bool? autoPlayRecitationAfterReveal,
    double? autoRecitationSpeed,
    double? autoRecitationVolume,
    int? autoRecitationRepeat,
    String? mushafFitMode,
    Map<String, String>? mushafFitModes,
    Map<String, int>? mushafLastPages,
    bool? gooeyMasks,
    bool? experimentalVoiceReveal,
    int? updatedAt,
  }) {
    return UserSettings(
      id: id ?? this.id,
      language: language ?? this.language,
      themeMode: themeMode ?? this.themeMode,
      hasSeededBuiltInMushafs:
          hasSeededBuiltInMushafs ?? this.hasSeededBuiltInMushafs,
      mushafCache: mushafCache ?? this.mushafCache,
      timezone: timezone ?? this.timezone,
      dayRolloverHour: dayRolloverHour ?? this.dayRolloverHour,
      revealDefaults: revealDefaults ?? this.revealDefaults,
      preferredTafseerId: preferredTafseerId ?? this.preferredTafseerId,
      preferredReciterId: preferredReciterId ?? this.preferredReciterId,
      autoPlayRecitationAfterReveal:
          autoPlayRecitationAfterReveal ?? this.autoPlayRecitationAfterReveal,
      autoRecitationSpeed: autoRecitationSpeed ?? this.autoRecitationSpeed,
      autoRecitationVolume: autoRecitationVolume ?? this.autoRecitationVolume,
      autoRecitationRepeat: autoRecitationRepeat ?? this.autoRecitationRepeat,
      mushafFitMode: mushafFitMode ?? this.mushafFitMode,
      mushafFitModes: mushafFitModes ?? this.mushafFitModes,
      mushafLastPages: mushafLastPages ?? this.mushafLastPages,
      gooeyMasks: gooeyMasks ?? this.gooeyMasks,
      experimentalVoiceReveal:
          experimentalVoiceReveal ?? this.experimentalVoiceReveal,
      updatedAt: updatedAt ?? this.updatedAt,
    );
  }
}
