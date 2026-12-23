import fs from 'fs/promises';
import path from 'path';
import { CanonicalMushafPageMask } from '@/domain/quran/mask-schema';
import { MushafZipManifest, RemotePagePointer } from '@/domain/quran/mushaf-manifest';
import { MushafAyahLocation } from '@/domain/quran/types';
import { MushafPageSummaryEntry, MushafPackageStore } from '@/domain/storage/provider';

export class FileSystemMushafPackageStore implements MushafPackageStore {
  private remoteUrlsCache = new Map<string, Record<string, RemotePagePointer>>();
  private surahAyahMapCache = new Map<string, Record<string, MushafAyahLocation['slices']>>();
  private pageSummaryCache = new Map<string, MushafPageSummaryEntry[]>();

  constructor(private readonly dataRoot: string = path.join(process.cwd(), 'data')) {}

  async getMask(slug: string, canonicalPage: number): Promise<CanonicalMushafPageMask> {
    const padded = String(canonicalPage).padStart(4, '0');
    const maskPath = path.join(this.dataRoot, 'mushafs', slug, 'svg_masks', `${padded}.json`);
    const maskJson = await fs.readFile(maskPath, 'utf8');
    return JSON.parse(maskJson) as CanonicalMushafPageMask;
  }

  async getPageSummary(slug: string): Promise<MushafPageSummaryEntry[]> {
    const cached = this.pageSummaryCache.get(slug);
    if (cached) return cached;

    const summaryPath = path.join(this.dataRoot, 'mushafs', slug, 'index', 'page-summary.json');
    const parsed = JSON.parse(await fs.readFile(summaryPath, 'utf8')) as MushafPageSummaryEntry[];
    this.pageSummaryCache.set(slug, parsed);
    return parsed;
  }

  async getSurahAyahMap(slug: string): Promise<Record<string, MushafAyahLocation['slices']>> {
    const cached = this.surahAyahMapCache.get(slug);
    if (cached) return cached;

    const indexPath = path.join(this.dataRoot, 'mushafs', slug, 'index', 'surah-ayah-map.json');
    const parsed = JSON.parse(await fs.readFile(indexPath, 'utf8')) as Record<
      string,
      MushafAyahLocation['slices']
    >;
    this.surahAyahMapCache.set(slug, parsed);
    return parsed;
  }

  async getRemoteUrls(slug: string): Promise<Record<string, RemotePagePointer>> {
    const cached = this.remoteUrlsCache.get(slug);
    if (cached) return cached;

    const remoteFile = path.join(this.dataRoot, 'mushafs', slug, 'pages', 'remote-urls.json');
    const parsed = JSON.parse(await fs.readFile(remoteFile, 'utf8')) as Record<
      string,
      RemotePagePointer
    >;
    this.remoteUrlsCache.set(slug, parsed);
    return parsed;
  }

  async readCoverImage(slug: string): Promise<Uint8Array | null> {
    const coverPath = path.join(this.dataRoot, 'mushafs', slug, 'cover.png');
    try {
      const buf = await fs.readFile(coverPath);
      return new Uint8Array(buf);
    } catch {
      return null;
    }
  }

  async resolveLocalPageFile(
    slug: string,
    canonicalPage: number
  ): Promise<{ filePath: string; contentType: string } | null> {
    const pagesDir = path.join(this.dataRoot, 'mushafs', slug, 'pages');
    const padded = String(canonicalPage).padStart(4, '0');
    for (const [ext, mime] of [
      ['.png', 'image/png'],
      ['.webp', 'image/webp'],
      ['.jpg', 'image/jpeg'],
      ['.svg', 'image/svg+xml'],
    ] as const) {
      const candidate = path.join(pagesDir, `${padded}${ext}`);
      try {
        await fs.access(candidate);
        return { filePath: candidate, contentType: mime };
      } catch {
        // try next extension
      }
    }
    return null;
  }

  async writePackage(params: {
    slug: string;
    manifest: MushafZipManifest;
    enrichedPages: CanonicalMushafPageMask[];
    surahAyahMap: Record<string, MushafAyahLocation['slices']>;
    pageSummaries: MushafPageSummaryEntry[];
    remotePointers?: Record<string, RemotePagePointer>;
    localPageFiles?: Array<{ canonicalPage: number; ext: string; bytes: Uint8Array }>;
    coverBytes?: Uint8Array;
  }): Promise<void> {
    const targetDir = path.join(this.dataRoot, 'mushafs', params.slug);
    const masksOutDir = path.join(targetDir, 'svg_masks');
    const pagesOutDir = path.join(targetDir, 'pages');
    const indexOutDir = path.join(targetDir, 'index');

    await fs.mkdir(masksOutDir, { recursive: true });
    await fs.mkdir(pagesOutDir, { recursive: true });
    await fs.mkdir(indexOutDir, { recursive: true });

    for (const page of params.enrichedPages) {
      const padded = String(page.canonical_page_number).padStart(4, '0');
      await fs.writeFile(path.join(masksOutDir, `${padded}.json`), JSON.stringify(page));
    }

    if (params.manifest.pagesDelivery === 'remote' && params.remotePointers) {
      await fs.writeFile(
        path.join(pagesOutDir, 'remote-urls.json'),
        JSON.stringify(params.remotePointers, null, 2)
      );
      this.remoteUrlsCache.set(params.slug, params.remotePointers);
    } else if (params.localPageFiles) {
      for (const file of params.localPageFiles) {
        const outFile = path.join(
          pagesOutDir,
          `${String(file.canonicalPage).padStart(4, '0')}${file.ext}`
        );
        await fs.writeFile(outFile, file.bytes);
      }
    }

    if (params.coverBytes) {
      await fs.writeFile(path.join(targetDir, 'cover.png'), params.coverBytes);
    }

    await fs.writeFile(
      path.join(targetDir, 'manifest.json'),
      JSON.stringify(params.manifest, null, 2)
    );
    await fs.writeFile(
      path.join(indexOutDir, 'surah-ayah-map.json'),
      JSON.stringify(params.surahAyahMap)
    );
    await fs.writeFile(
      path.join(indexOutDir, 'page-summary.json'),
      JSON.stringify(params.pageSummaries)
    );

    this.surahAyahMapCache.set(params.slug, params.surahAyahMap);
    this.pageSummaryCache.set(params.slug, params.pageSummaries);
  }
}
