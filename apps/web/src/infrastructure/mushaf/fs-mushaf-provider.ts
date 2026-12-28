import crypto from 'crypto';
import path from 'path';
import { NotFoundError } from '@/domain/common/errors';
import { MushafAssetProvider, MushafPageRenderPayload } from '@/domain/content/providers';
import { RemotePagePointer } from '@/domain/quran/mushaf-manifest';
import { MushafRepository, UserSettingsRepository } from '@/domain/repositories';
import { MushafPackageStore } from '@/domain/storage/provider';
import { MushafPageDiskCache } from './disk-cache';
import { FileSystemMushafPackageStore } from './fs-package-store';

export type ResolvedPageImage =
  | { kind: 'file'; filePath: string; contentType: string }
  | { kind: 'cached'; bytes: Uint8Array; contentType: string; cacheStatus: 'HIT' | 'MISS' }
  | { kind: 'redirect'; redirectUrl: string };

function inferImageMeta(
  url: string,
  headerContentType: string | null
): { contentType: string; ext: string } {
  const cleanHeader = headerContentType?.split(';')[0]?.trim().toLowerCase() ?? '';
  if (cleanHeader === 'image/svg+xml' || cleanHeader.includes('svg')) {
    return { contentType: 'image/svg+xml', ext: '.svg' };
  }
  if (cleanHeader === 'image/png') return { contentType: 'image/png', ext: '.png' };
  if (cleanHeader === 'image/webp') return { contentType: 'image/webp', ext: '.webp' };
  if (cleanHeader === 'image/jpeg' || cleanHeader === 'image/jpg') {
    return { contentType: 'image/jpeg', ext: '.jpg' };
  }

  const pathname = url.split('?')[0]?.toLowerCase() ?? '';
  if (pathname.endsWith('.svg')) return { contentType: 'image/svg+xml', ext: '.svg' };
  if (pathname.endsWith('.webp')) return { contentType: 'image/webp', ext: '.webp' };
  if (pathname.endsWith('.jpg') || pathname.endsWith('.jpeg')) {
    return { contentType: 'image/jpeg', ext: '.jpg' };
  }
  return { contentType: 'image/png', ext: '.png' };
}

export interface FileSystemMushafAssetProviderOptions {
  settingsRepo?: UserSettingsRepository;
  diskCache?: MushafPageDiskCache;
  packageStore?: MushafPackageStore;
  fetcher?: typeof fetch;
}

export class FileSystemMushafAssetProvider implements MushafAssetProvider {
  private inFlightRemoteFetches = new Map<
    string,
    Promise<{ bytes: Uint8Array; contentType: string; ext: string }>
  >();
  private readonly settingsRepo?: UserSettingsRepository;
  private readonly diskCache?: MushafPageDiskCache;
  private readonly packageStore: MushafPackageStore;
  private readonly fetcher: typeof fetch;

  constructor(
    private readonly mushafRepo: MushafRepository,
    private readonly dataRoot: string = path.join(process.cwd(), 'data'),
    options?: FileSystemMushafAssetProviderOptions
  ) {
    this.settingsRepo = options?.settingsRepo;
    this.diskCache = options?.diskCache;
    this.packageStore = options?.packageStore ?? new FileSystemMushafPackageStore(this.dataRoot);
    this.fetcher = options?.fetcher ?? fetch;
  }

  private async isDiskCacheEnabled(): Promise<{ enabled: boolean; maxSizeBytes: number }> {
    if (!this.diskCache || !this.settingsRepo) {
      return { enabled: false, maxSizeBytes: 0 };
    }
    const settings = await this.settingsRepo.get();
    if (settings.mushafCache?.mode !== 'capped') {
      return { enabled: false, maxSizeBytes: 0 };
    }
    const maxSizeMb = Math.max(1, settings.mushafCache.maxSizeMb || 250);
    return { enabled: true, maxSizeBytes: maxSizeMb * 1024 * 1024 };
  }

  private async getRemotePointer(
    slug: string,
    canonicalPage: number
  ): Promise<RemotePagePointer | undefined> {
    const ptrMap = await this.packageStore.getRemoteUrls(slug);
    return ptrMap[String(canonicalPage)];
  }

  private async fetchRemoteBytes(
    cacheKey: string,
    ptr: RemotePagePointer
  ): Promise<{ bytes: Uint8Array; contentType: string; ext: string }> {
    const existing = this.inFlightRemoteFetches.get(cacheKey);
    if (existing) return existing;

    const task = (async () => {
      const candidates = [ptr.url, ptr.fallbackUrl].filter(
        (u): u is string => typeof u === 'string' && u.length > 0
      );
      let lastErr: unknown = null;

      for (const candidateUrl of candidates) {
        try {
          const res = await this.fetcher(candidateUrl);
          if (!res.ok) {
            lastErr = new Error(`HTTP ${res.status} fetching ${candidateUrl}`);
            continue;
          }
          const arr = await res.arrayBuffer();
          const bytes = new Uint8Array(arr);
          if (ptr.sha256) {
            const actual = crypto.createHash('sha256').update(bytes).digest('hex').toLowerCase();
            if (actual !== ptr.sha256.toLowerCase()) {
              lastErr = new Error(`SHA-256 mismatch for ${candidateUrl}`);
              continue;
            }
          }
          const { contentType, ext } = inferImageMeta(candidateUrl, res.headers.get('content-type'));
          return {
            bytes,
            contentType,
            ext,
          };
        } catch (err) {
          lastErr = err;
        }
      }

      throw lastErr instanceof Error
        ? lastErr
        : new Error(`Failed to fetch remote mushaf page for ${cacheKey}`);
    })();

    this.inFlightRemoteFetches.set(cacheKey, task);
    try {
      return await task;
    } finally {
      this.inFlightRemoteFetches.delete(cacheKey);
    }
  }

