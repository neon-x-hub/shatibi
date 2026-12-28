import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { unzipSync } from 'fflate';
import { NotFoundError, ValidationError } from '@/domain/common/errors';
import {
  CardRepository,
  DeckRepository,
  MushafBookmarkRepository,
  MushafRepository,
  ReviewRepository,
} from '@/domain/repositories';
import { MushafPackageStore } from '@/domain/storage/provider';
import { MushafPageDiskCache } from './disk-cache';

export type MushafDownloadPhase =
  | 'idle'
  | 'downloading'
  | 'extracting'
  | 'verifying'
  | 'complete'
  | 'error'
  | 'cancelled';

export interface MushafDownloadProgress {
  mushafId: string;
  slug: string;
  phase: MushafDownloadPhase;
  receivedBytes: number;
  totalBytes: number;
  extractedPages: number;
  totalPages: number;
  errorMessage?: string;
  updatedAt: number;
}

const VALID_IMAGE_EXTS = new Set(['.png', '.webp', '.jpg', '.jpeg', '.svg']);

function isSafeArchiveEntry(entryPath: string): boolean {
  if (!entryPath || entryPath.startsWith('/') || entryPath.startsWith('\\')) return false;
  const norm = entryPath.replace(/\\/g, '/');
  if (norm.startsWith('__MACOSX/') || norm.endsWith('/')) return false;
  if (norm.split('/').some((seg) => seg === '..')) return false;
  const base = path.posix.basename(norm).toLowerCase();
  return !base.startsWith('._') && VALID_IMAGE_EXTS.has(path.posix.extname(base));
}

function urlBasename(rawUrl: string): string {
  const clean = rawUrl.split('?')[0]?.split('#')[0] ?? rawUrl;
  return path.posix.basename(clean).toLowerCase();
}

export class MushafReleaseDownloader {
  private readonly jobs = new Map<string, MushafDownloadProgress>();
  private readonly abortControllers = new Map<string, AbortController>();
  private readonly listeners = new Map<string, Set<(p: MushafDownloadProgress) => void>>();

  constructor(
    private readonly mushafRepo: MushafRepository,
    private readonly packageStore: MushafPackageStore,
    private readonly diskCache: MushafPageDiskCache,
    private readonly deckRepo: DeckRepository,
    private readonly cardRepo: CardRepository,
    private readonly reviewRepo: ReviewRepository,
    private readonly bookmarkRepo: MushafBookmarkRepository,
    private readonly dataRoot: string,
    private readonly fetcher: typeof fetch = fetch
  ) {}

  getProgress(mushafId: string): MushafDownloadProgress | null {
    return this.jobs.get(mushafId) ?? null;
  }

  getAllProgress(): Record<string, MushafDownloadProgress> {
    const out: Record<string, MushafDownloadProgress> = {};
    for (const [id, progress] of this.jobs.entries()) {
      out[id] = progress;
    }
    return out;
  }

  subscribe(mushafId: string, listener: (p: MushafDownloadProgress) => void): () => void {
    let set = this.listeners.get(mushafId);
    if (!set) {
      set = new Set();
      this.listeners.set(mushafId, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set?.size === 0) this.listeners.delete(mushafId);
    };
  }

  private emit(progress: MushafDownloadProgress): void {
    this.jobs.set(progress.mushafId, progress);
    const set = this.listeners.get(progress.mushafId);
    if (set) {
      for (const fn of set) {
        try {
          fn(progress);
        } catch {
          // ignore listener errors
        }
      }
    }
  }

