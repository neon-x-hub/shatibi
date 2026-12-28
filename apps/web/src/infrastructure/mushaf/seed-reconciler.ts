import fs from 'fs/promises';
import path from 'path';
import { unzipSync, strFromU8 } from 'fflate';
import {
  migrateMushafManifest,
  migrateRemotePagePointer,
} from '@/domain/common/schema-pipeline';
import { RemotePagePointer } from '@/domain/quran/mushaf-manifest';
import { MushafRepository } from '@/domain/repositories';
import { MushafPackageStore } from '@/domain/storage/provider';

function sameRelease(
  a?: { url: string; size: number },
  b?: { url: string; size: number }
): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.url === b.url && a.size === b.size;
}

/**
 * Reconciles metadata (`release`, `schemaVersion`, `description`, `attribution`),
 * remote page pointers (`sha256`, `fallbackUrl`), and missing covers for already-imported
 * built-in Mushafs without touching `svg_masks/`, user decks, bookmarks, or downloaded pages.
 */
export async function reconcileBuiltInSeedMetadata(params: {
  seedsDir: string;
  mushafRepo: MushafRepository;
  packageStore: MushafPackageStore;
}): Promise<number> {
  const existing = await params.mushafRepo.findAll();
  if (existing.length === 0) return 0;

  const bySlug = new Map(existing.map((m) => [m.slug, m]));
  let seedFiles: string[];
  try {
    seedFiles = (await fs.readdir(params.seedsDir)).filter((f) =>
      f.toLowerCase().endsWith('.zip')
    );
  } catch {
    return 0;
  }

  let reconciledCount = 0;

  for (const file of seedFiles) {
    try {
      const zipBytes = new Uint8Array(await fs.readFile(path.join(params.seedsDir, file)));
      const entries = unzipSync(zipBytes);
      const metaBytes = entries['metadata.json'];
      if (!metaBytes) continue;

      const seedManifest = migrateMushafManifest(JSON.parse(strFromU8(metaBytes)));
      const existingMushaf = bySlug.get(seedManifest.slug);
      if (!existingMushaf) continue;

      const storedManifest = await params.packageStore.getManifest(existingMushaf.slug);
      const needsManifestSync =
        !storedManifest ||
        !sameRelease(storedManifest.release, seedManifest.release) ||
        storedManifest.schemaVersion !== seedManifest.schemaVersion;

      const needsRecordSync =
        !sameRelease(existingMushaf.release, seedManifest.release) ||
        existingMushaf.schemaVersion !== seedManifest.schemaVersion;

      // Sync remote pointers if sha256 or fallbackUrl was added/updated in seed
      let updatedPointers: Record<string, RemotePagePointer> | undefined;
      if (seedManifest.pagesDelivery === 'remote') {
        const seedPointers: Record<string, RemotePagePointer> = {};
        for (let page = 1; page <= seedManifest.pageCount; page++) {
          const pageKey = `pages/${String(page).padStart(4, '0')}.json`;
          if (!entries[pageKey]) continue;
          seedPointers[String(page)] = migrateRemotePagePointer(
            JSON.parse(strFromU8(entries[pageKey])),
            pageKey
          );
        }

        let currentPointers: Record<string, RemotePagePointer> = {};
        try {
          currentPointers = await params.packageStore.getRemoteUrls(existingMushaf.slug);
        } catch {
          currentPointers = {};
        }

        const firstSeed = seedPointers['1'];
        const firstCurr = currentPointers['1'];
        const pointersDiffer =
          Object.keys(seedPointers).length === seedManifest.pageCount &&
          (!firstCurr ||
            firstCurr.url !== firstSeed?.url ||
            firstCurr.fallbackUrl !== firstSeed?.fallbackUrl ||
            firstCurr.sha256 !== firstSeed?.sha256);

        if (pointersDiffer) {
          updatedPointers = seedPointers;
        }
      }

      // Backfill cover if missing
      let coverBytes: Uint8Array | undefined;
      const currentCover = await params.packageStore.readCoverImage(existingMushaf.slug);
      if (!currentCover || currentCover.byteLength === 0) {
        const coverEntry =
          entries['cover.png'] ?? entries['cover.webp'] ?? entries['cover.jpg'];
        if (coverEntry) {
          coverBytes = coverEntry;
        }
      }

      if (needsManifestSync || updatedPointers || coverBytes) {
        await params.packageStore.updateManifestAndPointers({
          slug: existingMushaf.slug,
          manifest: seedManifest,
          remotePointers: updatedPointers,
          coverBytes,
        });
      }

      // Also reconcile localPagesCount/Size if files exist on disk without DB tracking
      const localFiles = await params.packageStore.listLocalPageFiles(existingMushaf.slug);
      const localCount = localFiles.length;
      const localBytes = localFiles.reduce((acc, f) => acc + f.sizeBytes, 0);
      const nextStatus =
        localCount >= existingMushaf.pageCount
          ? 'complete'
          : existingMushaf.pagesDelivery === 'local'
          ? 'complete'
          : 'none';

      if (
        needsRecordSync ||
        (coverBytes && !existingMushaf.hasCoverImage) ||
        existingMushaf.localPagesStatus !== nextStatus ||
        existingMushaf.localPagesCount !== localCount
      ) {
        await params.mushafRepo.update(existingMushaf.id, {
          schemaVersion: seedManifest.schemaVersion,
          release: seedManifest.release,
          description: seedManifest.description ?? existingMushaf.description,
          attribution: seedManifest.attribution ?? existingMushaf.attribution,
          hasCoverImage: existingMushaf.hasCoverImage || Boolean(coverBytes),
          localPagesStatus: nextStatus,
          localPagesCount: localCount,
          localPagesSizeBytes: localBytes,
        });
        reconciledCount++;
      }
    } catch (err) {
      console.warn(`[shatibi] Seed metadata reconciliation skipped for "${file}":`, err);
    }
  }

  return reconciledCount;
}
