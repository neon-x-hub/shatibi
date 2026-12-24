import 'dart:math' as math;
import 'dart:typed_data';

const int whisperSampleRate = 16000;
const int whisperNFft = 400;
const int whisperHopLength = 160;
const int whisperNMels = 80;
const int tajweedLeadSilenceSamples = 6400; // 0.4s * 16000
const int tajweedMaxMelFrames = 3000;
const int _nBins = 201; // 400 / 2 + 1

Float32List? _cachedMelFilters;
Float32List? _cachedHannWindow;
Float64List? _cachedTwiddleCos;
Float64List? _cachedTwiddleSin;
Float64List? _cachedCos25;
Float64List? _cachedSin25;
Float64List? _cachedCos16Stages;
Float64List? _cachedSin16Stages;

const List<int> _bitRev16 = [
  0,
  8,
  4,
  12,
  2,
  10,
  6,
  14,
  1,
  9,
  5,
  13,
  3,
  11,
  7,
  15,
];

void _ensureFftTables() {
  if (_cachedTwiddleCos != null) return;

  final twCos = Float64List(400);
  final twSin = Float64List(400);
  for (int k2 = 0; k2 < 16; k2++) {
    for (int n1 = 0; n1 < 25; n1++) {
      final idx = k2 * 25 + n1;
      final angle = -2.0 * math.pi * (k2 * n1) / 400.0;
      twCos[idx] = math.cos(angle);
      twSin[idx] = math.sin(angle);
    }
  }
  _cachedTwiddleCos = twCos;
  _cachedTwiddleSin = twSin;

  final c25 = Float64List(13 * 25);
  final s25 = Float64List(13 * 25);
  for (int k1 = 0; k1 < 13; k1++) {
    for (int n1 = 0; n1 < 25; n1++) {
      final angle = -2.0 * math.pi * (k1 * n1) / 25.0;
      c25[k1 * 25 + n1] = math.cos(angle);
      s25[k1 * 25 + n1] = math.sin(angle);
    }
  }
  _cachedCos25 = c25;
  _cachedSin25 = s25;

  final c16 = Float64List(16);
  final s16 = Float64List(16);
  for (int j = 0; j < 8; j++) {
    final angle = -2.0 * math.pi * j / 16.0;
    c16[j] = math.cos(angle);
    s16[j] = math.sin(angle);
  }
  _cachedCos16Stages = c16;
  _cachedSin16Stages = s16;
}

