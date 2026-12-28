import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSegmonInstance } from '@/infrastructure/db/segmon/client';
import { SegmonMushafRepository } from '@/infrastructure/db/segmon/repositories';
import { StaticQuranReferenceService } from '@/infrastructure/quran/static-reference-service';
import {
  ConfScoreMutashabihatProvider,
  EveryAyahRecitationProvider,
  TafsirApiCdnProvider,
} from '@/infrastructure/content/providers-impl';

describe('Tafseer, Tilawah & ConfScore Mutashabihat Providers', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'shatibi-providers-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('resolves Arabic & English Tafseer QUL editions (without Urdu 160), EveryAyah Warsh URLs, and ConfScore Mutashabihat profiles', async () => {
    const db = createSegmonInstance(path.join(tmpDir, 'db'));
    const mushafRepo = new SegmonMushafRepository(db);
    const dataRoot = path.join(process.cwd(), 'data');
    const refService = new StaticQuranReferenceService(mushafRepo, dataRoot);
    await refService.ensureInitialized();

    const tafseer = new TafsirApiCdnProvider(refService);
    const sources = await tafseer.listSources();
    expect(sources.map((s) => `${s.id}:${s.slug}:${s.languageCode}:${s.direction}`)).toEqual([
      '38:ar-tafsir-muyassar:ar:rtl',
      '22:ar-tafsir-ibn-kathir:ar:rtl',
      '37:ar-tafsir-al-tabari:ar:rtl',
      '27:ar-tafsir-al-baghawi:ar:rtl',
      '308:ar-tafsir-as-saadi:ar:rtl',
      '24:ar-tafseer-al-saddi:ar:rtl',
      '251:ar-tafsir-al-mukhtasar:ar:rtl',
      '486:tafsir-ibn-uthaymeen:ar:rtl',
      '525:adwa-al-bayan:ar:rtl',
      '507:abu-bakr-jabir-al-jazairi:ar:rtl',
      '500:tafsir-ibn-al-qayyim:ar:rtl',
      '502:tafsir-ibn-abi-hatim:ar:rtl',
      '494:fath-al-qadir-al-shawkani:ar:rtl',
      '495:fath-al-bayan-li-al-qanuji:ar:rtl',
      '9006:ar-tafsir-abd-al-razzaq:ar:rtl',
      '9026:ar-tafsir-mujahid:ar:rtl',
      '9027:ar-tafsir-sufyan-al-thawri:ar:rtl',
      '35:en-tafisr-ibn-kathir:en:ltr',
      '266:en-tafsir-al-mukhtasar:en:ltr',
    ]);
    expect(sources.some((s) => s.id === '160' || s.languageCode === 'ur')).toBe(false);

    // English Tafseer edition resolves with ltr direction and Kufi mapping
    const enRes = tafseer.resolveSourceAndKufiRefs('35', {
      scheme: 'madani_akhir',
      surah: 1,
      ayah: 1,
    });
    expect(enRes?.source.slug).toBe('en-tafisr-ibn-kathir');
    expect(enRes?.source.direction).toBe('ltr');
    expect(enRes?.kufiRefs.map((r) => r.ayah)).toEqual([1, 2]);

    // Madani Al-Akhir 1:1 resolves to Kufi [1:1, 1:2] for Tafseer lookup
    const resTafseer = tafseer.resolveSourceAndKufiRefs('38', {
      scheme: 'madani_akhir',
      surah: 1,
      ayah: 1,
    });
    expect(resTafseer?.source.slug).toBe('ar-tafsir-muyassar');
    expect(resTafseer?.kufiRefs.map((r) => r.ayah)).toEqual([1, 2]);

    // EveryAyah Yassin Al-Jazaery Warsh audio URL resolution
    const recitation = new EveryAyahRecitationProvider(refService, mushafRepo);
    const audio = await recitation.resolveAyahAudioUrl(
      'yassin-al-jazaery-warsh',
      { scheme: 'kufi', surah: 1, ayah: 4 },
      'warsh_azraq'
    );
    expect(audio?.audioUrl).toBe(
      'https://everyayah.com/data/warsh/warsh_yassin_al_jazaery_64kbps/001004.mp3'
    );
    expect(audio?.isRiwayahExactMatch).toBe(true);

    // EveryAyah Abdul Basit Warsh (madani_akhir native scheme) & Hafs reciters (kufi)
    const abdulBasit = await recitation.resolveAyahAudioUrl(
      'abdul-basit-warsh',
      { scheme: 'madani_akhir', surah: 2, ayah: 1 },
      'warsh_azraq'
    );
    expect(abdulBasit?.audioUrl).toBe(
      'https://everyayah.com/data/warsh/warsh_Abdul_Basit_128kbps/002001.mp3'
    );
    expect(abdulBasit?.isRiwayahExactMatch).toBe(true);

    const husary = await recitation.resolveAyahAudioUrl(
      'husary-hafs',
      { scheme: 'kufi', surah: 2, ayah: 1 },
      'hafs_asim'
    );
    expect(husary?.audioUrl).toBe('https://everyayah.com/data/Husary_128kbps/002001.mp3');
    expect(husary?.isRiwayahExactMatch).toBe(true);

    const fares = await recitation.resolveAyahAudioUrl(
      'fares-abbad-hafs',
      { scheme: 'kufi', surah: 2, ayah: 1 },
      'hafs_asim'
    );
    expect(fares?.audioUrl).toBe('https://everyayah.com/data/Fares_Abbad_64kbps/002001.mp3');

    const aliJaber = await recitation.resolveAyahAudioUrl(
      'ali-jaber-hafs',
      { scheme: 'kufi', surah: 2, ayah: 1 },
      'hafs_asim'
    );
    expect(aliJaber?.audioUrl).toBe('https://everyayah.com/data/Ali_Jaber_64kbps/002001.mp3');

    // ConfScore Mutashabihat: 1:1 top competitor is 27:30 (An-Naml), 108:1 (Al-Kawthar) has 0 score
    const mutashabihat = new ConfScoreMutashabihatProvider(refService, dataRoot);
    const pFatihah = await mutashabihat.getProfileForAyah({ scheme: 'kufi', surah: 1, ayah: 1 });
    expect(pFatihah?.confusabilityScore).toBeGreaterThan(100);
    expect(pFatihah?.competitors[0].ref).toMatchObject({ surah: 27, ayah: 30 });
    expect(pFatihah?.competitors[0].sharedNgrams).toContain('بسم الله الرحمن الرحيم');

    const pKawthar = await mutashabihat.getProfileForAyah({ scheme: 'kufi', surah: 108, ayah: 1 });
    expect(pKawthar?.confusabilityScore).toBe(0);
    expect(pKawthar?.competitors).toHaveLength(0);
  });
});