  async getPagePayload(mushafId: string, canonicalPage: number): Promise<MushafPageRenderPayload> {
    const mushaf = await this.mushafRepo.findById(mushafId);
    if (!mushaf) throw new NotFoundError('Mushaf', mushafId);

    const clampedPage = Math.max(1, Math.min(mushaf.pageCount, Math.round(canonicalPage)));
    const mask = await this.packageStore.getMask(mushaf.slug, clampedPage);

    let imageUrl: string;
    let assetKind: 'svg' | 'raster' = 'raster';
    const localFile = await this.packageStore.resolveLocalPageFile(mushaf.slug, clampedPage);
    if (localFile) {
      imageUrl = `/api/mushafs/${mushaf.id}/pages/${clampedPage}/image`;
      assetKind = localFile.contentType === 'image/svg+xml' ? 'svg' : 'raster';
    } else if (mushaf.pagesDelivery === 'remote') {
      const ptr = await this.getRemotePointer(mushaf.slug, clampedPage);
      if (ptr?.url) {
        assetKind = inferImageMeta(ptr.url, null).contentType === 'image/svg+xml' ? 'svg' : 'raster';
      }
      const cacheState = await this.isDiskCacheEnabled();
      if (cacheState.enabled) {
        imageUrl = `/api/mushafs/${mushaf.id}/pages/${clampedPage}/image`;
      } else {
        imageUrl = ptr?.url ?? '';
      }
    } else {
      imageUrl = `/api/mushafs/${mushaf.id}/pages/${clampedPage}/image`;
    }

    return {
      mushafId: mushaf.id,
      canonicalPage: clampedPage,
      imageUrl,
      assetKind,
      mask,
    };
  }

  async getSpreadPayload(
    mushafId: string,
    canonicalPage: number
  ): Promise<{
    rightPage: MushafPageRenderPayload | null;
    leftPage: MushafPageRenderPayload | null;
  }> {
    const mushaf = await this.mushafRepo.findById(mushafId);
    if (!mushaf) throw new NotFoundError('Mushaf', mushafId);

    const p = Math.max(1, Math.min(mushaf.pageCount, Math.round(canonicalPage)));

    // Standard odd_right_even_left parity (Page 1 right, Page 2 left; Page 3 right, Page 4 left...)
    const rightNum = p % 2 === 1 ? p : p - 1;
    const leftNum = rightNum + 1;

    const rightPage =
      rightNum >= 1 && rightNum <= mushaf.pageCount
        ? await this.getPagePayload(mushafId, rightNum)
        : null;
    const leftPage =
      leftNum >= 1 && leftNum <= mushaf.pageCount
        ? await this.getPagePayload(mushafId, leftNum)
        : null;

    return { rightPage, leftPage };
  }

  async resolvePageImage(mushafId: string, canonicalPage: number): Promise<ResolvedPageImage> {
    const mushaf = await this.mushafRepo.findById(mushafId);
    if (!mushaf) throw new NotFoundError('Mushaf', mushafId);

    const clampedPage = Math.max(1, Math.min(mushaf.pageCount, Math.round(canonicalPage)));
    const padded = String(clampedPage).padStart(4, '0');

    const localFile = await this.packageStore.resolveLocalPageFile(mushaf.slug, clampedPage);
    if (localFile) {
      return { kind: 'file', filePath: localFile.filePath, contentType: localFile.contentType };
    }

    if (mushaf.pagesDelivery === 'remote') {
      const ptr = await this.getRemotePointer(mushaf.slug, clampedPage);
      if (!ptr?.url) {
        throw new NotFoundError('MushafPageImage', `${mushaf.slug}:${clampedPage}`);
      }

      const cacheState = await this.isDiskCacheEnabled();
      if (!cacheState.enabled || !this.diskCache) {
        return { kind: 'redirect', redirectUrl: ptr.url };
      }

      const cacheKey = `${mushaf.slug}:${clampedPage}`;
      const hit = await this.diskCache.get(cacheKey);
      if (hit) {
        return {
          kind: 'cached',
          bytes: hit.bytes,
          contentType: hit.contentType,
          cacheStatus: 'HIT',
        };
      }

      const fetched = await this.fetchRemoteBytes(cacheKey, ptr);
      const relPath = path.posix.join(mushaf.slug, `${padded}${fetched.ext}`);
      await this.diskCache.put(
        cacheKey,
        relPath,
        fetched.contentType,
        fetched.bytes,
        cacheState.maxSizeBytes
      );

      return {
        kind: 'cached',
        bytes: fetched.bytes,
        contentType: fetched.contentType,
        cacheStatus: 'MISS',
      };
    }

    throw new NotFoundError('MushafPageImage', `${mushaf.slug}:${clampedPage}`);
  }

  async resolveLocalImageFile(
    mushafId: string,
    canonicalPage: number
  ): Promise<{ filePath: string; contentType: string } | { redirectUrl: string }> {
    const resolved = await this.resolvePageImage(mushafId, canonicalPage);
    if (resolved.kind === 'file') {
      return { filePath: resolved.filePath, contentType: resolved.contentType };
    }
    if (resolved.kind === 'redirect') {
      return { redirectUrl: resolved.redirectUrl };
    }
    const mushaf = await this.mushafRepo.findById(mushafId);
    const ptr = mushaf ? await this.getRemotePointer(mushaf.slug, canonicalPage) : undefined;
    return { redirectUrl: ptr?.url ?? '' };
  }
}
