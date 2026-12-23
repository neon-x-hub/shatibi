import fs from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import Segmon from 'segmon';
import {
  RepositoryBundle,
  ShatibiDataHeader,
  StorageMedium,
  StorageProvider,
  StorageVerificationResult,
} from '@/domain/storage/provider';
import { getSegmonSingleton, resetSegmonSingleton } from '@/infrastructure/db/segmon/client';
import {
  SegmonCardRepository,
  SegmonDeckRepository,
  SegmonMushafBookmarkRepository,
  SegmonMushafRepository,
  SegmonReviewRepository,
  SegmonSettingsRepository,
  SegmonTagRepository,
} from '@/infrastructure/db/segmon/repositories';
import { DATA_HEADER_FILENAME, SegmonStorageVerifier } from './data-folder';

export class SegmonStorageProvider implements StorageProvider {
  readonly medium: StorageMedium = 'segmon';
  readonly location: string;
  readonly repositories: RepositoryBundle;

  private readonly db: Segmon;
  private readonly verifier = new SegmonStorageVerifier();

  constructor(location: string) {
    this.location = path.resolve(location);
    this.db = getSegmonSingleton(path.join(this.location, 'db'));
    this.repositories = {
      decks: new SegmonDeckRepository(this.db),
      cards: new SegmonCardRepository(this.db),
      reviews: new SegmonReviewRepository(this.db),
      mushafs: new SegmonMushafRepository(this.db),
      bookmarks: new SegmonMushafBookmarkRepository(this.db),
      tags: new SegmonTagRepository(this.db),
      settings: new SegmonSettingsRepository(this.db),
    };
  }

  async init(): Promise<ShatibiDataHeader> {
    const headerPath = path.join(this.location, DATA_HEADER_FILENAME);
    try {
      const parsed = JSON.parse(await fs.readFile(headerPath, 'utf8')) as Partial<ShatibiDataHeader>;
      if (
        parsed.app === 'shatibi' &&
        parsed.schemaVersion === 1 &&
        parsed.storageMedium === 'segmon'
      ) {
        return {
          app: 'shatibi',
          schemaVersion: 1,
          storageMedium: 'segmon',
          createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
          updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
        };
      }
    } catch {
      // Fall through to initialize directory & header
    }

    return this.verifier.initializeDirectory(this.location);
  }

  async close(): Promise<void> {
    resetSegmonSingleton();
  }

  async verifyLocation(targetLocation?: string): Promise<StorageVerificationResult> {
    return this.verifier.verifyDirectory(targetLocation ?? this.location);
  }

  async initializeLocation(targetLocation?: string): Promise<ShatibiDataHeader> {
    return this.verifier.initializeDirectory(targetLocation ?? this.location);
  }

  async relocateData(params: {
    fromLocation: string;
    toLocation: string;
    mode: 'move' | 'copy';
  }): Promise<void> {
    const srcRoot = path.resolve(params.fromLocation);
    const dstRoot = path.resolve(params.toLocation);
    await fs.mkdir(dstRoot, { recursive: true });

    for (const sub of ['db', 'mushafs', 'cache'] as const) {
      const srcSub = path.join(srcRoot, sub);
      const dstSub = path.join(dstRoot, sub);
      if (existsSync(srcSub)) {
        await fs.cp(srcSub, dstSub, { recursive: true, force: true });
      }
    }
    await this.verifier.initializeDirectory(dstRoot);
  }

  async cleanupLocation(targetLocation: string): Promise<void> {
    const root = path.resolve(targetLocation);
    for (const sub of ['db', 'mushafs', 'cache'] as const) {
      await fs.rm(path.join(root, sub), { recursive: true, force: true });
    }
    await fs.rm(path.join(root, DATA_HEADER_FILENAME), { force: true });
  }
}
