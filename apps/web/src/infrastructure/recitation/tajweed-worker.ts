import * as ort from 'onnxruntime-web/wasm';
import {
  decodeTajweedCtcLogprobs,
  getTajweedRiwayaIndex,
  TAJWEED_V2_MODEL_CACHE_NAME,
  TAJWEED_V2_MODEL_SIZE_BYTES,
  TAJWEED_V2_MODEL_URL,
  TajweedModelRiwayah,
} from '@/domain/recitation/tajweed-model';
import { matchWholeAyah } from '@/domain/recitation/ayah-matcher';
import { computeTajweedLogMel } from './whisper-mel';

export type TajweedWorkerRequest =
  | { type: 'check_cache' }
  | { type: 'init_model' }
  | {
      type: 'infer_ayah';
      requestId: number;
      ayahKey: string;
      audioBuffer: ArrayBuffer;
      riwayah: TajweedModelRiwayah;
      expectedSkeleton: string;
    };

export type TajweedWorkerResponse =
  | { type: 'cache_status'; isCached: boolean }
  | { type: 'model_progress'; loadedBytes: number; totalBytes: number; percent: number }
  | { type: 'model_ready'; fromCache: boolean }
  | { type: 'model_error'; message: string }
  | {
      type: 'infer_result';
      requestId: number;
      ayahKey: string;
      heardPhonemes: string;
      avgConfidence: number;
      isMatch: boolean;
      score: number;
      tailScore: number;
      progressRatio: number;
      matchedHeardEndIndex: number;
      heardSkeletonLength: number;
      inferenceMs: number;
    }
  | { type: 'infer_error'; requestId: number; message: string };

interface WorkerSelfLike {
  location: Location;
  postMessage: (msg: TajweedWorkerResponse) => void;
  addEventListener: (type: 'message', listener: (ev: MessageEvent<TajweedWorkerRequest>) => void) => void;
}

const workerSelf = self as unknown as WorkerSelfLike;

let session: ort.InferenceSession | null = null;
let initPromise: Promise<void> | null = null;

function configureOrt(): void {
  const origin = workerSelf.location?.origin ?? '';
  ort.env.wasm.wasmPaths = `${origin}/ort/`;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
}

async function isModelCached(): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(TAJWEED_V2_MODEL_CACHE_NAME);
    const match = await cache.match(TAJWEED_V2_MODEL_URL);
    return Boolean(match);
  } catch {
    return false;
  }
}

async function loadModelBytesWithCache(): Promise<{ bytes: Uint8Array; fromCache: boolean }> {
  let cache: Cache | null = null;
  if (typeof caches !== 'undefined') {
    try {
      cache = await caches.open(TAJWEED_V2_MODEL_CACHE_NAME);
      const cached = await cache.match(TAJWEED_V2_MODEL_URL);
      if (cached) {
        const buf = await cached.arrayBuffer();
        if (buf.byteLength > 1_000_000) {
          workerSelf.postMessage({
            type: 'model_progress',
            loadedBytes: buf.byteLength,
            totalBytes: buf.byteLength,
            percent: 100,
          });
          return { bytes: new Uint8Array(buf), fromCache: true };
        }
      }
    } catch {
      cache = null;
    }
  }

  const res = await fetch(TAJWEED_V2_MODEL_URL);
  if (!res.ok) {
    throw new Error(`تعذّر تحميل النموذج من Hugging Face (HTTP ${res.status}).`);
  }

  const contentLengthHeader = res.headers.get('content-length');
  const totalBytes = contentLengthHeader
    ? Number(contentLengthHeader) || TAJWEED_V2_MODEL_SIZE_BYTES
    : TAJWEED_V2_MODEL_SIZE_BYTES;

  let bytes: Uint8Array;
  if (res.body) {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let loadedBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loadedBytes += value.byteLength;
        const percent = Math.min(99, Math.round((loadedBytes / totalBytes) * 100));
        workerSelf.postMessage({
          type: 'model_progress',
          loadedBytes,
          totalBytes,
          percent,
        });
      }
    }

    bytes = new Uint8Array(loadedBytes);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
  } else {
    const buf = await res.arrayBuffer();
    bytes = new Uint8Array(buf);
  }

  workerSelf.postMessage({
    type: 'model_progress',
    loadedBytes: bytes.byteLength,
    totalBytes: bytes.byteLength,
    percent: 100,
  });

  if (cache) {
    try {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      await cache.put(
        TAJWEED_V2_MODEL_URL,
        new Response(copy.buffer, {
          status: 200,
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Length': String(bytes.byteLength),
          },
        })
      );
    } catch {
      // Cache quota may be unavailable in private browsing; proceed with in-memory model
    }
  }

  return { bytes, fromCache: false };
}

