import '../domain/common/errors.dart';
import '../domain/deck/entities.dart';
import '../domain/quran/types.dart';
import '../domain/scheduling/types.dart';

class DeckExportBundle {
  final int exportedAt;
  final String title;
  final String? description;
  final String category;
  final PartitionStrategyId partitioningStrategy;
  final PartitionConfig partitioningConfig;
  final int dailyNewLimit;
  final ({
    String slug,
    String title,
    QiraahRiwayah riwayah,
    AyahNumberingScheme numberingScheme,
    int pageCount,
  })? mushafHint;
  final List<({String name, String color})> tags;
  final List<CardRecord> cards;
  final List<({int cardPartitionIndex, ReviewEvent event})> reviews;

  const DeckExportBundle({
    required this.exportedAt,
    required this.title,
    this.description,
    this.category = 'quran',
    required this.partitioningStrategy,
    required this.partitioningConfig,
    required this.dailyNewLimit,
    this.mushafHint,
    required this.tags,
    required this.cards,
    required this.reviews,
  });
}

const _stateToCode = {
  'new': 'n',
  'learning': 'l',
  'relearning': 'r',
  'young': 'y',
  'mature': 'm',
};
const _codeToState = {
  'n': 'new',
  'l': 'learning',
  'r': 'relearning',
  'y': 'young',
  'm': 'mature',
};

const _ratingToCode = {
  ReviewRating.again: 'a',
  ReviewRating.hard: 'h',
  ReviewRating.good: 'g',
  ReviewRating.easy: 'e',
};
const _codeToRating = {
  'a': ReviewRating.again,
  'h': ReviewRating.hard,
  'g': ReviewRating.good,
  'e': ReviewRating.easy,
};

const _anchorToCode = {
  'start_of_ayah': 's',
  'from_thumun_marker': 'f',
  'end_of_ayah': 'e',
  'until_thumun_marker': 'u',
};
const _codeToAnchor = {
  's': 'start_of_ayah',
  'f': 'from_thumun_marker',
  'e': 'end_of_ayah',
  'u': 'until_thumun_marker',
};

const _portionToCode = {
  AyahPortion.full: 'f',
  AyahPortion.firstPart: '1',
  AyahPortion.secondPart: '2',
};
const _codeToPortion = {
  'f': AyahPortion.full,
  '1': AyahPortion.firstPart,
  '2': AyahPortion.secondPart,
};

const _partitionConfigPairs = [
  ('strategy', 's'),
  ('unit', 'u'),
  ('fromGlobalThumun', 'a'),
  ('toGlobalThumun', 'b'),
  ('fromHizb', 'f'),
  ('toHizb', 't'),
  ('ayahsPerCard', 'n'),
  ('rangeMode', 'r'),
  ('fromSurah', 'x'),
  ('toSurah', 'y'),
  ('pagesPerCard', 'k'),
  ('fromPage', 'p'),
  ('toPage', 'q'),
];

const _metaPairs = [
  ('juz', 'j'),
  ('hizb', 'h'),
  ('thumunInHizb', 't'),
  ('globalThumun', 'g'),
  ('quarterInHizb', 'q'),
  ('globalQuarter', 'u'),
  ('startPage', 'p'),
  ('endPage', 'e'),
  ('ayahCount', 'a'),
  ('divisionType', 'd'),
  ('surahNameAr', 's'),
  ('openingSnippetAr', 'o'),
  ('labelAr', 'l'),
];

const _algoPairs = [
  ('engineId', 'e'),
  ('stability', 's'),
  ('difficulty', 'd'),
  ('stepIndex', 'i'),
  ('scheduledDays', 'c'),
  ('elapsedDays', 'l'),
];

