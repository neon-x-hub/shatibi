import { ValidationError } from '@/domain/common/errors';
import { PartitionConfig, PartitionStrategyId } from '@/domain/deck/partitioning';
import {
  AyahNumberingScheme,
  PartitionBoundaryPoint,
  QiraahRiwayah,
  QuranRangeAyahItem,
  QuranRangeRef,
} from '@/domain/quran/types';
import { CardSchedulingState, ReviewRating } from '@/domain/scheduling/types';
import type { DeckExportBundle } from './services';

type CompactBoundary = [
  surah: number,
  ayah: number,
  anchor?: 's' | 'f' | 'e' | 'u',
  snippet?: string,
];

type CompactAyahItem = [surah: number, ayah: number, portion?: 'f' | '1' | '2'];

export interface CompactDeckExportBundle {
  v: 2;
  t: number;
  d: {
    t: string;
    d?: string;
    c?: DeckExportBundle['deck']['category'];
    s: PartitionStrategyId;
    p: Record<string, unknown>;
    l: number;
  };
  m: {
    s: string;
    t: string;
    r: QiraahRiwayah;
    n: AyahNumberingScheme;
    p: number;
  } | null;
  g: Array<{ n: string; c: string }>;
  c: Array<{
    i?: number;
    o: string;
    r: {
      k?: 'quran_range';
      c?: AyahNumberingScheme;
      s: CompactBoundary;
      e: CompactBoundary;
      i?: CompactAyahItem[];
      m?: Record<string, unknown>;
    };
    s?: string;
    d?: number;
    l?: number;
    v?: number;
    c?: number;
    p?: number;
    a?: Record<string, unknown>;
    u?: number;
    b?: number;
  }>;
  r: Array<{
    c: number;
    k: string;
    g: string;
    t: number;
    y: string;
    m: 'm' | 'a';
    d?: number;
    p: string;
    s: string;
    i: number;
    n: number;
    u?: number;
    x: number;
    e?: string;
  }>;
}

const STATE_TO_CODE: Record<CardSchedulingState, string> = {
  new: 'n',
  learning: 'l',
  relearning: 'r',
  young: 'y',
  mature: 'm',
};
const CODE_TO_STATE: Record<string, CardSchedulingState> = {
  n: 'new',
  l: 'learning',
  r: 'relearning',
  y: 'young',
  m: 'mature',
};

const RATING_TO_CODE: Record<ReviewRating, string> = {
  again: 'a',
  hard: 'h',
  good: 'g',
  easy: 'e',
};
const CODE_TO_RATING: Record<string, ReviewRating> = {
  a: 'again',
  h: 'hard',
  g: 'good',
  e: 'easy',
};

const ANCHOR_TO_CODE: Record<NonNullable<PartitionBoundaryPoint['anchor']>, 's' | 'f' | 'e' | 'u'> = {
  start_of_ayah: 's',
  from_thumun_marker: 'f',
  end_of_ayah: 'e',
  until_thumun_marker: 'u',
};
const CODE_TO_ANCHOR: Record<'s' | 'f' | 'e' | 'u', NonNullable<PartitionBoundaryPoint['anchor']>> = {
  s: 'start_of_ayah',
  f: 'from_thumun_marker',
  e: 'end_of_ayah',
  u: 'until_thumun_marker',
};

const PORTION_TO_CODE: Record<QuranRangeAyahItem['portion'], 'f' | '1' | '2'> = {
  full: 'f',
  first_part: '1',
  second_part: '2',
};
const CODE_TO_PORTION: Record<'f' | '1' | '2', QuranRangeAyahItem['portion']> = {
  f: 'full',
  '1': 'first_part',
  '2': 'second_part',
};

const PARTITION_CONFIG_KEYS: Array<[key: string, code: string]> = [
  ['strategy', 's'],
  ['unit', 'u'],
  ['fromGlobalThumun', 'a'],
  ['toGlobalThumun', 'b'],
  ['fromHizb', 'f'],
  ['toHizb', 't'],
  ['ayahsPerCard', 'n'],
  ['rangeMode', 'r'],
  ['fromSurah', 'x'],
  ['toSurah', 'y'],
  ['pagesPerCard', 'k'],
  ['fromPage', 'p'],
  ['toPage', 'q'],
];

const META_KEYS: Array<[key: string, code: string]> = [
  ['juz', 'j'],
  ['hizb', 'h'],
  ['thumunInHizb', 't'],
  ['globalThumun', 'g'],
  ['quarterInHizb', 'q'],
  ['globalQuarter', 'u'],
  ['startPage', 'p'],
  ['endPage', 'e'],
  ['ayahCount', 'a'],
  ['divisionType', 'd'],
  ['surahNameAr', 's'],
  ['openingSnippetAr', 'o'],
  ['labelAr', 'l'],
];

const ALGO_KEYS: Array<[key: string, code: string]> = [
  ['engineId', 'e'],
  ['stability', 's'],
  ['difficulty', 'd'],
  ['stepIndex', 'i'],
  ['scheduledDays', 'c'],
  ['elapsedDays', 'l'],
];