/// Exact 400-point mixed-radix (16 x 25) Cooley-Tukey FFT power spectrum for
/// bins `0..200`, matching the Whisper 400-point STFT without O(N^2) work.
void _computePowerSpectrum400({
  required Float64List windowed,
  required Float64List midRe,
  required Float64List midIm,
  required Float64List r16,
  required Float64List i16,
  required Float64List powerOut,
}) {
  _ensureFftTables();
  final twCos = _cachedTwiddleCos!;
  final twSin = _cachedTwiddleSin!;
  final c25 = _cachedCos25!;
  final s25 = _cachedSin25!;
  final c16 = _cachedCos16Stages!;
  final s16 = _cachedSin16Stages!;

  // 1. 25 independent 16-point radix-2 FFTs along stride 25, then apply twiddle w_400^(k2*n1).
  for (int n1 = 0; n1 < 25; n1++) {
    for (int k = 0; k < 16; k++) {
      r16[k] = windowed[n1 + 25 * _bitRev16[k]];
      i16[k] = 0.0;
    }

    // Stage 1 (size 2, step 1)
    for (int i = 0; i < 16; i += 2) {
      final tRe = r16[i + 1];
      final aRe = r16[i];
      r16[i] = aRe + tRe;
      r16[i + 1] = aRe - tRe;
    }
    // Stage 2 (size 4, step 2)
    for (int i = 0; i < 16; i += 4) {
      final a0 = r16[i];
      final b0 = r16[i + 2];
      r16[i] = a0 + b0;
      r16[i + 2] = a0 - b0;

      final a1 = r16[i + 1];
      final b1 = r16[i + 3];
      r16[i + 1] = a1;
      i16[i + 1] = -b1;
      r16[i + 3] = a1;
      i16[i + 3] = b1;
    }
    // Stage 3 (size 8, step 4, twiddle stride = 2 in c16/s16)
    for (int i = 0; i < 16; i += 8) {
      for (int j = 0; j < 4; j++) {
        final wr = c16[j * 2];
        final wi = s16[j * 2];
        final idxB = i + j + 4;
        final bRe = r16[idxB];
        final bIm = i16[idxB];
        final tRe = bRe * wr - bIm * wi;
        final tIm = bRe * wi + bIm * wr;
        final aRe = r16[i + j];
        final aIm = i16[i + j];
        r16[i + j] = aRe + tRe;
        i16[i + j] = aIm + tIm;
        r16[idxB] = aRe - tRe;
        i16[idxB] = aIm - tIm;
      }
    }
    // Stage 4 (size 16, step 8, twiddle stride = 1 in c16/s16)
    for (int j = 0; j < 8; j++) {
      final wr = c16[j];
      final wi = s16[j];
      final idxB = j + 8;
      final bRe = r16[idxB];
      final bIm = i16[idxB];
      final tRe = bRe * wr - bIm * wi;
      final tIm = bRe * wi + bIm * wr;
      final aRe = r16[j];
      final aIm = i16[j];
      r16[j] = aRe + tRe;
      i16[j] = aIm + tIm;
      r16[idxB] = aRe - tRe;
      i16[idxB] = aIm - tIm;
    }

    for (int k2 = 0; k2 < 16; k2++) {
      final idx = k2 * 25 + n1;
      final wr = twCos[idx];
      final wi = twSin[idx];
      final vr = r16[k2];
      final vi = i16[k2];
      midRe[idx] = vr * wr - vi * wi;
      midIm[idx] = vr * wi + vi * wr;
    }
  }

  // 2. Finish 25-point transform only for bins k = 16*k1 + k2 <= 200.
  for (int k2 = 0; k2 < 16; k2++) {
    final sliceOff = k2 * 25;
    final maxK1 = k2 <= 8 ? 12 : 11;
    for (int k1 = 0; k1 <= maxK1; k1++) {
      final k = 16 * k1 + k2;
      final kOff = k1 * 25;
      double sumRe = 0.0;
      double sumIm = 0.0;
      for (int n1 = 0; n1 < 25; n1++) {
        final mr = midRe[sliceOff + n1];
        final mi = midIm[sliceOff + n1];
        final cr = c25[kOff + n1];
        final ci = s25[kOff + n1];
        sumRe += mr * cr - mi * ci;
        sumIm += mr * ci + mi * cr;
      }
      powerOut[k] = sumRe * sumRe + sumIm * sumIm;
    }
  }
}

Float32List _getWhisperMelFilters() {
  if (_cachedMelFilters != null) return _cachedMelFilters!;

  final fftFreqs = Float64List(_nBins);
  for (int k = 0; k < _nBins; k++) {
    fftFreqs[k] = (k * whisperSampleRate) / whisperNFft;
  }

  const minMel = 0.0;
  const maxMel = 45.245640471924965;
  const melsCount = whisperNMels + 2;
  final freqs = Float64List(melsCount);

  const fMin = 0.0;
  const fSp = 200.0 / 3.0;
  const minLogHz = 1000.0;
  const minLogMel = (minLogHz - fMin) / fSp;
  final logStep = math.log(6.4) / 27.0;

  for (int i = 0; i < melsCount; i++) {
    final mel = minMel + ((maxMel - minMel) * i) / (melsCount - 1);
    if (mel >= minLogMel) {
      freqs[i] = minLogHz * math.exp(logStep * (mel - minLogMel));
    } else {
      freqs[i] = fMin + fSp * mel;
    }
  }

  final weights = Float32List(whisperNMels * _nBins);
  for (int i = 0; i < whisperNMels; i++) {
    final fLow = freqs[i];
    final fCenter = freqs[i + 1];
    final fHigh = freqs[i + 2];
    final dLow = fCenter - fLow;
    final dHigh = fHigh - fCenter;
    final enorm = 2.0 / (fHigh - fLow);

    for (int k = 0; k < _nBins; k++) {
      final f = fftFreqs[k];
      final lower = (f - fLow) / dLow;
      final upper = (fHigh - f) / dHigh;
      weights[i * _nBins + k] = math.max(0.0, math.min(lower, upper)) * enorm;
    }
  }

  _cachedMelFilters = weights;
  return weights;
}

