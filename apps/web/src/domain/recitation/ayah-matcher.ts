import { AyahPortion } from '@/domain/quran/types';
import { TajweedModelRiwayah } from './tajweed-model';

const FATHA = '\u064e';
const DAMMA = '\u064f';
const KASRA = '\u0650';
const FATHATAN = '\u064b';
const DAMMATAN = '\u064c';
const KASRATAN = '\u064d';
const SHADDA = '\u0651';
const SUKUN = '\u0652';
const KUFIC_SUKUN = '\u06e1'; // ۡ (Uthmani small high dotless head of khah)
const DAGGER_ALIF = '\u0670'; // ٰ
const MADDA = '\u0653'; // ٓ
const WASL = '\u0671'; // ٱ
const SILENT_ROUND = '\u06df'; // ۟
const SILENT_RECT = '\u06e0'; // ۠
const LOW_MEEM = '\u06ed'; // ۭ
const SMALL_MEEM = '\u06e2'; // ۢ
const SMALL_WAW = '\u06e5'; // ۥ
const SMALL_YAA_SILA = '\u06e6'; // ۦ
const SMALL_YAA = '\u06e7'; // ۧ
const SMALL_NOON = '\u06e8'; // ۨ

const SUN_LETTERS = new Set('تثدذرزسشصضطظلن'.split(''));
const HARAKAT_SET = new Set([FATHA, DAMMA, KASRA]);
const TANWEEN_SET = new Set([FATHATAN, DAMMATAN, KASRATAN]);
const SUKUN_SET = new Set([SUKUN, KUFIC_SUKUN]);

// Muqatta'at openings: tajweed-v2 hears their spoken Arabic letter names (ألف لام ميم...), not raw letters.
const MUQATTAAT_DISASSEMBLY: Record<string, string> = {
  'الم': 'الف لام ميم',
  'المص': 'الف لام ميم صاد',
  'الر': 'الف لام را',
  'المر': 'الف لام ميم را',
  'كهيعص': 'كاف ها يا عين صاد',
  'طه': 'طا ها',
  'طسم': 'طا سين ميم',
  'طس': 'طا سين',
  'يس': 'يا سين',
  'ص': 'صاد',
  'حم': 'حا ميم',
  'عسق': 'عين سين قاف',
  'ق': 'قاف',
  'ن': 'نون',
};

const QURAN_ANNOTATION_MARKS = /[\u0610-\u061a\u06d6-\u06dc\u06de\u06e3\u06e4\u06e9-\u06ec\u0640\ufd3e\ufd3f]/g;

/** Collapses adjacent identical characters (e.g. "اااا" -> "ا", "ننن" -> "ن"). */
function collapseRepeats(input: string): string {
  let out = '';
  let prev = '';
  for (const ch of input) {
    if (ch !== prev) {
      out += ch;
      prev = ch;
    }
  }
  return out;
}

/**
 * Converts `Hisnlabs/tajweed-v2` QPS output (which uses `ۥ`, `ۦ`, `ں`, `۾`, `ڇ`, `ٲ`, `ـ`, harakat, etc.)
 * into a clean collapsed consonant + long-vowel Arabic phonetic skeleton for whole-Ayah comparison.
 */
export function normalizeQpsOutputToSkeleton(qpsHeard: string): string {
  let out = '';
  for (const ch of qpsHeard) {
    // Strip short vowels, qalqalah marker, sakt, imala, mokhtalasa
    if (
      ch === 'َ' ||
      ch === 'ُ' ||
      ch === 'ِ' ||
      ch === '۪' ||
      ch === 'ڇ' ||
      ch === 'ۜ' ||
      ch === 'ؙ' ||
      ch === ' '
    ) {
      continue;
    }
    if (ch === 'ۥ') out += 'و';
    else if (ch === 'ۦ') out += 'ي';
    else if (ch === 'ـ') out += 'ا'; // alif momala (e.g. majreeha)
    else if (ch === 'ٲ') out += 'ء'; // hamza mosahala
    else if (ch === 'ں') out += 'ن'; // noon mokhfah
    else if (ch === '۾') out += 'م'; // meem mokhfah / iqlab
    else out += ch;
  }
  return collapseRepeats(out);
}

