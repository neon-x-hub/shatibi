import Segmon, { SegmonFilter } from 'segmon';
import {
  Card,
  Deck,
  MushafBookmark,
  MushafRecord,
  Tag,
  UserSettings,
} from '@/domain/deck/entities';
import {
  CardRepository,
  DeckFilter,
  DeckRepository,
  MushafBookmarkRepository,
  MushafRepository,
  ReviewRepository,
  TagRepository,
  UserSettingsRepository,
} from '@/domain/repositories';
import { CardSchedulingState, ReviewEvent } from '@/domain/scheduling/types';
import { DEFAULT_REVEAL_TIMING } from '@/domain/scheduling/reveal-timing';
import { DEFAULT_STUDY_DAY_POLICY } from '@/domain/common/time';
import { COLLECTIONS } from './client';
import { eq, inSet, isNotSuspendedAndNotBuried } from './predicates';

const DUE_STATES: ReadonlySet<CardSchedulingState> = new Set([
  'learning',
  'relearning',
  'young',
  'mature',
]);

export class SegmonDeckRepository implements DeckRepository {
  constructor(private readonly db: Segmon) {}

  async create(data: Omit<Deck, 'id' | 'createdAt' | 'updatedAt'>): Promise<Deck> {
    const now = Date.now();
    return this.db.create<Omit<Deck, 'id'>>(COLLECTIONS.DECKS, {
      ...data,
      createdAt: now,
      updatedAt: now,
    });
  }

  async findById(id: string): Promise<Deck | null> {
    if (!id.includes('_')) return null;
    return this.db.findById<Deck>(COLLECTIONS.DECKS, id);
  }

  async findAll(filter?: DeckFilter): Promise<Deck[]> {
    const segFilter: SegmonFilter<Deck> = {};

    if (filter?.searchQuery && filter.searchQuery.trim() !== '') {
      // Segmon natively performs case-insensitive substring matching on string literals
      segFilter.title = filter.searchQuery.trim();
    }
    if (filter?.category) {
      segFilter.category = eq(filter.category);
    }
    if (filter?.mushafId) {
      segFilter.mushafId = eq(filter.mushafId);
    }
    if (filter?.tagIds && filter.tagIds.length > 0) {
      const required = filter.tagIds;
      segFilter.tagIds = (tags: string[]) =>
        Array.isArray(tags) && required.every((t) => tags.includes(t));
    }

    const decks = await this.db.find<Deck>(COLLECTIONS.DECKS, segFilter);
    return decks.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async update(id: string, patch: Partial<Omit<Deck, 'id' | 'createdAt'>>): Promise<Deck | null> {
    if (!id.includes('_')) return null;
    return this.db.update<Deck>(COLLECTIONS.DECKS, id, {
      ...patch,
      updatedAt: Date.now(),
    });
  }

  async delete(id: string): Promise<boolean> {
    if (!id.includes('_')) return false;
    return this.db.delete(COLLECTIONS.DECKS, id);
  }
}

export class SegmonCardRepository implements CardRepository {
  constructor(private readonly db: Segmon) {}

  async bulkCreate(cards: Array<Omit<Card, 'id' | 'createdAt' | 'updatedAt'>>): Promise<Card[]> {
    const now = Date.now();
    const docs = cards.map((c) => ({
      ...c,
      createdAt: now,
      updatedAt: now,
    }));
    return this.db.bulkCreate<Omit<Card, 'id'>>(COLLECTIONS.CARDS, docs);
  }

  async findById(id: string): Promise<Card | null> {
    if (!id.includes('_')) return null;
    return this.db.findById<Card>(COLLECTIONS.CARDS, id);
  }

  async findByDeckId(deckId: string): Promise<Card[]> {
    const cards = await this.db.find<Card>(COLLECTIONS.CARDS, {
      deckId: eq(deckId),
    });
    return cards.sort((a, b) => a.partitionIndex - b.partitionIndex);
  }

