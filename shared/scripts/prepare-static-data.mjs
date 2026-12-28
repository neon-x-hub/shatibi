import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { zipSync, strToU8 } from 'fflate';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(SCRIPT_DIR, '..', '..', 'apps', 'web');
const THUMUN_REPO = 'C:\\Users\\ASUS\\Desktop\\prog\\warsh-thumun-ayah-mapping\\data';
const CONFSCORE_REPO = 'C:\\Users\\ASUS\\Desktop\\prog\\quran-confscore';
const SHATHILI_MASKS_DIR = 'C:\\Users\\ASUS\\Desktop\\prog\\shathili-mushaf\\output\\pages';

async function main() {
  const catalogDir = path.join(ROOT, 'data', 'static', 'quran-catalog');
  const mutashabihatDir = path.join(ROOT, 'data', 'static', 'mutashabihat');
  const seedsDir = path.join(ROOT, 'data', 'static', 'seeds');

  await fs.mkdir(catalogDir, { recursive: true });
  await fs.mkdir(mutashabihatDir, { recursive: true });
  await fs.mkdir(seedsDir, { recursive: true });

  console.log('[1/4] Copying Warsh 480-Thumun & Hizb catalogs...');
  for (const file of ['warsh_thumuns.json', 'ayah_to_thumun.json', 'hizbs_summary.json']) {
    await fs.copyFile(path.join(THUMUN_REPO, file), path.join(catalogDir, file));
  }

  console.log('[2/4] Copying Kufi 6,236 Quran text...');
  await fs.copyFile(
    path.join(CONFSCORE_REPO, 'data', 'quran.json'),
    path.join(catalogDir, 'quran_kufi.json')
  );

  console.log('[3/4] Partitioning quran-confscore into 114 per-Surah JSON files...');
  const rawScoresText = await fs.readFile(
    path.join(CONFSCORE_REPO, 'dist', 'quran_confusability_scores.json'),
    'utf8'
  );
  const rawScores = JSON.parse(rawScoresText);
  const bySurah = new Map();
  for (const entry of rawScores) {
    const s = entry.surah;
    if (!bySurah.has(s)) bySurah.set(s, {});
    bySurah.get(s)[String(entry.ayah_number)] = {
      score: Math.round(entry.final_score * 10) / 10,
      competitors: (entry.top_competitors || []).map((c) => ({
        id: c.competitor_ayah_id,
        sim: Math.round(c.similarity_score * 10) / 10,
        ngrams: c.shared_ngrams || [],
      })),
    };
  }
  for (let s = 1; s <= 114; s++) {
    const outPath = path.join(mutashabihatDir, `surah_${String(s).padStart(3, '0')}.json`);
    await fs.writeFile(outPath, JSON.stringify(bySurah.get(s) || {}));
  }

  console.log('[4/4] Building canonical seed archive: mushaf-ashathili-warsh.zip...');
  const zipEntries = {};

  const manifest = {
    schemaVersion: '1.0',
    slug: 'mushaf-ashathili-warsh',
    title: 'مصحف الشاذلي',
    titleEn: 'Mushaf Ashathili (Algeria Edition)',
    description:
      'المصحف الجزائري التاريخي برواية ورش عن نافع من طريق الأزرق، بالعدّ الكوفي (٦٠٦ صفحات موحدة القياس ١٤٨٨×٢٢٠٧).',
    attribution: {
      calligrapher: 'د. محمد بن سعيد شريفي',
      publisher: 'الشركة الوطنية للنشر والتوزيع - الجزائر',
      yearPublished: '1984 / 1404 هـ',
      sourceUrl: 'https://github.com/neon-x-hub/mushaf-shathili',
    },
    riwayah: 'warsh_azraq',
    numberingScheme: 'kufi',
    pageCount: 606,
    standardLinesPerPage: 15,
    defaultDimensions: { width: 1488, height: 2207 },
    pagesDelivery: 'remote',
    release: {
      url: 'https://github.com/neon-x-hub/mushaf-shathili/releases/download/v1.0.0/Mushaf-Ashathili-pngs.zip',
      size: 51667272,
    },
    spreadParity: 'odd_right_even_left',
    isPageAyahAligned: true,
  };

  zipEntries['metadata.json'] = strToU8(JSON.stringify(manifest, null, 2));

  const coverPath = path.join(ROOT, 'public', 'brand', 'shathili_cover.png');
  try {
    const coverBuf = await fs.readFile(coverPath);
    zipEntries['cover.png'] = new Uint8Array(coverBuf);
  } catch {
    // optional cover
  }

  const maskFiles = (await fs.readdir(SHATHILI_MASKS_DIR))
    .filter((f) => f.endsWith('.json'))
    .sort();

  if (maskFiles.length !== 606) {
    throw new Error(`Expected 606 mask files in ${SHATHILI_MASKS_DIR}, found ${maskFiles.length}`);
  }

  for (let i = 0; i < 606; i++) {
    const canonicalPage = i + 1;
    const scanFileNumber = canonicalPage + 3; // page 1 -> page0004.png .. page 606 -> page0609.png
    const pointer = {
      url: `https://raw.githubusercontent.com/neon-x-hub/mushaf-shathili/main/pngs/page${String(
        scanFileNumber
      ).padStart(4, '0')}.png`,
      width: 1488,
      height: 2207,
    };
    zipEntries[`pages/${String(canonicalPage).padStart(4, '0')}.json`] = strToU8(
      JSON.stringify(pointer)
    );

    const maskContent = await fs.readFile(path.join(SHATHILI_MASKS_DIR, maskFiles[i]));
    zipEntries[`svg_masks/${maskFiles[i]}`] = new Uint8Array(maskContent);
  }

  const zipped = zipSync(zipEntries, { level: 6 });
  const seedZipPath = path.join(seedsDir, 'mushaf-ashathili-warsh.zip');
  await fs.writeFile(seedZipPath, zipped);

  console.log(
    `Done! Seed ZIP written (${(zipped.byteLength / (1024 * 1024)).toFixed(2)} MB): ${seedZipPath}`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