function mapObjectKeys(
  src: Record<string, unknown>,
  pairs: Array<[string, string]>,
  reverse: boolean,
  omitDefaults?: Record<string, unknown>
): Record<string, unknown> {
  const lookup = new Map<string, string>(pairs.map(([a, b]) => (reverse ? [b, a] : [a, b])));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(src)) {
    if (v === undefined) continue;
    if (!reverse && omitDefaults && k in omitDefaults && omitDefaults[k] === v) continue;
    out[lookup.get(k) ?? k] = v;
  }
  return out;
}

function encodeBoundary(b: PartitionBoundaryPoint): CompactBoundary {
  const anchorCode = b.anchor ? ANCHOR_TO_CODE[b.anchor] : undefined;
  if (b.snippetAr) {
    return [b.surah, b.ayah, anchorCode ?? 's', b.snippetAr];
  }
  if (anchorCode && anchorCode !== 's' && anchorCode !== 'e') {
    return [b.surah, b.ayah, anchorCode];
  }
  return [b.surah, b.ayah];
}

function decodeBoundary(cb: CompactBoundary, defaultAnchor: PartitionBoundaryPoint['anchor']): PartitionBoundaryPoint {
  const [surah, ayah, anchorCode, snippet] = cb;
  const anchor = anchorCode ? CODE_TO_ANCHOR[anchorCode] : defaultAnchor;
  return {
    surah,
    ayah,
    ...(anchor ? { anchor } : {}),
    ...(snippet ? { snippetAr: snippet } : {}),
  };
}

export function encodeDeckExportBundle(bundle: DeckExportBundle): CompactDeckExportBundle {
  const defaultScheme = bundle.mushafHint?.numberingScheme;

  return {
    v: 2,
    t: bundle.exportedAt,
    d: {
      t: bundle.deck.title,
      ...(bundle.deck.description ? { d: bundle.deck.description } : {}),
      ...(bundle.deck.category !== 'quran' ? { c: bundle.deck.category } : {}),
      s: bundle.deck.partitioningStrategy,
      p: mapObjectKeys(
        bundle.deck.partitioningConfig as unknown as Record<string, unknown>,
        PARTITION_CONFIG_KEYS,
        false
      ),
      l: bundle.deck.dailyNewLimit,
    },
    m: bundle.mushafHint
      ? {
          s: bundle.mushafHint.slug,
          t: bundle.mushafHint.title,
          r: bundle.mushafHint.riwayah,
          n: bundle.mushafHint.numberingScheme,
          p: bundle.mushafHint.pageCount,
        }
      : null,
    g: bundle.tags.map((tag) => ({ n: tag.name, c: tag.color })),
    c: bundle.cards.map((card, idx) => {
      const ref = card.contentRef;
      const metaEncoded = ref.meta
        ? mapObjectKeys(ref.meta as Record<string, unknown>, META_KEYS, false)
        : undefined;
      const algoEncoded = card.algorithmState
        ? mapObjectKeys(
            card.algorithmState as unknown as Record<string, unknown>,
            ALGO_KEYS,
            false,
            { engineId: 'fsrs-v5' }
          )
        : undefined;

      return {
        ...(card.partitionIndex !== idx ? { i: card.partitionIndex } : {}),
        o: card.ordinalLabel,
        r: {
          ...(defaultScheme && ref.scheme === defaultScheme ? {} : { c: ref.scheme }),
          s: encodeBoundary(ref.start),
          e: encodeBoundary(ref.end),
          ...(ref.ayahItems && ref.ayahItems.length > 0
            ? {
                i: ref.ayahItems.map((it): CompactAyahItem =>
                  it.portion === 'full' ? [it.surah, it.ayah] : [it.surah, it.ayah, PORTION_TO_CODE[it.portion]]
                ),
              }
            : {}),
          ...(metaEncoded && Object.keys(metaEncoded).length > 0 ? { m: metaEncoded } : {}),
        },
        ...(card.schedulingState !== 'new' ? { s: STATE_TO_CODE[card.schedulingState] } : {}),
        ...(card.dueAt !== null && card.dueAt !== undefined ? { d: card.dueAt } : {}),
        ...(card.lastReviewedAt !== null && card.lastReviewedAt !== undefined
          ? { l: card.lastReviewedAt }
          : {}),
        ...(card.intervalDays ? { v: card.intervalDays } : {}),
        ...(card.reviewCount ? { c: card.reviewCount } : {}),
        ...(card.lapseCount ? { p: card.lapseCount } : {}),
        ...(algoEncoded ? { a: algoEncoded } : {}),
        ...(card.suspendedAt !== null && card.suspendedAt !== undefined
          ? { u: card.suspendedAt }
          : {}),
        ...(card.buriedUntil !== null && card.buriedUntil !== undefined ? { b: card.buriedUntil } : {}),
      };
    }),
    r: bundle.reviews.map((rev) => ({
      c: rev.cardPartitionIndex,
      k: rev.idempotencyKey,
      g: RATING_TO_CODE[rev.rating],
      t: rev.reviewedAt,
      y: rev.studyDayKey,
      m: rev.revelationMode === 'auto' ? 'a' : 'm',
      ...(rev.durationMs !== undefined ? { d: rev.durationMs } : {}),
      p: STATE_TO_CODE[rev.previousState],
      s: STATE_TO_CODE[rev.resultingState],
      i: rev.previousIntervalDays,
      n: rev.nextIntervalDays,
      ...(rev.previousDueAt !== null && rev.previousDueAt !== undefined
        ? { u: rev.previousDueAt }
        : {}),
      x: rev.nextDueAt,
      ...(rev.schedulingEngineId !== 'fsrs-v5' ? { e: rev.schedulingEngineId } : {}),
    })),
  };
}