function stripDiacriticsForMatch(s: string): string {
  return s
    .replace(QURAN_ANNOTATION_MARKS, '')
    .replace(/[\u064b-\u065f\u0670\u06df-\u06ed]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts the concealed portion (`first_part` or `second_part`) of a mid-ayah Thumun split
 * using the boundary snippet from `warsh_thumuns.json` when available.
 */
export function extractAyahPortionText(params: {
  fullTextAr: string;
  portion: AyahPortion;
  boundarySnippetAr?: string | null;
}): string {
  const { fullTextAr, portion, boundarySnippetAr } = params;
  if (portion === 'full') return fullTextAr;

  const fullWords = fullTextAr.trim().split(/\s+/);
  if (fullWords.length <= 2) return fullTextAr;

  if (boundarySnippetAr) {
    const snipWords = stripDiacriticsForMatch(boundarySnippetAr).split(' ').filter(Boolean);
    const normFullWords = fullWords.map(stripDiacriticsForMatch);

    if (snipWords.length > 0) {
      const targetKey = snipWords[0];
      for (let i = 0; i <= normFullWords.length - snipWords.length; i++) {
        if (normFullWords[i] !== targetKey) continue;
        let allMatch = true;
        for (let k = 1; k < snipWords.length; k++) {
          if (normFullWords[i + k] !== snipWords[k]) {
            allMatch = false;
            break;
          }
        }
        if (allMatch) {
          if (portion === 'first_part') {
            return fullWords.slice(0, i + snipWords.length).join(' ');
          }
          return fullWords.slice(i).join(' ');
        }
      }
    }
  }

  // Fallback proportional split if snippet didn't match verbatim
  const mid = Math.ceil(fullWords.length / 2);
  return portion === 'first_part'
    ? fullWords.slice(0, mid).join(' ')
    : fullWords.slice(Math.max(0, mid - 1)).join(' ');
}

function expandMuqattaatWord(rawWord: string): string | null {
  const plain = rawWord
    .replace(QURAN_ANNOTATION_MARKS, '')
    .replace(/[\u064b-\u065f\u0670\u06df-\u06ed]/g, '')
    .replace(/ٱ/g, 'ا');
  return MUQATTAAT_DISASSEMBLY[plain] ?? null;
}

/**
 * Converts an Uthmani Arabic Ayah string into a collapsed phonetic skeleton compatible
 * with `normalizeQpsOutputToSkeleton()`, accounting for Hafs vs Warsh features.
 */
export function arabicAyahToSkeleton(
  textAr: string,
  riwayah: TajweedModelRiwayah = 'hafs'
): string {
  const rawWords = textAr
    .replace(QURAN_ANNOTATION_MARKS, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (rawWords.length === 0) return '';

  // Expand opening Muqatta'at (e.g. الم -> الف لام ميم)
  const expandedWords: string[] = [];
  for (const w of rawWords) {
    const muq = expandMuqattaatWord(w);
    if (muq) {
      expandedWords.push(...muq.split(' '));
    } else {
      expandedWords.push(w);
    }
  }

  const processedWords: string[] = [];
  const wordCanIdghamOrIqlab: boolean[] = [];

  for (let wIdx = 0; wIdx < expandedWords.length; wIdx++) {
    let w = expandedWords[wIdx];

    // Normalize Uthmani sukun & madda-alif variants (آ or أٓ -> ءَا)
    w = w.replace(new RegExp(KUFIC_SUKUN, 'g'), SUKUN);
    w = w.replace(/آ/g, 'ءَا');
    w = w.replace(new RegExp(`أ${MADDA}`, 'g'), 'ءَا');

    // Allah / Lillah unwritten long alif (ٱللَّهُ / لِلَّهِ -> spoken with alif)
    w = w.replace(
      new RegExp(`(^|[وفبكل]${FATHA}?${KASRA}?)${WASL}?ل${SHADDA}?${FATHA}?ل${SHADDA}?${FATHA}ه`),
      '$1لاه'
    );

    // Track whether this word actually ends in a vowelless Noon (نْ) or Tanween (ً ٌ ٍ) before stripping diacritics
    const rawNoTrailSukun = w.replace(new RegExp(`[${SUKUN}${LOW_MEEM}${SMALL_MEEM}]$`), '');
    const endsInSakinNoonOrTanween =
      new RegExp(`ن[${SUKUN}${LOW_MEEM}${SMALL_MEEM}]?$`).test(w) &&
      (w.endsWith(SUKUN) ||
        w.endsWith(LOW_MEEM) ||
        w.endsWith(SMALL_MEEM) ||
        rawNoTrailSukun.endsWith('ن'));
    const hasNoonSakinTail =
      new RegExp(`ن(${SUKUN}|${LOW_MEEM}|${SMALL_MEEM})?$`).test(w) &&
      !new RegExp(`ن[${FATHA}${DAMMA}${KASRA}${SHADDA}]$`).test(w);
    const hasTanweenTail = new RegExp(`[${FATHATAN}${DAMMATAN}${KASRATAN}][${LOW_MEEM}${SMALL_MEEM}]?[اى]?$`).test(w);
    void endsInSakinNoonOrTanween;

    // Silent letters marked with circular sukun (۟) or rectangular zero (۠): e.g. كَفَرُوا۟, أُو۟لَٰٓئِكَ
    w = w.replace(new RegExp(`[اوى]${SILENT_ROUND}`, 'g'), '');
    w = w.replace(new RegExp(`ا${SILENT_RECT}`, 'g'), '');
    // Unmarked silent plural alif after waw: وا$
    w = w.replace(new RegExp(`(${DAMMA}?و${MADDA}?)ا$`), '$1');

    // Small letters & dagger alif
    w = w.replace(new RegExp(`و${DAGGER_ALIF}`, 'g'), 'ا'); // الصَّلَوٰة -> الصلاة
    w = w.replace(new RegExp(`ى${DAGGER_ALIF}`, 'g'), 'ا'); // عَلَىٰ -> علا
    w = w.replace(new RegExp(DAGGER_ALIF, 'g'), 'ا'); // مَٰلِكِ -> مالك
    w = w.replace(new RegExp(SMALL_WAW, 'g'), 'و');
    w = w.replace(new RegExp(`[${SMALL_YAA_SILA}${SMALL_YAA}]`, 'g'), 'ي');
    w = w.replace(new RegExp(SMALL_NOON, 'g'), 'ن');

    // Warsh-specific lexical & phonetic adjustments
    if (riwayah === 'warsh') {
      // 1) Ibdal of hamza sakin after short vowel: يُؤْمِنُونَ -> يومنون, بِئْسَ -> بيس, تَأْلَمُونَ -> تالمون
      w = w.replace(new RegExp(`${FATHA}[أإؤئء]${SUKUN}`, 'g'), `${FATHA}ا`);
      w = w.replace(new RegExp(`${DAMMA}[أإؤئء]${SUKUN}`, 'g'), `${DAMMA}و`);
      w = w.replace(new RegExp(`${KASRA}[أإؤئء]${SUKUN}`, 'g'), `${KASRA}ي`);
    }

    // Standardize hamza seats -> ء
    w = w.replace(/[أإؤئ]/g, 'ء');

    // Handle Hamzat al-Wasl (ٱ): pronounced as ء only at start of ayah/utterance, otherwise silent anywhere in word
    if (wIdx === 0 && w.startsWith(WASL)) {
      w = 'ء' + w.slice(1);
    } else {
      if (w.startsWith(WASL) && processedWords.length > 0) {
        // Long vowel at the end of the previous word drops when connecting into hamzat al-wasl (فِي ٱلْأَرْضِ)
        // Note: only drop true madd letters (ending in ا or ى, or ي/و NOT preceded by fatha/damma as consonant like هُوَ)
        const prevRaw = expandedWords[wIdx - 1];
        const prevEndsInVoweledWawOrYaa = new RegExp(`[وي][${FATHA}${DAMMA}${KASRA}]$`).test(prevRaw);
        if (!prevEndsInVoweledWawOrYaa) {
          processedWords[processedWords.length - 1] = processedWords[
            processedWords.length - 1
          ].replace(/[اوي]$/, '');
        }
      }
      w = w.replace(new RegExp(WASL, 'g'), '');
    }

    if (
      riwayah === 'warsh' &&
      wIdx > 0 &&
      /^ء/.test(w) &&
      processedWords.length > 0
    ) {
      // Warsh Naql: hamza at word start transfers vowel to preceding sakin consonant (من امن -> منامن, قد افلح -> قدفلح)
      const prevRaw = expandedWords[wIdx - 1];
      const prevTailStripped = prevRaw.replace(new RegExp(`[${SUKUN}${KUFIC_SUKUN}]$`), '');
      const endsInSakinConsonant =
        (prevRaw.endsWith(SUKUN) ||
          prevRaw.endsWith(KUFIC_SUKUN) ||
          /[ًٌٍ]$/.test(prevRaw) ||
          /[لند]$/.test(prevTailStripped)) &&
        !new RegExp(`[${FATHA}${DAMMA}${KASRA}]$`).test(prevRaw);
      if (endsInSakinConsonant) {
        w = w.slice(1);
      }
    }

    // Warsh Naql inside "ال" + hamza (ٱلْأَرْضِ -> لرض, ٱلْآخِرَةِ -> لاخرت)
    if (riwayah === 'warsh') {
      w = w.replace(new RegExp(`ل${SUKUN}?ء`), 'ل');
    }

    // Strip madd sign & shadda (repeated letters collapse anyway)
    w = w.replace(new RegExp(`[${MADDA}${SHADDA}${LOW_MEEM}${SMALL_MEEM}]`, 'g'), '');

    // Al-Shamsiyyah assimilation: (start or ء or prefix وَ/فَ/بِ/لِ/كَ) + ل + sun letter -> drop ل
    w = w.replace(
      new RegExp(`(^|ء|[وفبكل][${FATHA}${KASRA}]?)ل[${SUKUN}]?([${Array.from(SUN_LETTERS).join('')}])`),
      (_, prefix, sun) => `${prefix}${sun}`
    );

    // Tanween handling
    const isLastWord = wIdx === expandedWords.length - 1;
    w = w.replace(new RegExp(FATHATAN, 'g'), isLastWord ? 'ا' : 'ن');
    w = w.replace(new RegExp(`[${DAMMATAN}${KASRATAN}]`, 'g'), isLastWord ? '' : 'ن');

    // Strip remaining harakat & sukun
    w = w.replace(
      new RegExp(`[${FATHA}${DAMMA}${KASRA}${SUKUN}]`, 'g'),
      ''
    );

    // Final alif maqsura without dagger alif (e.g. في / الذي -> ي; موسى / على already got dagger alif -> ا)
    w = w.replace(/ى/g, 'ي');

    // Final taa marbuta: in waqf (last word) -> ه, connected -> ت
    w = isLastWord ? w.replace(/ة$/g, 'ه').replace(/ة/g, 'ت') : w.replace(/ة/g, 'ت');

    processedWords.push(w);
    wordCanIdghamOrIqlab.push(hasNoonSakinTail || (!isLastWord && hasTanweenTail));
  }

  // Handle cross-word Sakin-Nun/Tanween assimilation into ن م ي و ل ر, and Iqlab into ب
  for (let i = 0; i < processedWords.length - 1; i++) {
    if (!wordCanIdghamOrIqlab[i]) continue;
    const cur = processedWords[i];
    const next = processedWords[i + 1];
    if (!cur || !next) continue;
    const nextFirst = next[0];
    if (cur.endsWith('ن')) {
      if (nextFirst === 'ب') {
        processedWords[i] = cur.slice(0, -1) + 'م';
      } else if ('لريو'.includes(nextFirst)) {
        // Idgham: nun merges into next letter
        processedWords[i] = cur.slice(0, -1);
      }
    }
  }

  return collapseRepeats(processedWords.join(''));
}

function isSoftMatchChar(a: string, b: string): number {
  if (a === b) return 0; // exact match
  // Soft equivalences for minor QPS / Quranic variations (alif/hamza, taa/haa at pause, nun/meem iqlab)
  if ((a === 'ء' && b === 'ا') || (a === 'ا' && b === 'ء')) return 0.25;
  if ((a === 'ه' && b === 'ت') || (a === 'ت' && b === 'ه')) return 0.3;
  if ((a === 'ن' && b === 'م') || (a === 'م' && b === 'ن')) return 0.35;
  if ((a === 'ا' && b === 'ي') || (a === 'ي' && b === 'ا')) return 0.55; // imala / taqlil / alif maqsura
  return 1; // mismatch
}

export interface AyahMatchResult {
  isMatch: boolean;
  /** Overall confidence score in [0, 1] combining coverage, alignment quality, and ending reach. */
  score: number;
  /** Alignment quality [0, 1] specifically over the ending portion of `expectedSkeleton`. */
  tailScore: number;
  /** Estimated fraction [0, 1] of the Ayah reached so far (for subtle non-spoiler progress). */
  progressRatio: number;
  /** Index in `heardSkeleton` where the matched span ends (for trimming continuous Hadr audio). */
  matchedHeardEndIndex: number;
  expectedSkeleton: string;
  heardSkeleton: string;
}

/**
 * Semi-global sequence alignment: finds the best contiguous region in `heardSkeleton` matching
 * the full `expectedSkeleton` (allowing leading/trailing noise such as Isti'adha, Basmala, or
 * seamless continuation into the next Ayah), while verifying that the ending of the Ayah was
 * actually recited (`tailScore`).
 */
export function matchWholeAyah(params: {
  heardPhonemes: string;
  expectedSkeleton: string;
  avgConfidence?: number;
}): AyahMatchResult {
  const heardSkeleton = normalizeQpsOutputToSkeleton(params.heardPhonemes);
  const expectedSkeleton = params.expectedSkeleton;
  const n = expectedSkeleton.length;
  const m = heardSkeleton.length;

  if (n === 0 || m === 0) {
    return {
      isMatch: false,
      score: 0,
      tailScore: 0,
      progressRatio: 0,
      matchedHeardEndIndex: 0,
      expectedSkeleton,
      heardSkeleton,
    };
  }

  // Semi-global DP: free gap before expected starts (dp[0][j] = 0), track start column `startCol`
  // and backpointers `backPtr` (0 = diag, 1 = up/del, 2 = left/ins) to verify tail alignment.
  const stride = m + 1;
  const dp = new Float32Array((n + 1) * stride);
  const startCol = new Int32Array((n + 1) * stride);
  const backPtr = new Uint8Array((n + 1) * stride);

  for (let j = 0; j <= m; j++) {
    dp[j] = 0;
    startCol[j] = j;
  }

  for (let i = 1; i <= n; i++) {
    const rowOff = i * stride;
    const prevOff = (i - 1) * stride;
    dp[rowOff] = i * 1.0;
    startCol[rowOff] = 0;
    backPtr[rowOff] = 1;

    const expChar = expectedSkeleton[i - 1];
    for (let j = 1; j <= m; j++) {
      const heardChar = heardSkeleton[j - 1];
      const subCost = dp[prevOff + j - 1] + isSoftMatchChar(expChar, heardChar);
      const delCost = dp[prevOff + j] + 1.0; // expected char missing from heard
      const insCost = dp[rowOff + j - 1] + 1.0; // extra heard char inside span

      if (subCost <= delCost && subCost <= insCost) {
        dp[rowOff + j] = subCost;
        startCol[rowOff + j] = startCol[prevOff + j - 1];
        backPtr[rowOff + j] = 0;
      } else if (delCost <= insCost) {
        dp[rowOff + j] = delCost;
        startCol[rowOff + j] = startCol[prevOff + j];
        backPtr[rowOff + j] = 1;
      } else {
        dp[rowOff + j] = insCost;
        startCol[rowOff + j] = startCol[rowOff + j - 1];
        backPtr[rowOff + j] = 2;
      }
    }
  }

  // 1) Find best full-ayah endpoint j in [1..m]
  let bestFullCost = Infinity;
  let bestEndJ = 0;
  let bestStartJ = 0;
  const lastRowOff = n * stride;

  for (let j = 1; j <= m; j++) {
    const cost = dp[lastRowOff + j];
    if (cost < bestFullCost) {
      bestFullCost = cost;
      bestEndJ = j;
      bestStartJ = startCol[lastRowOff + j];
    }
  }

  const normalizedCost = bestFullCost / n;
  const fullScore = Math.max(0, 1 - normalizedCost);

  // Backtrack from (n, bestEndJ) up to row `tailStartRow` to ensure the ending of the Ayah was truly recited
  const tailLen = Math.min(6, Math.max(2, Math.round(n * 0.2)));
  const tailStartRow = Math.max(0, n - tailLen);
  let curI = n;
  let curJ = bestEndJ;
  while (curI > tailStartRow && curJ > 0) {
    const op = backPtr[curI * stride + curJ];
    if (op === 0) {
      curI--;
      curJ--;
    } else if (op === 1) {
      curI--;
    } else {
      curJ--;
    }
  }
  const tailStartCost = dp[curI * stride + curJ];
  const tailCost = Math.max(0, bestFullCost - tailStartCost);
  const tailScore = Math.max(0, 1 - tailCost / tailLen);

  // Guard against degenerate tiny span matching a tiny fraction or inflated span
  const spanLen = bestEndJ - bestStartJ;
  const lengthRatio = spanLen / n;
  const hasReasonableSpan = lengthRatio >= 0.7 && lengthRatio <= 1.75;

  // 2) Also check partial prefix progress (how far into expectedSkeleton the reciter has gotten)
  let bestPrefixRow = 0;
  for (let i = 1; i <= n; i++) {
    let rowMin = Infinity;
    const off = i * stride;
    for (let j = 1; j <= m; j++) {
      if (dp[off + j] < rowMin) rowMin = dp[off + j];
    }
    const prefixAccuracy = 1 - rowMin / i;
    if (prefixAccuracy >= 0.65) {
      bestPrefixRow = i;
    }
  }
  const progressRatio = Math.min(1, bestPrefixRow / n);

  // Require both high overall similarity AND actual completion of the ending portion of the Ayah
  const threshold = n <= 6 ? 0.78 : n <= 12 ? 0.74 : 0.72;
  const tailThreshold = n <= 6 ? 0.7 : 0.65;
  const confidenceOk = params.avgConfidence === undefined || params.avgConfidence >= 0.28;

  const isMatch =
    hasReasonableSpan &&
    confidenceOk &&
    fullScore >= threshold &&
    tailScore >= tailThreshold;

  return {
    isMatch,
    score: Math.round(fullScore * 1000) / 1000,
    tailScore: Math.round(tailScore * 1000) / 1000,
    progressRatio: isMatch ? 1 : Math.round(progressRatio * 1000) / 1000,
    matchedHeardEndIndex: bestEndJ,
    expectedSkeleton,
    heardSkeleton,
  };
}
