import path from 'path';
import { unzipSync, strFromU8 } from 'fflate';
import { ValidationError } from '@/domain/common/errors';
import {
  migrateMushafManifest,
  migrateRawPageMask,
  migrateRemotePagePointer,
} from '@/domain/common/schema-pipeline';
import { MushafRecord } from '@/domain/deck/entities';
import { RawMushafPageMask } from '@/domain/quran/mask-schema';
import { MushafZipManifest, RemotePagePointer } from '@/domain/quran/mushaf-manifest';
import { MushafMaskValidationReport, MushafMaskValidator } from '@/domain/quran/mask-validator';
import { MushafAyahLocation } from '@/domain/quran/types';
import { MushafRepository } from '@/domain/repositories';
import { MushafPackageStore } from '@/domain/storage/provider';
import { FileSystemMushafPackageStore } from './fs-package-store';

const IGNORED_NAMES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini']);

function isSafeArchivePath(entryPath: string): boolean {
  if (!entryPath || entryPath.startsWith('/') || entryPath.startsWith('\\')) return false;
  const normalized = entryPath.replace(/\\/g, '/');
  if (normalized.split('/').some((part) => part === '..')) return false;
  return true;
}

function shouldIgnoreEntry(entryPath: string): boolean {
  const normalized = entryPath.replace(/\\/g, '/');
  if (normalized.startsWith('__MACOSX/')) return true;
  if (normalized.endsWith('/')) return true;
  const base = path.posix.basename(normalized).toLowerCase();
  return base.startsWith('._') || IGNORED_NAMES.has(base);
}

function asciiSort(a: string, b: string): number {
  const baseA = path.posix.basename(a);
  const baseB = path.posix.basename(b);
  return baseA < baseB ? -1 : baseA > baseB ? 1 : 0;
}

export interface ImportMushafOverrides {
  title?: string;
  description?: string;
  coverBytes?: Uint8Array;
}

export class ZipMushafPackageImporter {
  private readonly packageStore: MushafPackageStore;

  constructor(
    private readonly maskValidator: MushafMaskValidator,
    private readonly mushafRepo: MushafRepository,
    private readonly dataRoot: string = path.join(process.cwd(), 'data'),
    packageStore?: MushafPackageStore
  ) {
    this.packageStore = packageStore ?? new FileSystemMushafPackageStore(this.dataRoot);
  }