  async startDownload(mushafId: string): Promise<MushafDownloadProgress> {
    const mushaf = await this.mushafRepo.findById(mushafId);
    if (!mushaf) throw new NotFoundError('Mushaf', mushafId);

    const existing = this.jobs.get(mushafId);
    if (
      existing &&
      (existing.phase === 'downloading' ||
        existing.phase === 'extracting' ||
        existing.phase === 'verifying')
    ) {
      return existing;
    }

    if (mushaf.pagesDelivery === 'local' || mushaf.localPagesStatus === 'complete') {
      const done: MushafDownloadProgress = {
        mushafId,
        slug: mushaf.slug,
        phase: 'complete',
        receivedBytes: mushaf.localPagesSizeBytes ?? 0,
        totalBytes: mushaf.localPagesSizeBytes ?? 0,
        extractedPages: mushaf.pageCount,
        totalPages: mushaf.pageCount,
        updatedAt: Date.now(),
      };
      this.emit(done);
      return done;
    }

    if (!mushaf.release?.url || !/^https?:\/\//i.test(mushaf.release.url)) {
      throw new ValidationError(
        'MISSING_RELEASE_URL',
        'لا يتوفر رابط حزمة تحميل كامل لهذا المصحف في بياناته الوصفية.'
      );
    }

    const controller = new AbortController();
    this.abortControllers.set(mushafId, controller);

    const initial: MushafDownloadProgress = {
      mushafId,
      slug: mushaf.slug,
      phase: 'downloading',
      receivedBytes: 0,
      totalBytes: mushaf.release.size || 0,
      extractedPages: 0,
      totalPages: mushaf.pageCount,
      updatedAt: Date.now(),
    };
    this.emit(initial);
    await this.mushafRepo.update(mushafId, { localPagesStatus: 'downloading' });

    // Fire-and-forget background task tracked in `this.jobs`
    void this.runDownloadTask(
      mushaf.id,
      mushaf.slug,
      mushaf.pageCount,
      mushaf.release.url,
      mushaf.release.size,
      controller
    );

    return initial;
  }

