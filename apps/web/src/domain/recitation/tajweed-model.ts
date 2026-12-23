import { QiraahRiwayah } from '@/domain/quran/types';

export type TajweedModelRiwayah = 'hafs' | 'warsh';

export const TAJWEED_V2_MODEL_ID = 'Hisnlabs/tajweed-v2';

export const TAJWEED_V2_MODEL_URL =
  'https://huggingface.co/Hisnlabs/tajweed-v2/resolve/main/onnx/model-int8.onnx';

export const TAJWEED_V2_MODEL_CACHE_NAME = 'shatibi-ai-models-v1';

export const TAJWEED_V2_MODEL_SIZE_BYTES = 23_173_931;

/** Exact phoneme vocabulary from Hisnlabs/tajweed-v2 config.json (index 0 = CTC blank). */
export const TAJWEED_V2_PHONEMES: readonly string[] = [
  'ء',
  'ب',
  'ت',
  'ث',
  'ج',
  'ح',
  'خ',
  'د',
  'ذ',
  'ر',
  'ز',
  'س',
  'ش',
  'ص',
  'ض',
  'ط',
  'ظ',
  'ع',
  'غ',
  'ف',
  'ق',
  'ك',
  'ل',
  'م',
  'ن',
  'ه',
  'و',
  'ي',
  'ا',
  'ۦ',
  'ۥ',
  'َ',
  'ُ',
  'ِ',
  '۪',
  'ـ',
  'ٲ',
  'ڇ',
  'ں',
  '۾',
  'ۜ',
  'ؙ',
];

export const TAJWEED_V2_RIWAYAT: readonly TajweedModelRiwayah[] = ['hafs', 'warsh'];

export interface TajweedRiwayahMapping {
  modelRiwayah: TajweedModelRiwayah;
  riwayaIndex: 0 | 1;
  isExactSupported: boolean;
}

/**
 * Maps a Mushaf's Qira'ah riwayah to the Hisnlabs/tajweed-v2 `riwaya` tensor input:
 * `0 = hafs`, `1 = warsh`.
 */
export function mapMushafRiwayahToTajweedModel(riwayah: QiraahRiwayah): TajweedRiwayahMapping {
  if (riwayah === 'warsh_azraq' || riwayah === 'warsh_asbahani') {
    return { modelRiwayah: 'warsh', riwayaIndex: 1, isExactSupported: true };
  }
  if (riwayah === 'hafs_asim') {
    return { modelRiwayah: 'hafs', riwayaIndex: 0, isExactSupported: true };
  }
  return { modelRiwayah: 'hafs', riwayaIndex: 0, isExactSupported: false };
}

export function getTajweedRiwayaIndex(modelRiwayah: TajweedModelRiwayah): 0 | 1 {
  return modelRiwayah === 'warsh' ? 1 : 0;
}

export interface DecodedTajweedCtc {
  heardPhonemes: string;
  avgConfidence: number;
  nonBlankCount: number;
}

/**
 * Greedy CTC decoding matching `inference.py` in Hisnlabs/tajweed-v2:
 * blank = 0, consecutive identical IDs collapsed, ID >= 1 mapped to `TAJWEED_V2_PHONEMES[id - 1]`.
 */
export function decodeTajweedCtcLogprobs(
  logprobs: Float32Array | ArrayLike<number>,
  numFrames: number,
  numClasses: number = TAJWEED_V2_PHONEMES.length + 1
): DecodedTajweedCtc {
  let prev = 0;
  let probSum = 0;
  let nonBlankCount = 0;
  const out: string[] = [];

  for (let t = 0; t < numFrames; t++) {
    const base = t * numClasses;
    let bestId = 0;
    let bestLp = logprobs[base] ?? -Infinity;

    for (let c = 1; c < numClasses; c++) {
      const lp = logprobs[base + c] ?? -Infinity;
      if (lp > bestLp) {
        bestLp = lp;
        bestId = c;
      }
    }

    if (bestId !== prev && bestId !== 0) {
      const phoneme = TAJWEED_V2_PHONEMES[bestId - 1];
      if (phoneme !== undefined) {
        out.push(phoneme);
        probSum += Math.exp(bestLp);
        nonBlankCount++;
      }
    }
    prev = bestId;
  }

  return {
    heardPhonemes: out.join(''),
    avgConfidence: nonBlankCount > 0 ? probSum / nonBlankCount : 0,
    nonBlankCount,
  };
}
