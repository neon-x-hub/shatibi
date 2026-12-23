import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  getAppContainer,
  resetAppContainer,
  switchBaseDataFolder,
} from '@/infrastructure/container';
import {
  DATA_HEADER_FILENAME,
  getBootstrapConfigPath,
  SegmonStorageVerifier,
  writeBootstrapDataRootConfig,
} from '@/infrastructure/storage/data-folder';
import {
  createStorageProvider,
  listRegisteredStorageMediums,
  registerStorageProvider,
} from '@/infrastructure/storage/registry';
import { SegmonStorageProvider } from '@/infrastructure/storage/segmon-storage-provider';

describe('Data Folder Declaration, Segmon Storage Verification & Hot-Swap', () => {
  let tmpRoot: string;
  let originalBootstrapRaw: string | null = null;
  let originalEnvDataDir: string | undefined;

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'shatibi-data-folder-'));
    originalEnvDataDir = process.env.SHATIBI_DATA_DIR;
    delete process.env.SHATIBI_DATA_DIR;

    const cfgPath = getBootstrapConfigPath();
    try {
      originalBootstrapRaw = await fs.readFile(cfgPath, 'utf8');
    } catch {
      originalBootstrapRaw = null;
    }
    resetAppContainer();
  });

  afterEach(async () => {
    resetAppContainer();
    const cfgPath = getBootstrapConfigPath();
    if (originalBootstrapRaw !== null) {
      await fs.writeFile(cfgPath, originalBootstrapRaw, 'utf8');
    } else {
      await fs.rm(cfgPath, { force: true });
    }
    if (originalEnvDataDir !== undefined) {
      process.env.SHATIBI_DATA_DIR = originalEnvDataDir;
    } else {
      delete process.env.SHATIBI_DATA_DIR;
    }
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it('writes shatibi.data.json header and validates segmon collections & corrupted segments', async () => {
    const dir = path.join(tmpRoot, 'verify-dir');
    const verifier = new SegmonStorageVerifier();

    // Non-existent dir under writable parent passes pre-check with warning
    const preCheck = await verifier.verifyDirectory(dir);
    expect(preCheck.ok).toBe(true);
    expect(preCheck.directoryExists).toBe(false);
    expect(preCheck.writable).toBe(true);
    expect(preCheck.hasExistingData).toBe(false);

    // Initialize writes shatibi.data.json and collection dirs
    const header = await verifier.initializeDirectory(dir);
    expect(header).toMatchObject({
      app: 'shatibi',
      schemaVersion: 1,
      storageMedium: 'segmon',
    });

    const postInit = await verifier.verifyDirectory(dir);
    expect(postInit.ok).toBe(true);
    expect(postInit.directoryExists).toBe(true);
    expect(postInit.header?.storageMedium).toBe('segmon');

    // Incompatible storage medium in header fails verification
    await fs.writeFile(
      path.join(dir, DATA_HEADER_FILENAME),
      JSON.stringify({ app: 'shatibi', schemaVersion: 1, storageMedium: 'sqlite' }),
      'utf8'
    );
    const badMedium = await verifier.verifyDirectory(dir);
    expect(badMedium.ok).toBe(false);
    expect(badMedium.errors.some((e) => e.includes('sqlite'))).toBe(true);

    // Restore valid header and write a corrupted segment file -> caught by Segmon verifier
    await verifier.initializeDirectory(dir);
    await fs.writeFile(path.join(dir, 'db', 'decks', 'segment_0.json'), '{not-valid-json', 'utf8');
    const corruptSeg = await verifier.verifyDirectory(dir);
    expect(corruptSeg.ok).toBe(false);
    expect(corruptSeg.errors.some((e) => e.includes('db/decks/segment_0.json'))).toBe(true);
  });

  it('moves data safely to a new folder, resets Segmon & AppContainer without stale state, and supports initialize switch', async () => {
    const dirA = path.join(tmpRoot, 'folder-a');
    const dirB = path.join(tmpRoot, 'folder-b');
    const dirC = path.join(tmpRoot, 'folder-c');

    await new SegmonStorageVerifier().initializeDirectory(dirA);
    await writeBootstrapDataRootConfig(dirA, 'segmon');
    resetAppContainer();

    // Boot container on dirA and verify all 5 built-in mushafs auto-seed, then create a tag + custom settings
    const containerA = await getAppContainer();
    expect(containerA.dataRoot).toBe(path.resolve(dirA));
    const seededSlugs = (await containerA.mushafRepo.findAll()).map((m) => m.slug).sort();
    expect(seededSlugs).toEqual([
      'kfqc-hafs',
      'kfqc-qalon',
      'kfqc-shubah',
      'kfqc-warsh',
      'mushaf-ashathili-warsh',
    ]);
    await containerA.tagRepo.create({ name: 'حفظ تجريبي', color: 'emerald' });
    await containerA.settingsRepo.save({
      mushafCache: { mode: 'capped', maxSizeMb: 128 },
    });

    // Move from dirA -> dirB
    const moveRes = await switchBaseDataFolder({ targetPath: dirB, mode: 'move' });
    expect(moveRes.container.dataRoot).toBe(path.resolve(dirB));
    expect(moveRes.summary.verification.ok).toBe(true);
    expect(moveRes.summary.verification.header?.storageMedium).toBe('segmon');

    // Verify new container reads moved data from dirB (no stale dirA pointer)
    const tagsB = await moveRes.container.tagRepo.findAll();
    expect(tagsB.map((t) => t.name)).toEqual(['حفظ تجريبي']);
    const settingsB = await moveRes.container.settingsRepo.get();
    expect(settingsB.mushafCache).toEqual({ mode: 'capped', maxSizeMb: 128 });

    // Old mutable directories in dirA were cleaned up after move
    await expect(fs.access(path.join(dirA, 'db'))).rejects.toThrow();
    await expect(fs.access(path.join(dirA, DATA_HEADER_FILENAME))).rejects.toThrow();

    // Initialize switch to fresh dirC -> clean DB without dirB's tag, and dirB remains intact
    const initRes = await switchBaseDataFolder({ targetPath: dirC, mode: 'initialize' });
    expect(initRes.container.dataRoot).toBe(path.resolve(dirC));
    expect(await initRes.container.tagRepo.findAll()).toEqual([]);
    const settingsC = await initRes.container.settingsRepo.get();
    expect(settingsC.mushafCache).toEqual({ mode: 'disabled', maxSizeMb: 250 });

    // Moving onto non-empty dirB must be rejected to prevent silent overwrite
    await expect(
      switchBaseDataFolder({ targetPath: dirB, mode: 'move' })
    ).rejects.toThrow(/يحتوي مسبقاً على بيانات/);
  });

  it('resolves SegmonStorageProvider through registry and supports custom provider registration', async () => {
    expect(listRegisteredStorageMediums()).toContain('segmon');

    const providerDir = path.join(tmpRoot, 'provider-test');
    const provider = createStorageProvider('segmon', providerDir);
    expect(provider).toBeInstanceOf(SegmonStorageProvider);
    expect(provider.medium).toBe('segmon');

    const header = await provider.init();
    expect(header.storageMedium).toBe('segmon');

    const createdTag = await provider.repositories.tags.create({
      name: 'وسم عبر المزوّد',
      color: 'amber',
    });
    expect((await provider.repositories.tags.findAll()).map((t) => t.id)).toEqual([createdTag.id]);

    const check = await provider.verifyLocation();
    expect(check.ok).toBe(true);
    expect(check.recordCounts.tags).toBe(1);

    await provider.close();

    // Unknown medium throws ValidationError unless registered
    expect(() => createStorageProvider('mock-sqlite', providerDir)).toThrow(
      /وسيط التخزين غير مدعوم/
    );

    registerStorageProvider('mock-sqlite', (loc) => new SegmonStorageProvider(loc));
    expect(listRegisteredStorageMediums()).toContain('mock-sqlite');
    const custom = createStorageProvider('mock-sqlite', providerDir);
    expect(custom.location).toBe(path.resolve(providerDir));
  });
});