  async findDueByDeckId(params: {
    deckId: string;
    nowMs: number;
    limit?: number;
  }): Promise<Card[]> {
    const { deckId, nowMs, limit } = params;
    const cards = await this.db.find<Card>(COLLECTIONS.CARDS, {
      deckId: eq(deckId),
      schedulingState: inSet(DUE_STATES),
      dueAt: (d: number | null) => typeof d === 'number' && d <= nowMs,
      ...isNotSuspendedAndNotBuried(nowMs),
    });

    cards.sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0));
    return typeof limit === 'number' ? cards.slice(0, limit) : cards;
  }

  async findNewByDeckId(params: {
    deckId: string;
    nowMs: number;
    limit: number;
  }): Promise<Card[]> {
    const { deckId, nowMs, limit } = params;
    if (limit <= 0) return [];
    const cards = await this.db.find<Card>(COLLECTIONS.CARDS, {
      deckId: eq(deckId),
      schedulingState: eq<CardSchedulingState>('new'),
      ...isNotSuspendedAndNotBuried(nowMs),
    });
    cards.sort((a, b) => a.partitionIndex - b.partitionIndex);
    return cards.slice(0, limit);
  }

  async update(id: string, patch: Partial<Omit<Card, 'id' | 'createdAt'>>): Promise<Card | null> {
    if (!id.includes('_')) return null;
    return this.db.update<Card>(COLLECTIONS.CARDS, id, {
      ...patch,
      updatedAt: patch.updatedAt ?? Date.now(),
    });
  }

  async bulkUpdate(
    updates: Array<{ id: string; data: Partial<Omit<Card, 'id' | 'createdAt'>> }>
  ): Promise<Card[]> {
    const now = Date.now();
    return this.db.bulkUpdate<Card>(
      COLLECTIONS.CARDS,
      updates
        .filter((u) => u.id.includes('_'))
        .map((u) => ({
          id: u.id,
          data: { ...u.data, updatedAt: u.data.updatedAt ?? now },
        }))
    );
  }

  async deleteByDeckId(deckId: string): Promise<number> {
    const cards = await this.findByDeckId(deckId);
    if (cards.length === 0) return 0;
    return this.db.bulkDelete(
      COLLECTIONS.CARDS,
      cards.map((c) => c.id)
    );
  }
}

export class SegmonReviewRepository implements ReviewRepository {
  constructor(private readonly db: Segmon) {}

  async create(event: Omit<ReviewEvent, 'id'>): Promise<ReviewEvent> {
    return this.db.create<Omit<ReviewEvent, 'id'>>(COLLECTIONS.REVIEWS, event);
  }

  async bulkCreate(events: Array<Omit<ReviewEvent, 'id'>>): Promise<ReviewEvent[]> {
    if (events.length === 0) return [];
    return this.db.bulkCreate<Omit<ReviewEvent, 'id'>>(COLLECTIONS.REVIEWS, events);
  }

  async findByIdempotencyKey(deckId: string, idempotencyKey: string): Promise<ReviewEvent | null> {
    const matches = await this.db.find<ReviewEvent>(
      COLLECTIONS.REVIEWS,
      {
        deckId: eq(deckId),
        idempotencyKey: eq(idempotencyKey),
      },
      { limit: 1, scanDirection: 'backward' }
    );
    return matches[0] ?? null;
  }

  async findByDeckId(
    deckId: string,
    range?: { fromMs?: number; toMs?: number }
  ): Promise<ReviewEvent[]> {
    const filter: SegmonFilter<ReviewEvent> = {
      deckId: eq(deckId),
    };
    if (range && (range.fromMs !== undefined || range.toMs !== undefined)) {
      filter.reviewedAt = {
        min: range.fromMs,
        max: range.toMs,
      };
    }
    const events = await this.db.find<ReviewEvent>(COLLECTIONS.REVIEWS, filter);
    return events.sort((a, b) => a.reviewedAt - b.reviewedAt);
  }