Map<String, dynamic> _mapKeys(
  Map<String, dynamic> src,
  List<(String, String)> pairs,
  bool reverse, {
  Map<String, dynamic>? omitDefaults,
}) {
  final map = {
    for (final p in pairs)
      if (reverse) p.$2: p.$1 else p.$1: p.$2
  };
  final out = <String, dynamic>{};
  for (final entry in src.entries) {
    if (entry.value == null) continue;
    if (!reverse &&
        omitDefaults != null &&
        omitDefaults[entry.key] == entry.value) {
      continue;
    }
    out[map[entry.key] ?? entry.key] = entry.value;
  }
  return out;
}

List<dynamic> _encodeBoundary(PartitionBoundaryPoint b) {
  final anchorCode = b.anchor != null ? _anchorToCode[b.anchor] : null;
  if (b.snippetAr != null && b.snippetAr!.isNotEmpty) {
    return [b.surah, b.ayah, anchorCode ?? 's', b.snippetAr];
  }
  if (anchorCode != null && anchorCode != 's' && anchorCode != 'e') {
    return [b.surah, b.ayah, anchorCode];
  }
  return [b.surah, b.ayah];
}

PartitionBoundaryPoint _decodeBoundary(List<dynamic> cb, String defaultAnchor) {
  final surah = (cb[0] as num).toInt();
  final ayah = (cb[1] as num).toInt();
  final anchorCode = cb.length > 2 ? cb[2] as String? : null;
  final snippet = cb.length > 3 ? cb[3] as String? : null;
  return PartitionBoundaryPoint(
    surah: surah,
    ayah: ayah,
    anchor: anchorCode != null
        ? (_codeToAnchor[anchorCode] ?? defaultAnchor)
        : defaultAnchor,
    snippetAr: snippet,
  );
}

Map<String, dynamic> encodeDeckExportBundle(DeckExportBundle bundle) {
  final defaultScheme = bundle.mushafHint?.numberingScheme;
  return {
    'v': 2,
    't': bundle.exportedAt,
    'd': {
      't': bundle.title,
      if (bundle.description != null && bundle.description!.isNotEmpty)
        'd': bundle.description,
      if (bundle.category != 'quran') 'c': bundle.category,
      's': bundle.partitioningStrategy.wire,
      'p': _mapKeys(
          bundle.partitioningConfig.toJson(), _partitionConfigPairs, false),
      'l': bundle.dailyNewLimit,
    },
    'm': bundle.mushafHint != null
        ? {
            's': bundle.mushafHint!.slug,
            't': bundle.mushafHint!.title,
            'r': bundle.mushafHint!.riwayah.wire,
            'n': bundle.mushafHint!.numberingScheme.wire,
            'p': bundle.mushafHint!.pageCount,
          }
        : null,
    'g': bundle.tags.map((t) => {'n': t.name, 'c': t.color}).toList(),
    'c': [
      for (int idx = 0; idx < bundle.cards.length; idx++)
        () {
          final card = bundle.cards[idx];
          final ref = card.contentRef;
          final metaEncoded = ref.meta != null
              ? _mapKeys(ref.meta!.toJson(), _metaPairs, false)
              : null;
          final algoEncoded = _mapKeys(
            card.algorithmState,
            _algoPairs,
            false,
            omitDefaults: {'engineId': 'fsrs-v5'},
          );
          return {
            if (card.partitionIndex != idx) 'i': card.partitionIndex,
            'o': card.ordinalLabel,
            'r': {
              if (defaultScheme == null || ref.scheme != defaultScheme)
                'c': ref.scheme.wire,
              's': _encodeBoundary(ref.start),
              'e': _encodeBoundary(ref.end),
              if (ref.ayahItems != null && ref.ayahItems!.isNotEmpty)
                'i': ref.ayahItems!
                    .map((it) => it.portion == AyahPortion.full
                        ? [it.surah, it.ayah]
                        : [it.surah, it.ayah, _portionToCode[it.portion]])
                    .toList(),
              if (metaEncoded != null && metaEncoded.isNotEmpty)
                'm': metaEncoded,
            },
            if (card.schedulingState != 'new')
              's': _stateToCode[card.schedulingState],
            if (card.dueAt != null) 'd': card.dueAt,
            if (card.lastReviewedAt != null) 'l': card.lastReviewedAt,
            if (card.intervalDays != 0) 'v': card.intervalDays,
            if (card.reviewCount != 0) 'c': card.reviewCount,
            if (card.lapseCount != 0) 'p': card.lapseCount,
            if (algoEncoded.isNotEmpty) 'a': algoEncoded,
            if (card.suspendedAt != null) 'u': card.suspendedAt,
            if (card.buriedUntil != null) 'b': card.buriedUntil,
          };
        }(),
    ],
    'r': bundle.reviews.map((r) {
      final ev = r.event;
      return {
        'c': r.cardPartitionIndex,
        'k': ev.idempotencyKey,
        'g': _ratingToCode[ev.rating],
        't': ev.reviewedAt,
        'y': ev.studyDayKey,
        'm': ev.revelationMode == 'auto' ? 'a' : 'm',
        if (ev.durationMs != null) 'd': ev.durationMs,
        'p': _stateToCode[ev.previousState],
        's': _stateToCode[ev.resultingState],
        'i': ev.previousIntervalDays,
        'n': ev.nextIntervalDays,
        if (ev.previousDueAt != null) 'u': ev.previousDueAt,
        'x': ev.nextDueAt,
        if (ev.schedulingEngineId != 'fsrs-v5') 'e': ev.schedulingEngineId,
      };
    }).toList(),
  };
}

