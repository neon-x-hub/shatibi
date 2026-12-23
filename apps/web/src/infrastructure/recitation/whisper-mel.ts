/**
 * Exact TypeScript port of `faster_whisper.feature_extractor.FeatureExtractor`
 * (80-bin Slaney log-mel spectrogram, 16 kHz mono, n_fft=400, hop_length=160,
 * center reflect padding, no 30-second padding) paired with `Hisnlabs/tajweed-v2`'s
 * 0.4s leading/trailing silence padding and even-frame truncation (<= 3000 frames).
 */

export const WHISPER_SAMPLE_RATE = 16000;
export const WHISPER_N_FFT = 400;
export const WHISPER_HOP_LENGTH = 160;
export const WHISPER_N_MELS = 80;
export const TAJWEED_LEAD_SILENCE_SAMPLES = Math.floor(WHISPER_SAMPLE_RATE * 0.4); // 6400
export const TAJWEED_MAX_MEL_FRAMES = 3000;

const N_BINS = WHISPER_N_FFT / 2 + 1; // 201

let cachedMelFilters: Float32Array | null = null;
let cachedHannWindow: Float32Array | null = null;
let cachedCosTable: Float32Array | null = null;
let cachedSinTable: Float32Array | null = null;

/** Slaney-style 80-bin Mel filterbank matching `faster_whisper` / OpenAI Whisper. */
export function getWhisperMelFilters(): Float32Array {
  if (cachedMelFilters) return cachedMelFilters;

  const sr = WHISPER_SAMPLE_RATE;
  const nFft = WHISPER_N_FFT;
  const nMels = WHISPER_N_MELS;

  // np.fft.rfftfreq(n=400, d=1/16000) -> 201 bins
  const fftFreqs = new Float64Array(N_BINS);
  for (let k = 0; k < N_BINS; k++) {
    fftFreqs[k] = (k * sr) / nFft;
  }

  const minMel = 0.0;
  const maxMel = 45.245640471924965;
  const melsCount = nMels + 2;
  const freqs = new Float64Array(melsCount);

  const fMin = 0.0;
  const fSp = 200.0 / 3.0;
  const minLogHz = 1000.0;
  const minLogMel = (minLogHz - fMin) / fSp;
  const logStep = Math.log(6.4) / 27.0;

  for (let i = 0; i < melsCount; i++) {
    const mel = minMel + ((maxMel - minMel) * i) / (melsCount - 1);
    if (mel >= minLogMel) {
      freqs[i] = minLogHz * Math.exp(logStep * (mel - minLogMel));
    } else {
      freqs[i] = fMin + fSp * mel;
    }
  }

  // weights shape: [nMels, N_BINS]
  const weights = new Float32Array(nMels * N_BINS);
  for (let i = 0; i < nMels; i++) {
    const fLow = freqs[i];
    const fCenter = freqs[i + 1];
    const fHigh = freqs[i + 2];
    const dLow = fCenter - fLow;
    const dHigh = fHigh - fCenter;
    const enorm = 2.0 / (fHigh - fLow);

    for (let k = 0; k < N_BINS; k++) {
      const f = fftFreqs[k];
      const lower = (f - fLow) / dLow;
      const upper = (fHigh - f) / dHigh;
      const w = Math.max(0.0, Math.min(lower, upper)) * enorm;
      weights[i * N_BINS + k] = w;
    }
  }

  cachedMelFilters = weights;
  return weights;
}

function getHannWindow(): Float32Array {
  if (cachedHannWindow) return cachedHannWindow;
  // np.hanning(n_fft + 1)[:-1] -> periodic Hann window of length 400
  const win = new Float32Array(WHISPER_N_FFT);
  for (let n = 0; n < WHISPER_N_FFT; n++) {
    win[n] = 0.5 * (1.0 - Math.cos((2.0 * Math.PI * n) / WHISPER_N_FFT));
  }
  cachedHannWindow = win;
  return win;
}

function getDftTables(): { cosTable: Float32Array; sinTable: Float32Array } {
  if (cachedCosTable && cachedSinTable) {
    return { cosTable: cachedCosTable, sinTable: cachedSinTable };
  }
  const cosTable = new Float32Array(N_BINS * WHISPER_N_FFT);
  const sinTable = new Float32Array(N_BINS * WHISPER_N_FFT);
  for (let k = 0; k < N_BINS; k++) {
    const angleStep = (2.0 * Math.PI * k) / WHISPER_N_FFT;
    const rowOff = k * WHISPER_N_FFT;
    for (let n = 0; n < WHISPER_N_FFT; n++) {
      const theta = angleStep * n;
      cosTable[rowOff + n] = Math.cos(theta);
      sinTable[rowOff + n] = Math.sin(theta);
    }
  }
  cachedCosTable = cosTable;
  cachedSinTable = sinTable;
  return { cosTable, sinTable };
}