  private async runDownloadTask(
    mushafId: string,
    slug: string,
    pageCount: number,
    releaseUrl: string,
    expectedSize: number,
    controller: AbortController
  ): Promise<void> {
    const pagesDir = path.join(this.dataRoot, 'mushafs', slug, 'pages');
    const tmpZipPath = path.join(pagesDir, '.release-download.zip.tmp');
    const stagingDir = path.join(pagesDir, '.staging');

    try {
      await fs.mkdir(pagesDir, { recursive: true });
      const res = await this.fetcher(releaseUrl, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} أثناء تحميل حزمة المصحف`);
      }

      const contentLength = Number(res.headers.get('content-length')) || expectedSize || 0;
      const chunks: Uint8Array[] = [];
      let receivedBytes = 0;

      if (res.body) {
        const reader = res.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) {
            chunks.push(value);
            receivedBytes += value.byteLength;
            this.emit({
              mushafId,
              slug,
              phase: 'downloading',
              receivedBytes,
              totalBytes: Math.max(contentLength, receivedBytes),
              extractedPages: 0,
              totalPages: pageCount,
              updatedAt: Date.now(),
            });
          }
        }
      } else {
        const buf = new Uint8Array(await res.arrayBuffer());
        chunks.push(buf);
        receivedBytes = buf.byteLength;
      }

      if (controller.signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      const zipBytes = new Uint8Array(receivedBytes);
      let offset = 0;
      for (const chunk of chunks) {
        zipBytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      chunks.length = 0;

      // Persist temporary zip briefly while unpacking in case of inspection/cleanup
      await fs.writeFile(tmpZipPath, zipBytes);

      this.emit({
        mushafId,
        slug,
        phase: 'extracting',
        receivedBytes,
        totalBytes: Math.max(contentLength, receivedBytes),
        extractedPages: 0,
        totalPages: pageCount,
        updatedAt: Date.now(),
      });

      const archiveEntries = unzipSync(zipBytes);
      const pointers = await this.packageStore.getRemoteUrls(slug);
      const byBasename = new Map<string, { canonicalPage: number; sha256?: string }>();

      for (let pNum = 1; pNum <= pageCount; pNum++) {
        const ptr = pointers[String(pNum)];
        if (!ptr) continue;
        if (ptr.url) {
          byBasename.set(urlBasename(ptr.url), { canonicalPage: pNum, sha256: ptr.sha256 });
        }
        if (ptr.fallbackUrl) {
          byBasename.set(urlBasename(ptr.fallbackUrl), {
            canonicalPage: pNum,
            sha256: ptr.sha256,
          });
        }
      }

      await fs.rm(stagingDir, { recursive: true, force: true });
      await fs.mkdir(stagingDir, { recursive: true });

      const matchedPages = new Map<number, { ext: string; bytes: Uint8Array }>();

      for (const [entryName, data] of Object.entries(archiveEntries)) {
        if (controller.signal.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        if (!isSafeArchiveEntry(entryName)) continue;
        const base = path.posix.basename(entryName.replace(/\\/g, '/')).toLowerCase();
        const ext = path.posix.extname(base) || '.png';

        let targetPage: number | undefined;
        let expectedSha: string | undefined;

        const ptrMatch = byBasename.get(base);
        if (ptrMatch) {
          targetPage = ptrMatch.canonicalPage;
          expectedSha = ptrMatch.sha256;
        } else {
          // Fallback: direct canonical numbering e.g. 0001.png or 001.svg
          const numMatch = /(\d+)\.[a-z0-9]+$/i.exec(base);
          if (numMatch) {
            const num = Number(numMatch[1]);
            if (num >= 1 && num <= pageCount && !matchedPages.has(num)) {
              targetPage = num;
              expectedSha = pointers[String(num)]?.sha256;
            }
          }
        }

        if (!targetPage || matchedPages.has(targetPage)) continue;

        if (expectedSha) {
          const actualSha = crypto
            .createHash('sha256')
            .update(data)
            .digest('hex')
            .toLowerCase();
          if (actualSha !== expectedSha.toLowerCase()) {
            throw new Error(`فشل التحقق من سلامة الصفحة ${targetPage} (SHA-256 mismatch).`);
          }
        }

        matchedPages.set(targetPage, { ext, bytes: data });
      }

      if (matchedPages.size < pageCount) {
        throw new Error(
          `الأرشيف غير مكتمل: استُخرجت ${matchedPages.size} صفحة من أصل ${pageCount}.`
        );
      }

      this.emit({
        mushafId,
        slug,
        phase: 'verifying',
        receivedBytes,
        totalBytes: Math.max(contentLength, receivedBytes),
        extractedPages: 0,
        totalPages: pageCount,
        updatedAt: Date.now(),
      });

      let totalExtractedSize = 0;
      let writtenCount = 0;
      const stagedFiles: Array<{ fileName: string; stagedPath: string; finalPath: string }> = [];

      for (let pNum = 1; pNum <= pageCount; pNum++) {
        const entry = matchedPages.get(pNum);
        if (!entry) throw new Error(`الصفحة ${pNum} مفقودة في الأرشيف.`);
        const fileName = `${String(pNum).padStart(4, '0')}${entry.ext}`;
        const stagedPath = path.join(stagingDir, fileName);
        const finalPath = path.join(pagesDir, fileName);
        await fs.writeFile(stagedPath, entry.bytes);
        stagedFiles.push({ fileName, stagedPath, finalPath });
        totalExtractedSize += entry.bytes.byteLength;
        writtenCount++;

        if (writtenCount % 25 === 0 || writtenCount === pageCount) {
          this.emit({
            mushafId,
            slug,
            phase: 'extracting',
            receivedBytes,
            totalBytes: Math.max(contentLength, receivedBytes),
            extractedPages: writtenCount,
            totalPages: pageCount,
            updatedAt: Date.now(),
          });
        }
      }

      // Remove any old page files before moving staged files into place (keep remote-urls.json)
      await this.packageStore.deleteLocalPageFiles(slug);
      for (const f of stagedFiles) {
        await fs.rename(f.stagedPath, f.finalPath);
      }

      await fs.rm(stagingDir, { recursive: true, force: true }).catch(() => undefined);
      await fs.unlink(tmpZipPath).catch(() => undefined);
      await this.diskCache.deleteByPrefix(slug);

      const now = Date.now();
      await this.mushafRepo.update(mushafId, {
        localPagesStatus: 'complete',
        localPagesCount: pageCount,
        localPagesSizeBytes: totalExtractedSize,
        downloadedAt: now,
      });

      this.emit({
        mushafId,
        slug,
        phase: 'complete',
        receivedBytes,
        totalBytes: Math.max(contentLength, receivedBytes),
        extractedPages: pageCount,
        totalPages: pageCount,
        updatedAt: now,
      });
    } catch (err) {
      await fs.rm(stagingDir, { recursive: true, force: true }).catch(() => undefined);
      await fs.unlink(tmpZipPath).catch(() => undefined);

      const isAborted =
        controller.signal.aborted ||
        (err instanceof Error && err.name === 'AbortError');

      await this.mushafRepo
        .update(mushafId, {
          localPagesStatus: 'none',
          localPagesCount: 0,
          localPagesSizeBytes: 0,
          downloadedAt: null,
        })
        .catch(() => undefined);

      this.emit({
        mushafId,
        slug,
        phase: isAborted ? 'cancelled' : 'error',
        receivedBytes: this.jobs.get(mushafId)?.receivedBytes ?? 0,
        totalBytes: this.jobs.get(mushafId)?.totalBytes ?? expectedSize,
        extractedPages: 0,
        totalPages: pageCount,
        errorMessage: isAborted
          ? 'تم إلغاء التحميل.'
          : err instanceof Error
          ? err.message
          : 'فشل تحميل حزمة المصحف.',
        updatedAt: Date.now(),
      });
    } finally {
      this.abortControllers.delete(mushafId);
    }
  }

  async cancelDownload(mushafId: string): Promise<MushafDownloadProgress | null> {
    const controller = this.abortControllers.get(mushafId);
    if (controller) {
      controller.abort();
      const prev = this.jobs.get(mushafId);
      if (prev) {
        const cancelled: MushafDownloadProgress = {
          ...prev,
          phase: 'cancelled',
          errorMessage: 'تم إلغاء التحميل.',
          updatedAt: Date.now(),
        };
        this.emit(cancelled);
        return cancelled;
      }
    }
    return this.jobs.get(mushafId) ?? null;
  }

  async deleteDownloadedPages(mushafId: string): Promise<MushafRecordSnapshot> {
    const mushaf = await this.mushafRepo.findById(mushafId);
    if (!mushaf) throw new NotFoundError('Mushaf', mushafId);

    if (mushaf.pagesDelivery === 'local') {
      throw new ValidationError(
        'CANNOT_DELETE_LOCAL_MUSHAF_PAGES',
        'صفحات هذا المصحف مدمجة محلياً ولا تتوفر نسخة سحابية بديلة.'
      );
    }

    await this.cancelDownload(mushafId);
    const removedCount = await this.packageStore.deleteLocalPageFiles(mushaf.slug);
    await this.diskCache.deleteByPrefix(mushaf.slug);

    const updated = await this.mushafRepo.update(mushafId, {
      localPagesStatus: 'none',
      localPagesCount: 0,
      localPagesSizeBytes: 0,
      downloadedAt: null,
    });

    this.jobs.delete(mushafId);
    return {
      removedFiles: removedCount,
      localPagesStatus: updated?.localPagesStatus ?? 'none',
    };
  }

  async deleteMushaf(
    mushafId: string,
    options?: { forceCascade?: boolean }
  ): Promise<{ deleted: boolean; deletedDecksCount: number }> {
    const mushaf = await this.mushafRepo.findById(mushafId);
    if (!mushaf) throw new NotFoundError('Mushaf', mushafId);

    const dependentDecks = await this.deckRepo.findAll({ mushafId });
    if (dependentDecks.length > 0 && !options?.forceCascade) {
      throw new ValidationError(
        'MUSHAF_HAS_DEPENDENT_DECKS',
        `لا يمكن حذف هذا المصحف لأنه مرتبط بـ ${dependentDecks.length} ورد حفظ.`,
        {
          dependentDecks: dependentDecks.map((d) => ({ id: d.id, title: d.title })),
        }
      );
    }

    await this.cancelDownload(mushafId);

    for (const deck of dependentDecks) {
      await this.reviewRepo.deleteByDeckId(deck.id);
      await this.cardRepo.deleteByDeckId(deck.id);
      await this.deckRepo.delete(deck.id);
    }

    await this.bookmarkRepo.deleteByMushafId(mushafId);
    await this.diskCache.deleteByPrefix(mushaf.slug);
    await this.packageStore.deletePackage(mushaf.slug);
    const deleted = await this.mushafRepo.delete(mushafId);
    this.jobs.delete(mushafId);

    return { deleted, deletedDecksCount: dependentDecks.length };
  }
}

export interface MushafRecordSnapshot {
  removedFiles: number;
  localPagesStatus: string;
}
