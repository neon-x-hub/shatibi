import {
  CardRepository,
  DeckRepository,
  MushafBookmarkRepository,
  MushafRepository,
  ReviewRepository,
  TagRepository,
  UserSettingsRepository,
} from '@/domain/repositories';
import { CanonicalMushafPageMask } from '@/domain/quran/mask-schema';
import { MushafZipManifest, RemotePagePointer } from '@/domain/quran/mushaf-manifest';
import { MushafAyahLocation } from '@/domain/quran/types';

export type StorageMedium = 'segmon' | (string & {});

export interface ShatibiDataHeader {
  app: 'shatibi';
  schemaVersion: 1;
  storageMedium: StorageMedium;
  createdAt: number;
  updatedAt: number;
}

export interface StorageVerificationResult {
  ok: boolean;
  targetPath: string;
  storageMedium: StorageMedium;
  directoryExists: boolean;
  writable: boolean;
  header: ShatibiDataHeader | null;
  hasExistingData: boolean;
  collectionsChecked: string[];
  recordCounts: Record<string, number>;
  mushafFoldersCount: number;
  warnings: string[];
  errors: string[];
}

export interface RepositoryBundle {
  decks: DeckRepository;
  cards: CardRepository;
  reviews: ReviewRepository;
  mushafs: MushafRepository;
  bookmarks: MushafBookmarkRepository;
  tags: TagRepository;
  settings: UserSettingsRepository;
}

export interface MushafPageSummaryEntry {
  canonicalPage: number;
  surahs: number[];
  firstAyahKey: string | null;
  lastAyahKey: string | null;
  ayahsCount?: number;
  hasThumun?: boolean;
}

/**
 * Abstraction for storing and reading Mushaf package assets (masks, indexes, covers, local pages).
 * Allows decoupling from local `fs` if assets are later stored in SQLite blobs or remote object storage.
 */
export interface MushafPackageStore {
  getManifest(slug: string): Promise<MushafZipManifest | null>;
  getMask(slug: string, canonicalPage: number): Promise<CanonicalMushafPageMask>;
  getPageSummary(slug: string): Promise<MushafPageSummaryEntry[]>;
  getSurahAyahMap(slug: string): Promise<Record<string, MushafAyahLocation['slices']>>;
  getRemoteUrls(slug: string): Promise<Record<string, RemotePagePointer>>;
  readCoverImage(slug: string): Promise<Uint8Array | null>;
  resolveLocalPageFile(
    slug: string,
    canonicalPage: number
  ): Promise<{ filePath: string; contentType: string } | null>;
  listLocalPageFiles(
    slug: string
  ): Promise<Array<{ canonicalPage: number; filePath: string; sizeBytes: number }>>;
  deleteLocalPageFiles(slug: string): Promise<number>;
  deletePackage(slug: string): Promise<void>;
  updateManifestAndPointers(params: {
    slug: string;
    manifest: MushafZipManifest;
    remotePointers?: Record<string, RemotePagePointer>;
    coverBytes?: Uint8Array;
  }): Promise<void>;
  writePackage(params: {
    slug: string;
    manifest: MushafZipManifest;
    enrichedPages: CanonicalMushafPageMask[];
    surahAyahMap: Record<string, MushafAyahLocation['slices']>;
    pageSummaries: MushafPageSummaryEntry[];
    remotePointers?: Record<string, RemotePagePointer>;
    localPageFiles?: Array<{ canonicalPage: number; ext: string; bytes: Uint8Array }>;
    coverBytes?: Uint8Array;
  }): Promise<void>;
}

/**
 * Unified backend storage provider interface.
 * Implement this interface to plug in alternative storage technologies (e.g. SQLite, remote API).
 */
export interface StorageProvider {
  readonly medium: StorageMedium;
  readonly location: string;
  readonly repositories: RepositoryBundle;

  /** Initializes underlying storage, schema/directories, and declaration header. */
  init(): Promise<ShatibiDataHeader>;

  /** Closes open database handles/connections cleanly before relocation or shutdown. */
  close(): Promise<void>;

  /** Verifies compatibility, permissions, and structural integrity of a storage location. */
  verifyLocation(targetLocation?: string): Promise<StorageVerificationResult>;

  /** Initializes a storage location with its declaration header and backend structure. */
  initializeLocation(targetLocation?: string): Promise<ShatibiDataHeader>;

  /** Relocates or cleans up mutable backend storage during data-folder switching. */
  relocateData(params: {
    fromLocation: string;
    toLocation: string;
    mode: 'move' | 'copy';
  }): Promise<void>;

  /** Cleans up old mutable backend directories after a verified move. */
  cleanupLocation(targetLocation: string): Promise<void>;
}
