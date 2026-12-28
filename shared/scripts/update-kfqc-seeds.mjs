import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const SHATIBI_ROOT = path.resolve(SCRIPT_DIR, '..', '..');
const require = createRequire(path.join(SHATIBI_ROOT, 'apps', 'web', 'package.json'));
const { unzipSync, zipSync, strFromU8, strToU8 } = require('fflate');

const DEFAULT_DIST_DIR = path.resolve(SHATIBI_ROOT, '..', 'kfqc-svg-optimised', 'dist');
const RELEASE_TAG = 'v1.0.0';

const KFQC_TARGETS = [
  { id: 'hafs', repoName: 'hafs-kfqc-svg', zipName: 'hafs-kfqc-mushaf.zip', inSeeds: true },
  { id: 'warsh', repoName: 'warsh-kfqc-svg', zipName: 'warsh-kfqc-mushaf.zip', inSeeds: true },
  { id: 'qalon', repoName: 'qalon-kfqc-svg', zipName: 'qalon-kfqc-mushaf.zip', inSeeds: true },
  { id: 'shubah', repoName: 'shubah-kfqc-svg', zipName: 'shubah-kfqc-mushaf.zip', inSeeds: true },
  { id: 'douri', repoName: 'douri-kfqc-svg', zipName: 'douri-kfqc-mushaf.zip', inSeeds: false },
];

function parseDistDir(argv = process.argv.slice(2)) {
  const idx = argv.indexOf('--dist-dir');
  if (idx !== -1 && argv[idx + 1]) {
    return path.resolve(argv[idx + 1]);
  }
  return DEFAULT_DIST_DIR;
}

async function updateZip(target, distDir) {
  const manifestPath = path.join(distDir, target.repoName, 'manifest.json');
  const distManifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));

  const webSeedPath = path.join(SHATIBI_ROOT, 'apps', 'web', 'data', 'static', 'seeds', target.zipName);
  const mobileSeedPath = path.join(SHATIBI_ROOT, 'apps', 'mobile', 'assets', 'data', 'seeds', target.zipName);
  const assetZipPath = path.join(SHATIBI_ROOT, 'assets', 'mushaf-zips', target.zipName);

  const sourceZipPath = target.inSeeds ? webSeedPath : assetZipPath;
  const entries = unzipSync(new Uint8Array(await fs.readFile(sourceZipPath)));

  const metadata = JSON.parse(strFromU8(entries['metadata.json']));
  delete metadata.releaseZipUrl;
  const archiveName = `${target.repoName}-${RELEASE_TAG}.zip`;
  const releaseUrl = `https://github.com/${distManifest.maintainer}/${target.repoName}/releases/download/${RELEASE_TAG}/${archiveName}`;
  const releaseArchivePath = path.resolve(distDir, '..', '.releases', archiveName);
  const releaseStat = await fs.stat(releaseArchivePath);

  const updatedMetadata = {
    ...metadata,
    release: {
      url: releaseUrl,
      size: releaseStat.size,
    },
  };
  entries['metadata.json'] = strToU8(JSON.stringify(updatedMetadata, null, 2));

  const pageByNumber = new Map(distManifest.pages.map((p) => [p.number, p]));
  if (pageByNumber.size !== metadata.pageCount) {
    throw new Error(
      `[${target.id}] Page count mismatch: zip has ${metadata.pageCount}, dist manifest has ${pageByNumber.size}`
    );
  }

  for (let pageNum = 1; pageNum <= metadata.pageCount; pageNum++) {
    const pageKey = `pages/${String(pageNum).padStart(4, '0')}.json`;
    const existingPtr = entries[pageKey] ? JSON.parse(strFromU8(entries[pageKey])) : {};
    const distPage = pageByNumber.get(pageNum);
    if (!distPage) {
      throw new Error(`[${target.id}] Missing page ${pageNum} in ${manifestPath}`);
    }

    const fileName = distPage.file.replace(/^pages\//, '');
    const updatedPtr = {
      url: `${distManifest.pages_base_url}${fileName}`,
      fallbackUrl: `${distManifest.fallback_base_url}${fileName}`,
      width: existingPtr.width ?? metadata.defaultDimensions?.width ?? 1380,
      height: existingPtr.height ?? metadata.defaultDimensions?.height ?? 2200,
      sha256: distPage.sha256,
    };
    entries[pageKey] = strToU8(JSON.stringify(updatedPtr));
  }

  const rebuilt = zipSync(entries, { level: 6 });

  const destinations = target.inSeeds
    ? [webSeedPath, mobileSeedPath, assetZipPath]
    : [assetZipPath];

  for (const dest of destinations) {
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, rebuilt);
  }

  console.log(
    `[${target.id}] Updated ${target.zipName} (${(rebuilt.byteLength / (1024 * 1024)).toFixed(2)} MB) -> ${destinations.length} location(s); release=${releaseUrl} (${releaseStat.size} bytes)`
  );
}

async function main() {
  const distDir = parseDistDir();
  console.log(`Reading optimized Mushaf manifests from: ${distDir}`);
  for (const target of KFQC_TARGETS) {
    await updateZip(target, distDir);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