  async findByStudyDay(deckId: string, studyDayKey: string): Promise<ReviewEvent[]> {
    const events = await this.db.find<ReviewEvent>(COLLECTIONS.REVIEWS, {
      deckId: eq(deckId),
      studyDayKey: eq(studyDayKey),
    });
    return events.sort((a, b) => a.reviewedAt - b.reviewedAt);
  }

  async deleteByDeckId(deckId: string): Promise<number> {
    const events = await this.findByDeckId(deckId);
    if (events.length === 0) return 0;
    return this.db.bulkDelete(
      COLLECTIONS.REVIEWS,
      events.map((e) => e.id)
    );
  }
}

export class SegmonMushafRepository implements MushafRepository {
  constructor(private readonly db: Segmon) {}

  private normalizeMushaf(record: MushafRecord): MushafRecord {
    const isLocal = record.pagesDelivery === 'local';
    const localPagesStatus =
      record.localPagesStatus === 'complete' ||
      record.localPagesStatus === 'downloading' ||
      record.localPagesStatus === 'none'
        ? record.localPagesStatus
        : isLocal
        ? 'complete'
        : 'none';
    return {
      ...record,
      schemaVersion: record.schemaVersion ?? '1.0',
      localPagesStatus,
      localPagesCount:
        typeof record.localPagesCount === 'number'
          ? record.localPagesCount
          : isLocal
          ? record.pageCount
          : 0,
      localPagesSizeBytes:
        typeof record.localPagesSizeBytes === 'number' ? record.localPagesSizeBytes : 0,
      downloadedAt: record.downloadedAt ?? null,
    };
  }

  async create(
    record: Omit<MushafRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<MushafRecord> {
    const now = Date.now();
    const created = await this.db.create<Omit<MushafRecord, 'id'>>(COLLECTIONS.MUSHAFS, {
      ...record,
      schemaVersion: record.schemaVersion ?? '1.0',
      localPagesStatus:
        record.localPagesStatus ?? (record.pagesDelivery === 'local' ? 'complete' : 'none'),
      localPagesCount:
        record.localPagesCount ?? (record.pagesDelivery === 'local' ? record.pageCount : 0),
      localPagesSizeBytes: record.localPagesSizeBytes ?? 0,
      downloadedAt: record.downloadedAt ?? null,
      createdAt: now,
      updatedAt: now,
    });
    return this.normalizeMushaf(created);
  }

  async findById(id: string): Promise<MushafRecord | null> {
    if (!id.includes('_')) return null;
    const found = await this.db.findById<MushafRecord>(COLLECTIONS.MUSHAFS, id);
    return found ? this.normalizeMushaf(found) : null;
  }

  async findBySlug(slug: string): Promise<MushafRecord | null> {
    const matches = await this.db.find<MushafRecord>(
      COLLECTIONS.MUSHAFS,
      { slug: eq(slug) },
      { limit: 1 }
    );
    return matches[0] ? this.normalizeMushaf(matches[0]) : null;
  }

  async findAll(): Promise<MushafRecord[]> {
    const list = await this.db.find<MushafRecord>(COLLECTIONS.MUSHAFS);
    return list.map((m) => this.normalizeMushaf(m)).sort((a, b) => a.createdAt - b.createdAt);
  }

  async update(
    id: string,
    patch: Partial<Omit<MushafRecord, 'id' | 'createdAt'>>
  ): Promise<MushafRecord | null> {
    if (!id.includes('_')) return null;
    const updated = await this.db.update<MushafRecord>(COLLECTIONS.MUSHAFS, id, {
      ...patch,
      updatedAt: Date.now(),
    });
    return updated ? this.normalizeMushaf(updated) : null;
  }

  async delete(id: string): Promise<boolean> {
    if (!id.includes('_')) return false;
    return this.db.delete(COLLECTIONS.MUSHAFS, id);
  }
}

export class SegmonTagRepository implements TagRepository {
  constructor(private readonly db: Segmon) {}