  async importZipBuffer(
    zipBytes: Uint8Array,
    overrides?: ImportMushafOverrides
  ): Promise<{
    mushaf: MushafRecord;
    validation: MushafMaskValidationReport;
  }> {
    let entries: Record<string, Uint8Array>;
    try {
      entries = unzipSync(zipBytes);
    } catch (err) {
      throw new ValidationError(
        'INVALID_ZIP_ARCHIVE',
        `تعذّر فكّ ضغط ملف المصحف (.zip): ${(err as Error).message}`
      );
    }

    const allKeys = Object.keys(entries);
    for (const k of allKeys) {
      if (!isSafeArchivePath(k)) {
        throw new ValidationError(
          'ZIP_PATH_TRAVERSAL_ERROR',
          `مسار غير آمن داخل الأرشيف: ${k}`
        );
      }
    }

    // Support archives packed either at root (`metadata.json`) or inside a single top-level folder (`my-mushaf/metadata.json`)
    const usableKeys = allKeys.filter((k) => !shouldIgnoreEntry(k));
    let prefix = '';
    if (!entries['metadata.json']) {
      const metaKey = usableKeys.find((k) => k.replace(/\\/g, '/').endsWith('/metadata.json'));
      if (metaKey) {
        prefix = metaKey.replace(/\\/g, '/').slice(0, -'metadata.json'.length);
      }
    }

    const metaBytes = entries[`${prefix}metadata.json`];
    if (!metaBytes) {
      throw new ValidationError(
        'MISSING_MANIFEST',
        'ملف metadata.json مفقود في جذر أرشيف المصحف.'
      );
    }

    let rawManifest: unknown;
    try {
      rawManifest = JSON.parse(strFromU8(metaBytes));
    } catch {
      throw new ValidationError('INVALID_MANIFEST_JSON', 'ملف metadata.json لا يحتوي على JSON صالح.');
    }
    const manifest: MushafZipManifest = migrateMushafManifest(rawManifest);

    if (
      !manifest.slug ||
      !/^[a-z0-9][a-z0-9-_]{1,62}$/i.test(manifest.slug) ||
      !manifest.title ||
      !manifest.riwayah ||
      !manifest.numberingScheme ||
      !Number.isInteger(manifest.pageCount) ||
      manifest.pageCount < 1
    ) {
      throw new ValidationError(
        'INVALID_MANIFEST_FIELDS',
        'حقول metadata.json الأساسية (slug, title, riwayah, numberingScheme, pageCount) غير مكتملة أو غير صالحة.'
      );
    }

    const existing = await this.mushafRepo.findBySlug(manifest.slug);
    if (existing) {
      throw new ValidationError(
        'DUPLICATE_MUSHAF_SLUG',
        `يوجد مصحف مسجّل مسبقاً بالمعرّف "${manifest.slug}".`
      );
    }

    const pagesPrefix = `${prefix}pages/`;
    const masksPrefix = `${prefix}svg_masks/`;

    const pageKeys = usableKeys
      .map((k) => k.replace(/\\/g, '/'))
      .filter((k) => k.startsWith(pagesPrefix) && !k.slice(pagesPrefix.length).includes('/'))
      .sort(asciiSort);

    const maskKeys = usableKeys
      .map((k) => k.replace(/\\/g, '/'))
      .filter(
        (k) =>
          k.startsWith(masksPrefix) &&
          !k.slice(masksPrefix.length).includes('/') &&
          k.toLowerCase().endsWith('.json')
      )
      .sort(asciiSort);

    if (pageKeys.length !== manifest.pageCount || maskKeys.length !== manifest.pageCount) {
      throw new ValidationError(
        'PAGE_MASK_COUNT_MISMATCH',
        `عدم تطابق عدد الملفات: metadata.pageCount=${manifest.pageCount}, pages/=${pageKeys.length}, svg_masks/=${maskKeys.length}.`
      );
    }

    // Parse & validate page descriptors (`local` images vs `remote` JSON pointers)
    const remotePointers: Record<string, RemotePagePointer> = {};
    if (manifest.pagesDelivery === 'remote') {
      for (let i = 0; i < pageKeys.length; i++) {
        const key = pageKeys[i];
        if (!key.toLowerCase().endsWith('.json')) {
          throw new ValidationError(
            'INVALID_REMOTE_PAGE_POINTER',
            `وضع الاستضافة السحابية (remote) يتطلب ملفات .json داخل pages/، وُجد: ${key}`
          );
        }
        let ptr: RemotePagePointer;
        try {
          ptr = migrateRemotePagePointer(JSON.parse(strFromU8(entries[key])), key);
        } catch (err) {
          if (err instanceof ValidationError) throw err;
          throw new ValidationError('INVALID_REMOTE_PAGE_POINTER', `ملف JSON غير صالح: ${key}`);
        }
        if (!ptr.url || !/^https?:\/\//i.test(ptr.url)) {
          throw new ValidationError(
            'INVALID_REMOTE_URL',
            `رابط الصفحة غير صالح في الملف ${key}: ${ptr.url}`
          );
        }
        remotePointers[String(i + 1)] = ptr;
      }
    } else if (manifest.pagesDelivery === 'local') {
      for (const key of pageKeys) {
        const lower = key.toLowerCase();
        if (!lower.endsWith('.png') && !lower.endsWith('.webp') && !lower.endsWith('.jpg')) {
          throw new ValidationError(
            'INVALID_LOCAL_PAGE_IMAGE',
            `وضع الصفحات المحلية (local) يتطلب صور (.png/.webp)، وُجد: ${key}`
          );
        }
      }
    } else {
      throw new ValidationError(
        'INVALID_DELIVERY_MODE',
        `قيمة pagesDelivery غير مدعومة: ${String(manifest.pagesDelivery)}`
      );
    }

    // Parse raw SVG masks through backward-compatible schema normalizer
    const rawPages: RawMushafPageMask[] = [];
    for (let i = 0; i < maskKeys.length; i++) {
      const key = maskKeys[i];
      try {
        rawPages.push(migrateRawPageMask(JSON.parse(strFromU8(entries[key])), key));
      } catch (err) {
        if (err instanceof ValidationError) throw err;
        throw new ValidationError('INVALID_MASK_JSON', `ملف القناع غير صالح: ${key}`);
      }
    }

    // Run 6-stage canonical validation & Surah/Ayah enrichment
    const { report, enrichedPages } = this.maskValidator.validateAndEnrich(manifest, rawPages);
    if (!report.valid) {
      throw new ValidationError(
        'MUSHAF_MASK_VALIDATION_FAILED',
        `فشل التحقق من مطابقة أقنعة الآيات للعدّ (${manifest.numberingScheme}).`,
        report
      );
    }

    // Persist extracted canonical package via MushafPackageStore
    const surahAyahMap: Record<string, MushafAyahLocation['slices']> = {};
    const pageSummaries: Array<{
      canonicalPage: number;
      surahs: number[];
      firstAyahKey: string | null;
      lastAyahKey: string | null;
      ayahsCount: number;
      hasThumun: boolean;
    }> = [];

    for (let i = 0; i < enrichedPages.length; i++) {
      const p = enrichedPages[i];
      const surahsOnPage = new Set<number>();
      for (const a of p.ayahs) {
        surahsOnPage.add(a.surah_number);
        const key = `${a.surah_number}:${a.ayah_number}`;
        if (!surahAyahMap[key]) surahAyahMap[key] = [];
        surahAyahMap[key].push({
          canonicalPage: p.canonical_page_number,
          ayahIndexOnPage: a.ayah_index,
          lineLengthUnits: a.line_length_units,
          hasThumunMarker: Boolean(a.has_thumun),
        });
      }

      pageSummaries.push({
        canonicalPage: p.canonical_page_number,
        surahs: Array.from(surahsOnPage),
        firstAyahKey: p.ayahs[0]?.ayah_key ?? null,
        lastAyahKey: p.ayahs[p.ayahs.length - 1]?.ayah_key ?? null,
        ayahsCount: p.ayahs.length,
        hasThumun: (p.thumun_count ?? 0) > 0,
      });
    }

    const localPageFiles =
      manifest.pagesDelivery === 'local'
        ? pageKeys.map((k, i) => ({
            canonicalPage: i + 1,
            ext: path.posix.extname(k).toLowerCase() || '.png',
            bytes: entries[k],
          }))
        : undefined;

    // Cover image handling
    const coverEntryKey = usableKeys.find((k) => {
      const norm = k.replace(/\\/g, '/');
      return (
        norm === `${prefix}cover.png` ||
        norm === `${prefix}cover.webp` ||
        norm === `${prefix}cover.jpg`
      );
    });
    const coverBytes = overrides?.coverBytes ?? (coverEntryKey ? entries[coverEntryKey] : undefined);
    const hasCoverImage = Boolean(coverBytes);

    const finalManifest: MushafZipManifest = {
      ...manifest,
      title: overrides?.title?.trim() || manifest.title,
      description: overrides?.description?.trim() || manifest.description,
    };

    await this.packageStore.writePackage({
      slug: finalManifest.slug,
      manifest: finalManifest,
      enrichedPages,
      surahAyahMap,
      pageSummaries,
      remotePointers: manifest.pagesDelivery === 'remote' ? remotePointers : undefined,
      localPageFiles,
      coverBytes,
    });

    const localPagesSizeBytes =
      localPageFiles?.reduce((sum, f) => sum + f.bytes.byteLength, 0) ?? 0;

    const record = await this.mushafRepo.create({
      slug: finalManifest.slug,
      schemaVersion: finalManifest.schemaVersion,
      title: finalManifest.title,
      titleEn: finalManifest.titleEn,
      description: finalManifest.description,
      attribution: finalManifest.attribution,
      riwayah: finalManifest.riwayah,
      numberingScheme: finalManifest.numberingScheme,
      pageCount: finalManifest.pageCount,
      standardLinesPerPage: finalManifest.standardLinesPerPage,
      defaultDimensions: finalManifest.defaultDimensions,
      pagesDelivery: finalManifest.pagesDelivery,
      release: finalManifest.release,
      localPagesStatus: finalManifest.pagesDelivery === 'local' ? 'complete' : 'none',
      localPagesCount: finalManifest.pagesDelivery === 'local' ? finalManifest.pageCount : 0,
      localPagesSizeBytes,
      downloadedAt: finalManifest.pagesDelivery === 'local' ? Date.now() : null,
      spreadParity: finalManifest.spreadParity ?? 'odd_right_even_left',
      isPageAyahAligned: finalManifest.isPageAyahAligned ?? true,
      hasCoverImage,
    });

    return { mushaf: record, validation: report };
  }
}
