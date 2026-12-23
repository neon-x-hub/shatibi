import path from 'path';
import Segmon from 'segmon';
import { resolveConfiguredDataRoot } from '@/infrastructure/storage/data-folder';

export const COLLECTIONS = {
  DECKS: 'decks',
  CARDS: 'cards',
  REVIEWS: 'reviews',
  MUSHAFS: 'mushafs',
  MUSHAF_BOOKMARKS: 'mushaf_bookmarks',
  TAGS: 'tags',
  SETTINGS: 'settings',
} as const;

export function createSegmonInstance(basePath?: string): Segmon {
  return new Segmon({
    basePath: basePath ?? path.join(resolveConfiguredDataRoot(), 'db'),
    segmentSize: 262_144, // 256 KB per segment file
    idLength: 8,
  });
}

const globalForSegmon = globalThis as unknown as {
  __shatibiSegmon?: Segmon;
  __shatibiSegmonBasePath?: string;
};

export function getSegmonSingleton(basePath?: string): Segmon {
  const resolvedBasePath = path.resolve(
    basePath ?? path.join(resolveConfiguredDataRoot(), 'db')
  );
  if (
    !globalForSegmon.__shatibiSegmon ||
    globalForSegmon.__shatibiSegmonBasePath !== resolvedBasePath
  ) {
    globalForSegmon.__shatibiSegmonBasePath = resolvedBasePath;
    globalForSegmon.__shatibiSegmon = createSegmonInstance(resolvedBasePath);
  }
  return globalForSegmon.__shatibiSegmon;
}

export function resetSegmonSingleton(): void {
  globalForSegmon.__shatibiSegmon = undefined;
  globalForSegmon.__shatibiSegmonBasePath = undefined;
}
