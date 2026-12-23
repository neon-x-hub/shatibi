import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSegmonInstance } from '@/infrastructure/db/segmon/client';
import {
  SegmonCardRepository,
  SegmonDeckRepository,
  SegmonMushafBookmarkRepository,
  SegmonMushafRepository,
  SegmonReviewRepository,
  SegmonSettingsRepository,
  SegmonTagRepository,
} from '@/infrastructure/db/segmon/repositories';
import { QuranRangeRef } from '@/domain/quran/types';

const sampleRange = (idx: number): QuranRangeRef => ({
  kind: 'quran_range',
  scheme: 'kufi',
  start: { surah: 2, ayah: idx + 1 },
  end: { surah: 2, ayah: idx + 2 },
  meta: { globalThumun: idx + 1 },
});

describe('Segmon Repository Suite', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'shatibi-segmon-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('prevents substring ID collisions and supports bulkCreate of 480 cards + null overrides', async () => {
    // Use small idLength or custom idGenerator to deliberately create prefix-overlapping IDs ("0_ab" vs "0_abcd")
    let counter = 0;
    const ids = ['ab', 'abcd'];
    const Segmon = (await import('segmon')).default;
    const db = new Segmon({
      basePath: tmpDir,
      segmentSize: 64 * 1024,
      idGenerator: () => {
        const idx = counter++;
        return ids[idx] ?? `c${idx}${Math.random().toString(36).slice(2, 8)}`;
      },
    });

    const deckRepo = new SegmonDeckRepository(db);
    const cardRepo = new SegmonCardRepository(db);

    const deckA = await deckRepo.create({
      title: 'ورد البقرة',
      category: 'quran',
      mushafId: '0_m1',
      partitioningStrategy: 'thumun',
      partitioningConfig: { strategy: 'thumun' },
      dailyNewLimit: 2,
      tagIds: [],
      totalCards: 480,
    });
    const deckB = await deckRepo.create({
      title: 'ورد آل عمران',
      category: 'quran',
      mushafId: '0_m1',
      partitioningStrategy: 'thumun',
      partitioningConfig: { strategy: 'thumun' },
      dailyNewLimit: 3,
      tagIds: [],
      totalCards: 2,
    });

    expect(deckA.id).toBe('0_ab');
    expect(deckB.id).toBe('0_abcd');

    const seeds480 = Array.from({ length: 480 }, (_, i) => ({
      deckId: deckA.id,
      partitionIndex: i,
      ordinalLabel: `الثمن ${i + 1}`,
      contentRef: sampleRange(i),
      schedulingState: 'new' as const,
      dueAt: null,
      lastReviewedAt: null,
      intervalDays: 0,
      reviewCount: 0,
      lapseCount: 0,
      algorithmState: {
        engineId: 'fsrs-v5' as const,
        stability: 0,
        difficulty: 0,
        stepIndex: 0,
        scheduledDays: 0,
        elapsedDays: 0,
      },
      suspendedAt: null,
      buriedUntil: null,
    }));

    const createdA = await cardRepo.bulkCreate(seeds480);
    await cardRepo.bulkCreate([
      { ...seeds480[0], deckId: deckB.id, partitionIndex: 0 },
      { ...seeds480[1], deckId: deckB.id, partitionIndex: 1 },
    ]);

    expect(createdA).toHaveLength(480);

    // Crucial check: querying deckA ("0_ab") MUST NOT match deckB ("0_abcd")!
    const fetchedA = await cardRepo.findByDeckId(deckA.id);
    expect(fetchedA).toHaveLength(480);

    // Check enum isolation ("learning" vs "relearning"), due range, suspension, and burial
    const nowMs = 1_700_000_000_000;
    await cardRepo.update(createdA[0].id, {
      schedulingState: 'learning',
      dueAt: nowMs - 1000,
    });
    await cardRepo.update(createdA[1].id, {
      schedulingState: 'relearning',
      dueAt: nowMs + 60_000, // future -> not due yet
    });
    await cardRepo.update(createdA[2].id, {
      schedulingState: 'young',
      dueAt: nowMs - 5000,
      suspendedAt: nowMs, // suspended -> excluded
    });
    await cardRepo.update(createdA[3].id, {
      schedulingState: 'mature',
      dueAt: nowMs - 5000,
      buriedUntil: nowMs + 3600_000, // buried -> excluded
    });

    let due = await cardRepo.findDueByDeckId({ deckId: deckA.id, nowMs });
    expect(due.map((c) => c.id)).toEqual([createdA[0].id]);

    // Unsuspend createdA[2] via explicit `null` -> should now appear in due!
    await cardRepo.update(createdA[2].id, { suspendedAt: null });
    due = await cardRepo.findDueByDeckId({ deckId: deckA.id, nowMs });
    expect(due.map((c) => c.id)).toEqual([createdA[2].id, createdA[0].id]);

    // New cards query respects limit
    const newCards = await cardRepo.findNewByDeckId({ deckId: deckA.id, nowMs, limit: 2 });
    expect(newCards).toHaveLength(2);
    expect(newCards[0].partitionIndex).toBe(4);
  });

  it('handles idempotent ReviewEvent lookups, Mushafs, Tags, and Settings', async () => {
    const db = createSegmonInstance(tmpDir);
    const reviewRepo = new SegmonReviewRepository(db);
    const mushafRepo = new SegmonMushafRepository(db);
    const tagRepo = new SegmonTagRepository(db);
    const settingsRepo = new SegmonSettingsRepository(db);

    const m = await mushafRepo.create({
      slug: 'mushaf-ashathili-warsh',
      title: 'مصحف الشاذلي',
      riwayah: 'warsh_azraq',
      numberingScheme: 'kufi',
      pageCount: 606,
      standardLinesPerPage: 15,
      defaultDimensions: { width: 1488, height: 2207 },
      pagesDelivery: 'remote',
      spreadParity: 'odd_right_even_left',
      isPageAyahAligned: true,
      hasCoverImage: true,
    });
    expect((await mushafRepo.findBySlug('mushaf-ashathili-warsh'))?.id).toBe(m.id);

    const tag = await tagRepo.create({ name: 'حفظ متقن', color: 'emerald' });
    const dupTag = await tagRepo.create({ name: '  حفظ متقن ', color: 'amber' });
    expect(dupTag.id).toBe(tag.id);

    const ev = await reviewRepo.create({
      idempotencyKey: 'idem-123',
      cardId: '0_c1',
      deckId: '0_d1',
      rating: 'good',
      reviewedAt: 1_700_000_050_000,
      studyDayKey: '2026-12-02',
      revelationMode: 'manual',
      previousState: 'new',
      resultingState: 'learning',
      previousIntervalDays: 0,
      nextIntervalDays: 1,
      previousDueAt: null,
      nextDueAt: 1_700_086_450_000,
      schedulingEngineId: 'fsrs-v5',
    });

    const foundIdem = await reviewRepo.findByIdempotencyKey('0_d1', 'idem-123');
    expect(foundIdem?.id).toBe(ev.id);

    const rangeEvents = await reviewRepo.findByDeckId('0_d1', {
      fromMs: 1_700_000_000_000,
      toMs: 1_700_000_100_000,
    });
    expect(rangeEvents).toHaveLength(1);

    const settings = await settingsRepo.get();
    expect(settings.language).toBe('ar');
    expect(settings.mushafCache).toEqual({ mode: 'disabled', maxSizeMb: 250 });
    expect(settings.preferredTafseerId).toBe('38');
    expect(settings.autoPlayRecitationAfterReveal).toBe(false);
    const updatedSettings = await settingsRepo.save({
      dayRolloverHour: 5,
      autoPlayRecitationAfterReveal: true,
      mushafCache: { mode: 'capped', maxSizeMb: 512 },
    });
    expect(updatedSettings.dayRolloverHour).toBe(5);
    expect(updatedSettings.autoPlayRecitationAfterReveal).toBe(true);
    expect(updatedSettings.mushafCache).toEqual({ mode: 'capped', maxSizeMb: 512 });
    expect((await settingsRepo.get()).autoPlayRecitationAfterReveal).toBe(true);
    expect((await settingsRepo.get()).mushafCache).toEqual({ mode: 'capped', maxSizeMb: 512 });

    // MushafBookmark repository: page + ayah marks, deduplication, per-mushaf isolation, and deletion
    const bookmarkRepo = new SegmonMushafBookmarkRepository(db);
    const pageMark = await bookmarkRepo.create({
      mushafId: m.id,
      kind: 'page',
      canonicalPage: 12,
      label: 'ورد الصباح',
    });
    const dupPageMark = await bookmarkRepo.create({
      mushafId: m.id,
      kind: 'page',
      canonicalPage: 12,
      label: 'ورد المساء',
    });
    expect(dupPageMark.id).toBe(pageMark.id);
    expect(dupPageMark.label).toBe('ورد المساء');

    const ayahMark = await bookmarkRepo.create({
      mushafId: m.id,
      kind: 'ayah',
      canonicalPage: 42,
      surah: 2,
      ayah: 255,
      surahNameAr: 'البقرة',
    });
    await bookmarkRepo.create({
      mushafId: '0_other_mushaf',
      kind: 'page',
      canonicalPage: 1,
    });

    const list = await bookmarkRepo.findByMushafId(m.id);
    expect(list).toHaveLength(2);
    expect(list.some((b) => b.id === pageMark.id)).toBe(true);
    expect(list.some((b) => b.id === ayahMark.id && b.surah === 2 && b.ayah === 255)).toBe(true);

    expect(await bookmarkRepo.delete(pageMark.id)).toBe(true);
    expect((await bookmarkRepo.findByMushafId(m.id)).map((b) => b.id)).toEqual([ayahMark.id]);
  });
});