  async create(tag: Omit<Tag, 'id' | 'createdAt'>): Promise<Tag> {
    const existing = await this.db.find<Tag>(
      COLLECTIONS.TAGS,
      { name: (n) => n.trim().toLowerCase() === tag.name.trim().toLowerCase() },
      { limit: 1 }
    );
    if (existing[0]) return existing[0];
    return this.db.create<Omit<Tag, 'id'>>(COLLECTIONS.TAGS, {
      ...tag,
      name: tag.name.trim(),
      createdAt: Date.now(),
    });
  }

  async findAll(): Promise<Tag[]> {
    const tags = await this.db.find<Tag>(COLLECTIONS.TAGS);
    return tags.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  }

  async findByIds(ids: string[]): Promise<Tag[]> {
    const validIds = ids.filter((id) => id.includes('_'));
    if (validIds.length === 0) return [];
    return this.db.bulkFindByIds<Tag>(COLLECTIONS.TAGS, validIds);
  }

  async delete(id: string): Promise<boolean> {
    if (!id.includes('_')) return false;
    return this.db.delete(COLLECTIONS.TAGS, id);
  }
}

export class SegmonSettingsRepository implements UserSettingsRepository {
  constructor(private readonly db: Segmon) {}

  private normalizeSettings(s: UserSettings): UserSettings {
    const mode = s.mushafCache?.mode === 'capped' ? 'capped' : 'disabled';
    const rawMaxMb = s.mushafCache?.maxSizeMb;
    const maxSizeMb =
      typeof rawMaxMb === 'number' && Number.isFinite(rawMaxMb) && rawMaxMb >= 1
        ? Math.round(rawMaxMb)
        : 250;

    const themeMode =
      s.themeMode === 'dark' || s.themeMode === 'system' || s.themeMode === 'light'
        ? s.themeMode
        : 'light';

    return {
      ...s,
      language: s.language === 'ar' ? 'ar' : 'ar',
      themeMode,
      hasSeededBuiltInMushafs: Boolean(s.hasSeededBuiltInMushafs),
      mushafCache: {
        mode,
        maxSizeMb,
      },
      autoPlayRecitationAfterReveal: Boolean(s.autoPlayRecitationAfterReveal),
      autoRecitationSpeed: s.autoRecitationSpeed ?? 1.0,
      autoRecitationVolume: s.autoRecitationVolume ?? 1.0,
      autoRecitationRepeat: s.autoRecitationRepeat ?? 1,
    };
  }

  async get(): Promise<UserSettings> {
    const all = await this.db.find<UserSettings>(COLLECTIONS.SETTINGS, {}, { limit: 1 });
    if (all[0]) {
      return this.normalizeSettings(all[0]);
    }

    const created = await this.db.create<Omit<UserSettings, 'id'>>(COLLECTIONS.SETTINGS, {
      language: 'ar',
      themeMode: 'light',
      hasSeededBuiltInMushafs: false,
      mushafCache: {
        mode: 'disabled',
        maxSizeMb: 250,
      },
      timezone: DEFAULT_STUDY_DAY_POLICY.timezone,
      dayRolloverHour: DEFAULT_STUDY_DAY_POLICY.rolloverHour,
      revealDefaults: {
        mode: 'manual',
        ...DEFAULT_REVEAL_TIMING,
      },
      preferredTafseerId: '38',
      preferredReciterId: 'yassin-al-jazaery-warsh',
      autoPlayRecitationAfterReveal: false,
      autoRecitationSpeed: 1.0,
      autoRecitationVolume: 1.0,
      autoRecitationRepeat: 1,
      updatedAt: Date.now(),
    });
    return this.normalizeSettings(created);
  }

