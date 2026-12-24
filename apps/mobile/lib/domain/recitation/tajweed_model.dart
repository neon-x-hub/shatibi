import 'dart:math' as math;
import '../quran/types.dart';

enum TajweedModelRiwayah { hafs, warsh }

const String tajweedV2ModelId = 'Hisnlabs/tajweed-v2';
const String tajweedV2ModelUrl =
    'https://huggingface.co/Hisnlabs/tajweed-v2/resolve/main/onnx/model-int8.onnx';
const int tajweedV2ModelSizeBytes = 23173931;

const List<String> tajweedV2Phonemes = [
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

({TajweedModelRiwayah modelRiwayah, int riwayaIndex, bool isExactSupported})
    mapMushafRiwayahToTajweedModel(QiraahRiwayah riwayah) {
  if (riwayah == QiraahRiwayah.warshAzraq ||
      riwayah == QiraahRiwayah.warshAsbahani) {
    return (
      modelRiwayah: TajweedModelRiwayah.warsh,
      riwayaIndex: 1,
      isExactSupported: true,
    );
  }
  if (riwayah == QiraahRiwayah.hafsAsim) {
    return (
      modelRiwayah: TajweedModelRiwayah.hafs,
      riwayaIndex: 0,
      isExactSupported: true,
    );
  }
  return (
    modelRiwayah: TajweedModelRiwayah.hafs,
    riwayaIndex: 0,
    isExactSupported: false,
  );
}

({String heardPhonemes, double avgConfidence, int nonBlankCount})
    decodeTajweedCtcLogprobs(
  List<double> logprobs,
  int numFrames, [
  int numClasses = 43,
]) {
  int prev = 0;
  double probSum = 0;
  int nonBlankCount = 0;
  final out = StringBuffer();

  for (int t = 0; t < numFrames; t++) {
    final base = t * numClasses;
    if (base + numClasses > logprobs.length) break;

    int bestId = 0;
    double bestLp = logprobs[base];
    for (int c = 1; c < numClasses; c++) {
      final lp = logprobs[base + c];
      if (lp > bestLp) {
        bestLp = lp;
        bestId = c;
      }
    }

    if (bestId != prev && bestId != 0) {
      final idx = bestId - 1;
      if (idx >= 0 && idx < tajweedV2Phonemes.length) {
        out.write(tajweedV2Phonemes[idx]);
        probSum += math.exp(bestLp);
        nonBlankCount++;
      }
    }
    prev = bestId;
  }

  return (
    heardPhonemes: out.toString(),
    avgConfidence: nonBlankCount > 0 ? probSum / nonBlankCount : 0.0,
    nonBlankCount: nonBlankCount,
  );
}