async function ensureSession(): Promise<boolean> {
  if (session) return true;
  if (initPromise) {
    await initPromise;
    return true;
  }

  let loadedFromCache = false;
  initPromise = (async () => {
    configureOrt();
    const { bytes, fromCache } = await loadModelBytesWithCache();
    loadedFromCache = fromCache;
    session = await ort.InferenceSession.create(bytes, {
      executionProviders: ['wasm'],
    });
  })();

  try {
    await initPromise;
    return loadedFromCache;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}

workerSelf.addEventListener('message', async (ev: MessageEvent<TajweedWorkerRequest>) => {
  const msg = ev.data;

  if (msg.type === 'check_cache') {
    const cached = await isModelCached();
    workerSelf.postMessage({ type: 'cache_status', isCached: cached });
    return;
  }

  if (msg.type === 'init_model') {
    try {
      const fromCache = await ensureSession();
      workerSelf.postMessage({ type: 'model_ready', fromCache });
    } catch (err) {
      workerSelf.postMessage({
        type: 'model_error',
        message: (err as Error).message || 'تعذّر تهيئة نموذج التعرف الصوتي.',
      });
    }
    return;
  }

  if (msg.type === 'infer_ayah') {
    const t0 = performance.now();
    try {
      if (!session) {
        await ensureSession();
      }
      if (!session) {
        throw new Error('نموذج الذكاء الاصطناعي غير جاهز.');
      }

      const audio = new Float32Array(msg.audioBuffer);
      const { mel, frames } = computeTajweedLogMel(audio);

      const melTensor = new ort.Tensor('float32', mel, [1, 80, frames]);
      const riwayaIdx = BigInt(getTajweedRiwayaIndex(msg.riwayah));
      const riwayaTensor = new ort.Tensor('int64', BigInt64Array.from([riwayaIdx]), [1]);

      const outputs = await session.run({ mel: melTensor, riwaya: riwayaTensor });
      const lpTensor = outputs.logprobs ?? outputs[Object.keys(outputs)[0]];
      const dims = lpTensor.dims;
      const outFrames = Number(dims[1] ?? 0);
      const numClasses = Number(dims[2] ?? 43);

      const decoded = decodeTajweedCtcLogprobs(
        lpTensor.data as Float32Array,
        outFrames,
        numClasses
      );

      const matched = matchWholeAyah({
        heardPhonemes: decoded.heardPhonemes,
        expectedSkeleton: msg.expectedSkeleton,
        avgConfidence: decoded.avgConfidence,
      });

      const inferenceMs = Math.round(performance.now() - t0);

      workerSelf.postMessage({
        type: 'infer_result',
        requestId: msg.requestId,
        ayahKey: msg.ayahKey,
        heardPhonemes: decoded.heardPhonemes,
        avgConfidence: Math.round(decoded.avgConfidence * 1000) / 1000,
        isMatch: matched.isMatch,
        score: matched.score,
        tailScore: matched.tailScore,
        progressRatio: matched.progressRatio,
        matchedHeardEndIndex: matched.matchedHeardEndIndex,
        heardSkeletonLength: matched.heardSkeleton.length,
        inferenceMs,
      });
    } catch (err) {
      workerSelf.postMessage({
        type: 'infer_error',
        requestId: msg.requestId,
        message: (err as Error).message || 'تعذّر تحليل الصوت.',
      });
    }
  }
});
