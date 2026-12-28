import {
  Card,
  ContentCategory,
  Deck,
  MushafBookmark,
  MushafRecord,
  Tag,
  UserSettings,
} from '../deck/entities';
import { ReviewEvent } from '../scheduling/types';

export interface DeckFilter {
  searchQuery?: string;
  category?: ContentCategory;
  mushafId?: string;
  tagIds?: string[];
}

export interface DeckRepository {
  create(data: Omit<Deck, 'id' | 'createdAt' | 'updatedAt'>): Promise<Deck>;
  findById(id: string): Promise<Deck | null>;
  findAll(filter?: DeckFilter): Promise<Deck[]>;
  update(id: string, patch: Partial<Omit<Deck, 'id' | 'createdAt'>>): Promise<Deck | null>;
  delete(id: string): Promise<boolean>;
}

export interface CardRepository {
  bulkCreate(cards: Array<Omit<Card, 'id' | 'createdAt' | 'updatedAt'>>): Promise<Card[]>;
  findById(id: string): Promise<Card | null>;
  findByDeckId(deckId: string): Promise<Card[]>;
  findDueByDeckId(params: {
    deckId: string;
    nowMs: number;
    limit?: number;
  }): Promise<Card[]>;
  findNewByDeckId(params: {
    deckId: string;
    nowMs: number;
    limit: number;
  }): Promise<Card[]>;
  update(id: string, patch: Partial<Omit<Card, 'id' | 'createdAt'>>): Promise<Card | null>;
  bulkUpdate(
    updates: Array<{ id: string; data: Partial<Omit<Card, 'id' | 'createdAt'>> }>
  ): Promise<Card[]>;
  deleteByDeckId(deckId: string): Promise<number>;
}

export interface ReviewRepository {
  create(event: Omit<ReviewEvent, 'id'>): Promise<ReviewEvent>;
  bulkCreate(events: Array<Omit<ReviewEvent, 'id'>>): Promise<ReviewEvent[]>;
  findByIdempotencyKey(deckId: string, idempotencyKey: string): Promise<ReviewEvent | null>;
  findByDeckId(
    deckId: string,
    range?: { fromMs?: number; toMs?: number }
  ): Promise<ReviewEvent[]>;
  findByStudyDay(deckId: string, studyDayKey: string): Promise<ReviewEvent[]>;
  deleteByDeckId(deckId: string): Promise<number>;
}

export interface MushafRepository {
  create(record: Omit<MushafRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<MushafRecord>;
  findById(id: string): Promise<MushafRecord | null>;
  findBySlug(slug: string): Promise<MushafRecord | null>;
  findAll(): Promise<MushafRecord[]>;
  update(id: string, patch: Partial<Omit<MushafRecord, 'id' | 'createdAt'>>): Promise<MushafRecord | null>;
  delete(id: string): Promise<boolean>;
}

export interface TagRepository {
  create(tag: Omit<Tag, 'id' | 'createdAt'>): Promise<Tag>;
  findAll(): Promise<Tag[]>;
  findByIds(ids: string[]): Promise<Tag[]>;
  delete(id: string): Promise<boolean>;
}

export interface UserSettingsRepository {
  get(): Promise<UserSettings>;
  save(patch: Partial<Omit<UserSettings, 'id'>>): Promise<UserSettings>;
}

export interface MushafBookmarkRepository {
  create(bookmark: Omit<MushafBookmark, 'id' | 'createdAt'>): Promise<MushafBookmark>;
  findById(id: string): Promise<MushafBookmark | null>;
  findByMushafId(mushafId: string): Promise<MushafBookmark[]>;
  delete(id: string): Promise<boolean>;
  deleteByMushafId(mushafId: string): Promise<number>;
}