  async save(patch: Partial<Omit<UserSettings, 'id'>>): Promise<UserSettings> {
    const current = await this.get();
    const mergedRevealDefaults = patch.revealDefaults
      ? { ...current.revealDefaults, ...patch.revealDefaults }
      : current.revealDefaults;
    const mergedMushafCache = patch.mushafCache
      ? {
          mode:
            patch.mushafCache.mode === 'capped'
              ? ('capped' as const)
              : patch.mushafCache.mode === 'disabled'
              ? ('disabled' as const)
              : current.mushafCache?.mode ?? ('disabled' as const),
          maxSizeMb:
            typeof patch.mushafCache.maxSizeMb === 'number' &&
            Number.isFinite(patch.mushafCache.maxSizeMb) &&
            patch.mushafCache.maxSizeMb >= 1
              ? Math.round(patch.mushafCache.maxSizeMb)
              : current.mushafCache?.maxSizeMb ?? 250,
        }
      : current.mushafCache;
    const updated = await this.db.update<UserSettings>(COLLECTIONS.SETTINGS, current.id, {
      ...patch,
      revealDefaults: mergedRevealDefaults,
      mushafCache: mergedMushafCache,
      updatedAt: Date.now(),
    });
    return this.normalizeSettings(updated ?? current);
  }
}

export class SegmonMushafBookmarkRepository implements MushafBookmarkRepository {
  constructor(private readonly db: Segmon) {}

  async create(bookmark: Omit<MushafBookmark, 'id' | 'createdAt'>): Promise<MushafBookmark> {
    const cleanLabel = bookmark.label?.trim() || undefined;
    const existingList = await this.findByMushafId(bookmark.mushafId);
    const match = existingList.find(
      (b) =>
        b.kind === bookmark.kind &&
        b.canonicalPage === bookmark.canonicalPage &&
        (bookmark.kind === 'page' || (b.surah === bookmark.surah && b.ayah === bookmark.ayah))
    );
    if (match) {
      if (cleanLabel && cleanLabel !== match.label) {
        const updated = await this.db.update<MushafBookmark>(COLLECTIONS.MUSHAF_BOOKMARKS, match.id, {
          label: cleanLabel,
        });
        return updated ?? { ...match, label: cleanLabel };
      }
      return match;
    }

    return this.db.create<Omit<MushafBookmark, 'id'>>(COLLECTIONS.MUSHAF_BOOKMARKS, {
      mushafId: bookmark.mushafId,
      kind: bookmark.kind,
      canonicalPage: bookmark.canonicalPage,
      ...(bookmark.surah !== undefined ? { surah: bookmark.surah } : {}),
      ...(bookmark.ayah !== undefined ? { ayah: bookmark.ayah } : {}),
      ...(bookmark.surahNameAr ? { surahNameAr: bookmark.surahNameAr } : {}),
      ...(cleanLabel ? { label: cleanLabel } : {}),
      createdAt: Date.now(),
    });
  }

  async findById(id: string): Promise<MushafBookmark | null> {
    if (!id.includes('_')) return null;
    return this.db.findById<MushafBookmark>(COLLECTIONS.MUSHAF_BOOKMARKS, id);
  }

  async findByMushafId(mushafId: string): Promise<MushafBookmark[]> {
    const list = await this.db.find<MushafBookmark>(COLLECTIONS.MUSHAF_BOOKMARKS, {
      mushafId: eq(mushafId),
    });
    return list.sort((a, b) => b.createdAt - a.createdAt);
  }

  async delete(id: string): Promise<boolean> {
    if (!id.includes('_')) return false;
    return this.db.delete(COLLECTIONS.MUSHAF_BOOKMARKS, id);
  }

  async deleteByMushafId(mushafId: string): Promise<number> {
    const existing = await this.findByMushafId(mushafId);
    if (existing.length === 0) return 0;
    return this.db.bulkDelete(
      COLLECTIONS.MUSHAF_BOOKMARKS,
      existing.map((b) => b.id)
    );
  }
}