/**
 * Pads `audio16k` with 0.4s leading & trailing zeros (`LEAD = 6400`), computes
 * Whisper 80-bin log-mel features `[80, frames]` (even `frames <= 3000`, no 30s padding).
 */
export function computeTajweedLogMel(audio16k: Float32Array): {
  mel: Float32Array;
  frames: number;
  paddedSampleLength: number;
} {
  // 1. Add 0.4s leading and trailing silence matching inference.py
  const lead = TAJWEED_LEAD_SILENCE_SAMPLES;
  const maxRawSamples =
    TAJWEED_MAX_MEL_FRAMES * WHISPER_HOP_LENGTH - 2 * lead;
  const clampedInput =
    audio16k.length > maxRawSamples
      ? audio16k.subarray(audio16k.length - maxRawSamples)
      : audio16k;

  const paddedAudioLen = clampedInput.length + 2 * lead;
  const paddedAudio = new Float32Array(paddedAudioLen);
  paddedAudio.set(clampedInput, lead);

  // 2. Center reflect padding for STFT (pad_amount = n_fft / 2 = 200 on each side)
  const padAmount = WHISPER_N_FFT / 2; // 200
  const reflectLen = paddedAudioLen + 2 * padAmount;
  const reflected = new Float32Array(reflectLen);
  reflected.set(paddedAudio, padAmount);

  // Reflect left: reflected[padAmount - i] = paddedAudio[i] (mode="reflect" mirrors without repeating edge)
  for (let i = 1; i <= padAmount; i++) {
    reflected[padAmount - i] = paddedAudio[Math.min(i, paddedAudioLen - 1)];
    reflected[padAmount + paddedAudioLen - 1 + i] =
      paddedAudio[Math.max(0, paddedAudioLen - 1 - i)];
  }

  // 3. STFT frame count (FeatureExtractor discards the final frame `[..., :-1]`)
  const rawFrames = 1 + Math.floor((reflectLen - WHISPER_N_FFT) / WHISPER_HOP_LENGTH);
  const usableFrames = Math.max(0, rawFrames - 1);
  // Model requires even number of frames <= 3000
  const frames = Math.min(
    TAJWEED_MAX_MEL_FRAMES,
    Math.floor(usableFrames / 2) * 2
  );

  if (frames <= 0) {
    return {
      mel: new Float32Array(WHISPER_N_MELS * 2),
      frames: 2,
      paddedSampleLength: paddedAudioLen,
    };
  }

  const window = getHannWindow();
  const { cosTable, sinTable } = getDftTables();
  const melFilters = getWhisperMelFilters();

  // Compute mel_spec [80, frames] directly frame-by-frame to avoid allocating huge [201, frames] matrices
  const mel = new Float32Array(WHISPER_N_MELS * frames);
  const windowed = new Float32Array(WHISPER_N_FFT);
  const power = new Float32Array(N_BINS);

  let maxLog = -Infinity;

  for (let f = 0; f < frames; f++) {
    const start = f * WHISPER_HOP_LENGTH;
    for (let n = 0; n < WHISPER_N_FFT; n++) {
      windowed[n] = reflected[start + n] * window[n];
    }

    for (let k = 0; k < N_BINS; k++) {
      const rowOff = k * WHISPER_N_FFT;
      let re = 0.0;
      let im = 0.0;
      for (let n = 0; n < WHISPER_N_FFT; n++) {
        const x = windowed[n];
        re += x * cosTable[rowOff + n];
        im -= x * sinTable[rowOff + n];
      }
      power[k] = re * re + im * im;
    }

    for (let m = 0; m < WHISPER_N_MELS; m++) {
      const filterOff = m * N_BINS;
      let sum = 0.0;
      for (let k = 0; k < N_BINS; k++) {
        sum += melFilters[filterOff + k] * power[k];
      }
      const clamped = sum < 1e-10 ? 1e-10 : sum;
      const logVal = Math.log10(clamped);
      mel[m * frames + f] = logVal;
      if (logVal > maxLog) maxLog = logVal;
    }
  }

  // Clamp to max - 8.0 and scale (x + 4.0) / 4.0
  const floorVal = maxLog - 8.0;
  for (let idx = 0; idx < mel.length; idx++) {
    const v = mel[idx] < floorVal ? floorVal : mel[idx];
    mel[idx] = (v + 4.0) / 4.0;
  }

  return { mel, frames, paddedSampleLength: paddedAudioLen };
}