DeckExportBundle decodeDeckExportBundle(dynamic raw) {
  if (raw is! Map) {
    throw const ValidationError('INVALID_DECK_BUNDLE',
        'ملف تصدير الورد (.json) غير صالح أو غير مكتمل.');
  }
  final obj = Map<String, dynamic>.from(raw);

  // Verbose v1.0 format
  if (obj['schemaVersion'] == '1.0') {
    final deck = Map<String, dynamic>.from(obj['deck'] as Map);
    final mhRaw = obj['mushafHint'] as Map?;
    final mh = mhRaw != null ? Map<String, dynamic>.from(mhRaw) : null;
    final rawCards = (obj['cards'] as List?) ?? const [];
    final rawReviews = (obj['reviews'] as List?) ?? const [];
    return DeckExportBundle(
      exportedAt: (obj['exportedAt'] as num?)?.toInt() ?? 0,
      title: deck['title'] as String,
      description: deck['description'] as String?,
      category: (deck['category'] as String?) ?? 'quran',
      partitioningStrategy:
          PartitionStrategyId.fromWire(deck['partitioningStrategy'] as String?),
      partitioningConfig: PartitionConfig.fromJson(
          Map<String, dynamic>.from(deck['partitioningConfig'] as Map)),
      dailyNewLimit: (deck['dailyNewLimit'] as num?)?.toInt() ?? 2,
      mushafHint: mh != null
          ? (
              slug: mh['slug'] as String,
              title: mh['title'] as String,
              riwayah: QiraahRiwayah.fromWire(mh['riwayah'] as String?),
              numberingScheme: AyahNumberingScheme.fromWire(
                  mh['numberingScheme'] as String?),
              pageCount: (mh['pageCount'] as num).toInt(),
            )
          : null,
      tags: ((obj['tags'] as List?) ?? const []).map((t) {
        final tm = Map<String, dynamic>.from(t as Map);
        return (
          name: tm['name'] as String,
          color: (tm['color'] as String?) ?? 'emerald',
        );
      }).toList(),
      cards: rawCards.map((c) {
        final cm = Map<String, dynamic>.from(c as Map);
        return CardRecord(
          id: '',
          deckId: '',
          partitionIndex: (cm['partitionIndex'] as num).toInt(),
          ordinalLabel: cm['ordinalLabel'] as String,
          contentRef: QuranRangeRef.fromJson(
              Map<String, dynamic>.from(cm['contentRef'] as Map)),
          schedulingState: (cm['schedulingState'] as String?) ?? 'new',
          dueAt: (cm['dueAt'] as num?)?.toInt(),
          lastReviewedAt: (cm['lastReviewedAt'] as num?)?.toInt(),
          intervalDays: (cm['intervalDays'] as num?)?.toInt() ?? 0,
          reviewCount: (cm['reviewCount'] as num?)?.toInt() ?? 0,
          lapseCount: (cm['lapseCount'] as num?)?.toInt() ?? 0,
          algorithmState: cm['algorithmState'] != null
              ? Map<String, dynamic>.from(cm['algorithmState'] as Map)
              : {'engineId': 'fsrs-v5'},
          suspendedAt: (cm['suspendedAt'] as num?)?.toInt(),
          buriedUntil: (cm['buriedUntil'] as num?)?.toInt(),
          createdAt: 0,
          updatedAt: 0,
        );
      }).toList(),
      reviews: rawReviews.map((r) {
        final rm = Map<String, dynamic>.from(r as Map);
        return (
          cardPartitionIndex: (rm['cardPartitionIndex'] as num).toInt(),
          event: ReviewEvent(
            id: '',
            idempotencyKey: rm['idempotencyKey'] as String,
            cardId: '',
            deckId: '',
            rating: ReviewRating.fromWire(rm['rating'] as String?),
            reviewedAt: (rm['reviewedAt'] as num).toInt(),
            studyDayKey: rm['studyDayKey'] as String,
            durationMs: (rm['durationMs'] as num?)?.toInt(),
            revelationMode: (rm['revelationMode'] as String?) ?? 'manual',
            previousState: (rm['previousState'] as String?) ?? 'new',
            resultingState: (rm['resultingState'] as String?) ?? 'learning',
            previousIntervalDays:
                (rm['previousIntervalDays'] as num?)?.toInt() ?? 0,
            nextIntervalDays: (rm['nextIntervalDays'] as num?)?.toInt() ?? 0,
            previousDueAt: (rm['previousDueAt'] as num?)?.toInt(),
            nextDueAt: (rm['nextDueAt'] as num?)?.toInt() ?? 0,
            schedulingEngineId:
                (rm['schedulingEngineId'] as String?) ?? 'fsrs-v5',
          ),
        );
      }).toList(),
    );
  }

  // Compact v2 format
  if (obj['v'] != 2 || obj['d'] is! Map || obj['c'] is! List) {
    throw const ValidationError('INVALID_DECK_BUNDLE',
        'ملف تصدير الورد (.json) غير صالح أو غير مكتمل.');
  }

  final d = Map<String, dynamic>.from(obj['d'] as Map);
  final mhRaw = obj['m'] as Map?;
  final mh = mhRaw != null ? Map<String, dynamic>.from(mhRaw) : null;
  final fallbackScheme =
      AyahNumberingScheme.fromWire(mh?['n'] as String? ?? 'kufi');

  final rawCards = obj['c'] as List;
  final cards = <CardRecord>[];
  for (int idx = 0; idx < rawCards.length; idx++) {
    final c = Map<String, dynamic>.from(rawCards[idx] as Map);
    final r = Map<String, dynamic>.from(c['r'] as Map);
    final meta = r['m'] != null
        ? QuranRangeMeta.fromJson(_mapKeys(
            Map<String, dynamic>.from(r['m'] as Map), _metaPairs, true))
        : null;
    final ayahItems = (r['i'] as List?)?.map((it) {
      final arr = it as List;
      return QuranRangeAyahItem(
        surah: (arr[0] as num).toInt(),
        ayah: (arr[1] as num).toInt(),
        portion: arr.length > 2
            ? (_codeToPortion[arr[2] as String] ?? AyahPortion.full)
            : AyahPortion.full,
      );
    }).toList();

    final algo = c['a'] != null
        ? {
            'engineId': 'fsrs-v5',
            ..._mapKeys(
                Map<String, dynamic>.from(c['a'] as Map), _algoPairs, true),
          }
        : <String, dynamic>{
            'engineId': 'fsrs-v5',
            'stability': 0.0,
            'difficulty': 0.0,
            'stepIndex': 0,
            'scheduledDays': 0,
            'elapsedDays': 0.0,
          };

    cards.add(
      CardRecord(
        id: '',
        deckId: '',
        partitionIndex: (c['i'] as num?)?.toInt() ?? idx,
        ordinalLabel: c['o'] as String,
        contentRef: QuranRangeRef(
          scheme: r['c'] != null
              ? AyahNumberingScheme.fromWire(r['c'] as String)
              : fallbackScheme,
          start: _decodeBoundary(r['s'] as List, 'start_of_ayah'),
          end: _decodeBoundary(r['e'] as List, 'end_of_ayah'),
          ayahItems: ayahItems,
          meta: meta,
        ),
        schedulingState:
            c['s'] != null ? (_codeToState[c['s'] as String] ?? 'new') : 'new',
        dueAt: (c['d'] as num?)?.toInt(),
        lastReviewedAt: (c['l'] as num?)?.toInt(),
        intervalDays: (c['v'] as num?)?.toInt() ?? 0,
        reviewCount: (c['c'] as num?)?.toInt() ?? 0,
        lapseCount: (c['p'] as num?)?.toInt() ?? 0,
        algorithmState: algo,
        suspendedAt: (c['u'] as num?)?.toInt(),
        buriedUntil: (c['b'] as num?)?.toInt(),
        createdAt: 0,
        updatedAt: 0,
      ),
    );
  }

  final rawReviews = (obj['r'] as List?) ?? const [];
  final reviews = rawReviews.map((item) {
    final rev = Map<String, dynamic>.from(item as Map);
    return (
      cardPartitionIndex: (rev['c'] as num).toInt(),
      event: ReviewEvent(
        id: '',
        idempotencyKey: rev['k'] as String,
        cardId: '',
        deckId: '',
        rating: _codeToRating[rev['g'] as String] ?? ReviewRating.good,
        reviewedAt: (rev['t'] as num).toInt(),
        studyDayKey: rev['y'] as String,
        durationMs: (rev['d'] as num?)?.toInt(),
        revelationMode: rev['m'] == 'a' ? 'auto' : 'manual',
        previousState: _codeToState[rev['p'] as String] ?? 'new',
        resultingState: _codeToState[rev['s'] as String] ?? 'learning',
        previousIntervalDays: (rev['i'] as num).toInt(),
        nextIntervalDays: (rev['n'] as num).toInt(),
        previousDueAt: (rev['u'] as num?)?.toInt(),
        nextDueAt: (rev['x'] as num).toInt(),
        schedulingEngineId: (rev['e'] as String?) ?? 'fsrs-v5',
      ),
    );
  }).toList();

  return DeckExportBundle(
    exportedAt: (obj['t'] as num?)?.toInt() ?? 0,
    title: d['t'] as String,
    description: d['d'] as String?,
    category: (d['c'] as String?) ?? 'quran',
    partitioningStrategy: PartitionStrategyId.fromWire(d['s'] as String?),
    partitioningConfig: PartitionConfig.fromJson(
      _mapKeys(Map<String, dynamic>.from((d['p'] as Map?) ?? {}),
          _partitionConfigPairs, true),
    ),
    dailyNewLimit: (d['l'] as num?)?.toInt() ?? 2,
    mushafHint: mh != null
        ? (
            slug: mh['s'] as String,
            title: mh['t'] as String,
            riwayah: QiraahRiwayah.fromWire(mh['r'] as String?),
            numberingScheme: AyahNumberingScheme.fromWire(mh['n'] as String?),
            pageCount: (mh['p'] as num).toInt(),
          )
        : null,
    tags: ((obj['g'] as List?) ?? const []).map((t) {
      final tm = Map<String, dynamic>.from(t as Map);
      return (
        name: tm['n'] as String,
        color: (tm['c'] as String?) ?? 'emerald'
      );
    }).toList(),
    cards: cards,
    reviews: reviews,
  );
}