export function decodeDeckExportBundle(raw: unknown): DeckExportBundle {
  if (!raw || typeof raw !== 'object') {
    throw new ValidationError(
      'INVALID_DECK_BUNDLE',
      'ملف تصدير الورد (.json) غير صالح أو غير مكتمل.'
    );
  }

  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion === '1.0') {
    return raw as DeckExportBundle;
  }

  if (obj.v !== 2 || !obj.d || !Array.isArray(obj.c)) {
    throw new ValidationError(
      'INVALID_DECK_BUNDLE',
      'ملف تصدير الورد (.json) غير صالح أو غير مكتمل.'
    );
  }

  const cBundle = raw as CompactDeckExportBundle;
  const fallbackScheme: AyahNumberingScheme = cBundle.m?.n ?? 'kufi';

  return {
    schemaVersion: '1.0',
    exportedAt: cBundle.t,
    deck: {
      title: cBundle.d.t,
      ...(cBundle.d.d ? { description: cBundle.d.d } : {}),
      category: cBundle.d.c ?? 'quran',
      partitioningStrategy: cBundle.d.s,
      partitioningConfig: mapObjectKeys(
        cBundle.d.p ?? {},
        PARTITION_CONFIG_KEYS,
        true
      ) as unknown as PartitionConfig,
      dailyNewLimit: cBundle.d.l,
    },
    mushafHint: cBundle.m
      ? {
          slug: cBundle.m.s,
          title: cBundle.m.t,
          riwayah: cBundle.m.r,
          numberingScheme: cBundle.m.n,
          pageCount: cBundle.m.p,
        }
      : null,
    tags: (cBundle.g ?? []).map((t) => ({ name: t.n, color: t.c })),
    cards: cBundle.c.map((card, idx) => {
      const contentRef: QuranRangeRef = {
        kind: card.r.k ?? 'quran_range',
        scheme: card.r.c ?? fallbackScheme,
        start: decodeBoundary(card.r.s, 'start_of_ayah'),
        end: decodeBoundary(card.r.e, 'end_of_ayah'),
        ...(card.r.i
          ? {
              ayahItems: card.r.i.map(([surah, ayah, pCode]) => ({
                surah,
                ayah,
                portion: pCode ? CODE_TO_PORTION[pCode] : 'full',
              })),
            }
          : {}),
        ...(card.r.m
          ? { meta: mapObjectKeys(card.r.m, META_KEYS, true) as QuranRangeRef['meta'] }
          : {}),
      };

      const decodedAlgo = card.a
        ? {
            engineId: 'fsrs-v5',
            ...mapObjectKeys(card.a, ALGO_KEYS, true),
          }
        : undefined;

      return {
        partitionIndex: card.i ?? idx,
        ordinalLabel: card.o,
        contentRef,
        schedulingState: (card.s ? CODE_TO_STATE[card.s] : 'new') ?? 'new',
        dueAt: card.d ?? null,
        lastReviewedAt: card.l ?? null,
        intervalDays: card.v ?? 0,
        reviewCount: card.c ?? 0,
        lapseCount: card.p ?? 0,
        ...(decodedAlgo
          ? { algorithmState: decodedAlgo as DeckExportBundle['cards'][number]['algorithmState'] }
          : {}),
        suspendedAt: card.u ?? null,
        buriedUntil: card.b ?? null,
      };
    }),
    reviews: (cBundle.r ?? []).map((rev) => ({
      cardPartitionIndex: rev.c,
      idempotencyKey: rev.k,
      rating: CODE_TO_RATING[rev.g] ?? 'good',
      reviewedAt: rev.t,
      studyDayKey: rev.y,
      revelationMode: rev.m === 'a' ? 'auto' : 'manual',
      ...(rev.d !== undefined ? { durationMs: rev.d } : {}),
      previousState: CODE_TO_STATE[rev.p] ?? 'new',
      resultingState: CODE_TO_STATE[rev.s] ?? 'learning',
      previousIntervalDays: rev.i,
      nextIntervalDays: rev.n,
      previousDueAt: rev.u ?? null,
      nextDueAt: rev.x,
      schedulingEngineId: rev.e ?? 'fsrs-v5',
    })),
  };
}