Float32List _getHannWindow() {
  if (_cachedHannWindow != null) return _cachedHannWindow!;
  final win = Float32List(whisperNFft);
  for (int n = 0; n < whisperNFft; n++) {
    win[n] = 0.5 * (1.0 - math.cos((2.0 * math.pi * n) / whisperNFft));
  }
  _cachedHannWindow = win;
  return win;
}

({Float32List mel, int frames}) computeTajweedLogMel(Float32List audio16k) {
  const lead = tajweedLeadSilenceSamples;
  const maxRawSamples = tajweedMaxMelFrames * whisperHopLength - 2 * lead;
  final clampedInput = audio16k.length > maxRawSamples
      ? audio16k.sublist(audio16k.length - maxRawSamples)
      : audio16k;

  final paddedAudioLen = clampedInput.length + 2 * lead;
  final paddedAudio = Float32List(paddedAudioLen);
  paddedAudio.setAll(lead, clampedInput);

  const padAmount = whisperNFft ~/ 2;
  final reflectLen = paddedAudioLen + 2 * padAmount;
  final reflected = Float32List(reflectLen);
  reflected.setAll(padAmount, paddedAudio);

  for (int i = 1; i <= padAmount; i++) {
    reflected[padAmount - i] = paddedAudio[math.min(i, paddedAudioLen - 1)];
    reflected[padAmount + paddedAudioLen - 1 + i] =
        paddedAudio[math.max(0, paddedAudioLen - 1 - i)];
  }

  final rawFrames = 1 + ((reflectLen - whisperNFft) ~/ whisperHopLength);
  final usableFrames = math.max(0, rawFrames - 1);
  final frames = math.min(tajweedMaxMelFrames, (usableFrames ~/ 2) * 2);

  if (frames <= 0) {
    return (mel: Float32List(whisperNMels * 2), frames: 2);
  }

  final window = _getHannWindow();
  final melFilters = _getWhisperMelFilters();

  final mel = Float32List(whisperNMels * frames);
  final windowed = Float64List(whisperNFft);
  final midRe = Float64List(whisperNFft);
  final midIm = Float64List(whisperNFft);
  final r16 = Float64List(16);
  final i16 = Float64List(16);
  final power = Float64List(_nBins);
  double maxLog = -double.infinity;

  for (int f = 0; f < frames; f++) {
    final start = f * whisperHopLength;
    for (int n = 0; n < whisperNFft; n++) {
      windowed[n] = reflected[start + n] * window[n];
    }

    _computePowerSpectrum400(
      windowed: windowed,
      midRe: midRe,
      midIm: midIm,
      r16: r16,
      i16: i16,
      powerOut: power,
    );

    for (int m = 0; m < whisperNMels; m++) {
      final filterOff = m * _nBins;
      double sum = 0.0;
      for (int k = 0; k < _nBins; k++) {
        sum += melFilters[filterOff + k] * power[k];
      }
      final clamped = sum < 1e-10 ? 1e-10 : sum;
      final logVal = math.log(clamped) / math.ln10;
      mel[m * frames + f] = logVal;
      if (logVal > maxLog) maxLog = logVal;
    }
  }

  final floorVal = maxLog - 8.0;
  for (int idx = 0; idx < mel.length; idx++) {
    final v = mel[idx] < floorVal ? floorVal : mel[idx];
    mel[idx] = (v + 4.0) / 4.0;
  }

  return (mel: mel, frames: frames);
}
