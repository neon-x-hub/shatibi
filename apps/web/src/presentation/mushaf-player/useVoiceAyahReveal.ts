'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { TajweedModelRiwayah } from '@/domain/recitation/tajweed-model';
import type {
  TajweedWorkerRequest,
  TajweedWorkerResponse,
} from '@/infrastructure/recitation/tajweed-worker';

export type VoiceModelState = 'idle' | 'checking' | 'downloading' | 'initializing' | 'ready' | 'error';

export type VoiceListeningState =
  | 'inactive'
  | 'listening'
  | 'speech'
  | 'analyzing'
  | 'matched'
  | 'mismatch'
  | 'paused_speaker';

export interface VoiceTargetStep {
  ayahKey: string;
  expectedSkeletons: {
    hafs: string;
    warsh: string;
  };
}

export interface UseVoiceAyahRevealOptions {
  enabled: boolean;
  riwayah: TajweedModelRiwayah;
  targetStep: VoiceTargetStep | null;
  /** Pause mic accumulation while Auto-Recitation speaker audio is playing. */
  pauseForSpeaker?: boolean;
  onAyahMatched: (ayahKey: string, score: number) => void;
}

export interface UseVoiceAyahRevealResult {
  modelState: VoiceModelState;
  isModelCached: boolean | null;
  downloadPercent: number;
  listeningState: VoiceListeningState;
  micActive: boolean;
  micLevel: number;
  ayahProgressPct: number;
  lastScore: number | null;
  errorMsg: string | null;
  startListening: () => Promise<void>;
  stopListening: () => void;
  resetUtterance: () => void;
}

const TARGET_SR = 16000;
const MODEL_CACHED_STORAGE_KEY = 'shatibi:tajweed_v2_cached';
const PRE_ROLL_SAMPLES = 5600; // 0.35s pre-roll so initial consonant isn't clipped
const MAX_UTTERANCE_SAMPLES = 28 * TARGET_SR; // Tajweed-v2 max 30s (leave room for 0.8s silence pad)
const MIN_SPEECH_SAMPLES = 8000; // 0.5s
const PAUSE_TRIGGER_MS = 680;
const CONTINUOUS_CHECK_INTERVAL_MS = 1300;
const CONTINUOUS_MIN_SAMPLES = 25600; // 1.6s

const WORKLET_CODE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      const copy = new Float32Array(input[0].length);
      copy.set(input[0]);
      this.port.postMessage(copy.buffer, [copy.buffer]);
    }
    return true;
  }
}
registerProcessor('shatibi-pcm-capture', PcmCaptureProcessor);
`;

function resampleLinearTo16k(input: Float32Array, sourceRate: number): Float32Array {
  if (sourceRate === TARGET_SR || input.length === 0) return input;
  const ratio = sourceRate / TARGET_SR;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const srcIdx = i * ratio;
    const lo = Math.floor(srcIdx);
    const hi = Math.min(input.length - 1, lo + 1);
    const frac = srcIdx - lo;
    out[i] = input[lo] * (1 - frac) + input[hi] * frac;
  }
  return out;
}

function concatChunks(chunks: Float32Array[], totalLength: number): Float32Array<ArrayBuffer> {
  const buf = new ArrayBuffer(totalLength * 4);
  const out = new Float32Array(buf);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export function useVoiceAyahReveal({
  enabled,
  riwayah,
  targetStep,
  pauseForSpeaker = false,
  onAyahMatched,
}: UseVoiceAyahRevealOptions): UseVoiceAyahRevealResult {
  const [modelState, setModelState] = useState<VoiceModelState>('idle');
  const [isModelCached, setIsModelCached] = useState<boolean | null>(null);
  const [downloadPercent, setDownloadPercent] = useState<number>(0);
  const [listeningState, setListeningState] = useState<VoiceListeningState>('inactive');
  const [micActive, setMicActive] = useState<boolean>(false);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [ayahProgressPct, setAyahProgressPct] = useState<number>(0);
  const [lastScore, setLastScore] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const modelStateRef = useRef<VoiceModelState>('idle');
  const micActiveRef = useRef<boolean>(false);
  const pauseForSpeakerRef = useRef<boolean>(pauseForSpeaker);
  const speakerCooldownUntilRef = useRef<number>(0);
  const riwayahRef = useRef<TajweedModelRiwayah>(riwayah);
  const targetStepRef = useRef<VoiceTargetStep | null>(targetStep);
  const onAyahMatchedRef = useRef(onAyahMatched);

  // Audio capture refs
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const scriptNodeRef = useRef<ScriptProcessorNode | null>(null);
  const workletBlobUrlRef = useRef<string | null>(null);

  // VAD & Utterance buffer refs
  const preRollRef = useRef<Float32Array>(new Float32Array(0));
  const utteranceChunksRef = useRef<Float32Array[]>([]);
  const utteranceSamplesRef = useRef<number>(0);
  const speechSamplesRef = useRef<number>(0);
  const isSpeakingRef = useRef<boolean>(false);
  const lastSpeechAtMsRef = useRef<number>(0);
  const lastInferAtMsRef = useRef<number>(0);
  const inferInFlightRef = useRef<boolean>(false);
  const requestSeqRef = useRef<number>(0);
  const pendingMetaRef = useRef<
    Map<number, { ayahKey: string; bufferSamples: number; wasPauseTrigger: boolean }>
  >(new Map());
  const noiseFloorRef = useRef<number>(0.008);
  const uiLevelTickRef = useRef<number>(0);

  riwayahRef.current = riwayah;
  onAyahMatchedRef.current = onAyahMatched;

  useEffect(() => {
    const prev = pauseForSpeakerRef.current;
    pauseForSpeakerRef.current = pauseForSpeaker;
    if (prev && !pauseForSpeaker) {
      speakerCooldownUntilRef.current = Date.now() + 380;
    }
    if (pauseForSpeaker && micActiveRef.current) {
      setListeningState('paused_speaker');
    } else if (!pauseForSpeaker && micActiveRef.current) {
      setListeningState('listening');
    }
  }, [pauseForSpeaker]);

  const resetUtterance = useCallback(() => {
    utteranceChunksRef.current = [];
    utteranceSamplesRef.current = 0;
    speechSamplesRef.current = 0;
    isSpeakingRef.current = false;
    preRollRef.current = new Float32Array(0);
    setAyahProgressPct(0);
  }, []);

  // Reset buffered audio whenever the target Ayah changes manually or after reveal
  useEffect(() => {
    const prevKey = targetStepRef.current?.ayahKey;
    targetStepRef.current = targetStep;
    if (prevKey !== targetStep?.ayahKey) {
      setAyahProgressPct(0);
    }
  }, [targetStep]);

  const dispatchInference = useCallback((wasPauseTrigger: boolean) => {
    const worker = workerRef.current;
    const step = targetStepRef.current;
    if (
      !worker ||
      !step ||
      modelStateRef.current !== 'ready' ||
      inferInFlightRef.current ||
      utteranceSamplesRef.current < MIN_SPEECH_SAMPLES
    ) {
      return;
    }

    const expectedSkeleton =
      riwayahRef.current === 'warsh'
        ? step.expectedSkeletons.warsh
        : step.expectedSkeletons.hafs;
    if (!expectedSkeleton) return;

    const audio = concatChunks(utteranceChunksRef.current, utteranceSamplesRef.current);
    const reqId = ++requestSeqRef.current;
    inferInFlightRef.current = true;
    lastInferAtMsRef.current = Date.now();
    pendingMetaRef.current.set(reqId, {
      ayahKey: step.ayahKey,
      bufferSamples: audio.length,
      wasPauseTrigger,
    });
    setListeningState('analyzing');

    const msg: TajweedWorkerRequest = {
      type: 'infer_ayah',
      requestId: reqId,
      ayahKey: step.ayahKey,
      audioBuffer: audio.buffer,
      riwayah: riwayahRef.current,
      expectedSkeleton,
    };
    worker.postMessage(msg, [audio.buffer]);
  }, []);

  const ensureWorker = useCallback((): Worker => {
    if (workerRef.current) return workerRef.current;

    const worker = new Worker(
      new URL('../../infrastructure/recitation/tajweed-worker.ts', import.meta.url),
      { type: 'module' }
    );

    worker.addEventListener('message', (ev: MessageEvent<TajweedWorkerResponse>) => {
      const msg = ev.data;
      if (msg.type === 'cache_status') {
        setIsModelCached(msg.isCached);
        try {
          if (msg.isCached) localStorage.setItem(MODEL_CACHED_STORAGE_KEY, '1');
          else localStorage.removeItem(MODEL_CACHED_STORAGE_KEY);
        } catch {}
        // Pre-warm ONNX session immediately from local Cache API (zero network download)
        if (msg.isCached && modelStateRef.current === 'idle') {
          modelStateRef.current = 'initializing';
          setModelState('initializing');
          worker.postMessage({ type: 'init_model' } satisfies TajweedWorkerRequest);
        }
        return;
      }
      if (msg.type === 'model_progress') {
        modelStateRef.current = 'downloading';
        setModelState('downloading');
        setDownloadPercent(msg.percent);
        return;
      }
      if (msg.type === 'model_ready') {
        modelStateRef.current = 'ready';
        setModelState('ready');
        setIsModelCached(true);
        try {
          localStorage.setItem(MODEL_CACHED_STORAGE_KEY, '1');
        } catch {}
        setDownloadPercent(100);
        setErrorMsg(null);
        if (micActiveRef.current) {
          setListeningState(pauseForSpeakerRef.current ? 'paused_speaker' : 'listening');
        }
        return;
      }
      if (msg.type === 'model_error') {
        modelStateRef.current = 'error';
        setModelState('error');
        setErrorMsg(msg.message);
        return;
      }

      if (msg.type === 'infer_result') {
        inferInFlightRef.current = false;
        const meta = pendingMetaRef.current.get(msg.requestId);
        pendingMetaRef.current.delete(msg.requestId);

        const activeStep = targetStepRef.current;
        if (!activeStep || activeStep.ayahKey !== msg.ayahKey) {
          if (micActiveRef.current) {
            setListeningState(pauseForSpeakerRef.current ? 'paused_speaker' : 'listening');
          }
          return;
        }

        setLastScore(msg.score);

        // During continuous speech (before a pause), enforce stricter tail+score check so
        // an Ayah never reveals before the final words are actually spoken.
        const confirmedMatch =
          msg.isMatch &&
          (meta?.wasPauseTrigger || (msg.tailScore >= 0.72 && msg.score >= 0.75));

        if (confirmedMatch) {
          setAyahProgressPct(100);
          setListeningState('matched');

          // Only carry over a trailing slice if the user already spoke phonemes past the end of this Ayah
          const hasNextAyahSpillover =
            isSpeakingRef.current &&
            Date.now() - lastSpeechAtMsRef.current < 300 &&
            msg.heardSkeletonLength - msg.matchedHeardEndIndex >= 2;

          if (hasNextAyahSpillover) {
            const fullBuf = concatChunks(
              utteranceChunksRef.current,
              utteranceSamplesRef.current
            );
            const keepSamples = Math.min(fullBuf.length, Math.floor(0.55 * TARGET_SR));
            const tail = fullBuf.slice(fullBuf.length - keepSamples);
            utteranceChunksRef.current = tail.length > 0 ? [tail] : [];
            utteranceSamplesRef.current = tail.length;
            speechSamplesRef.current = tail.length;
          } else {
            utteranceChunksRef.current = [];
            utteranceSamplesRef.current = 0;
            speechSamplesRef.current = 0;
            isSpeakingRef.current = false;
            preRollRef.current = new Float32Array(0);
          }

          onAyahMatchedRef.current(msg.ayahKey, msg.score);
          setTimeout(() => {
            if (micActiveRef.current) {
              setAyahProgressPct(0);
              setListeningState(pauseForSpeakerRef.current ? 'paused_speaker' : 'listening');
            }
          }, 550);
          return;
        }

        const pct = Math.round(msg.progressRatio * 100);
        setAyahProgressPct(pct);

        if (meta?.wasPauseTrigger && msg.progressRatio < 0.3 && meta.bufferSamples >= TARGET_SR) {
          // Clear stale mismatched attempt after full pause so retry starts fresh
          setListeningState('mismatch');
          utteranceChunksRef.current = [];
          utteranceSamplesRef.current = 0;
          speechSamplesRef.current = 0;
          isSpeakingRef.current = false;
          preRollRef.current = new Float32Array(0);
        } else if (micActiveRef.current) {
          setListeningState(
            pauseForSpeakerRef.current
              ? 'paused_speaker'
              : isSpeakingRef.current
              ? 'speech'
              : 'listening'
          );
        }
        return;
      }

      if (msg.type === 'infer_error') {
        inferInFlightRef.current = false;
        pendingMetaRef.current.delete(msg.requestId);
        if (micActiveRef.current) {
          setListeningState('listening');
        }
      }
    });

    workerRef.current = worker;
    return worker;
  }, []);

  // Check cache status as soon as Voice mode is opened (or immediately if previously cached)
  useEffect(() => {
    let previouslyCached = false;
    try {
      previouslyCached = localStorage.getItem(MODEL_CACHED_STORAGE_KEY) === '1';
    } catch {}

    if (!enabled && !previouslyCached) return;
    const worker = ensureWorker();
    if (isModelCached === null) {
      worker.postMessage({ type: 'check_cache' } satisfies TajweedWorkerRequest);
    }
  }, [enabled, ensureWorker, isModelCached]);

  const stopListening = useCallback(() => {
    micActiveRef.current = false;
    setMicActive(false);
    setMicLevel(0);
    setListeningState('inactive');
    resetUtterance();

    try {
      workletNodeRef.current?.disconnect();
    } catch {}
    workletNodeRef.current = null;

    try {
      scriptNodeRef.current?.disconnect();
    } catch {}
    scriptNodeRef.current = null;

    if (workletBlobUrlRef.current) {
      URL.revokeObjectURL(workletBlobUrlRef.current);
      workletBlobUrlRef.current = null;
    }

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }

    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, [resetUtterance]);

  // Stop mic when voice mode is disabled or component unmounts
  useEffect(() => {
    if (!enabled && micActiveRef.current) {
      stopListening();
    }
  }, [enabled, stopListening]);

  useEffect(() => {
    return () => {
      stopListening();
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, [stopListening]);

  const handleAudioFrame = useCallback(
    (rawFrame: Float32Array, sourceRate: number) => {
      if (!micActiveRef.current) return;

      if (pauseForSpeakerRef.current || Date.now() < speakerCooldownUntilRef.current) {
        setMicLevel(0);
        return;
      }

      const pcm16k = resampleLinearTo16k(rawFrame, sourceRate);
      if (pcm16k.length === 0) return;

      let sumSq = 0;
      for (let i = 0; i < pcm16k.length; i++) {
        sumSq += pcm16k[i] * pcm16k[i];
      }
      const rms = Math.sqrt(sumSq / pcm16k.length);

      const now = Date.now();
      if (now - uiLevelTickRef.current > 70) {
        uiLevelTickRef.current = now;
        setMicLevel(Math.min(1, rms * 10));
      }

      const threshold = Math.max(0.011, noiseFloorRef.current * 2.6);
      const isFrameSpeech = rms >= threshold;

      if (!isSpeakingRef.current && !isFrameSpeech) {
        // Adapt noise floor slowly during silence
        noiseFloorRef.current = noiseFloorRef.current * 0.96 + rms * 0.04;
        // Maintain rolling 0.35s pre-roll buffer
        const merged = new Float32Array(
          Math.min(PRE_ROLL_SAMPLES, preRollRef.current.length + pcm16k.length)
        );
        const keepOld = Math.max(0, merged.length - pcm16k.length);
        if (keepOld > 0 && preRollRef.current.length >= keepOld) {
          merged.set(preRollRef.current.subarray(preRollRef.current.length - keepOld), 0);
        }
        const copyLen = Math.min(pcm16k.length, merged.length);
        merged.set(pcm16k.subarray(pcm16k.length - copyLen), merged.length - copyLen);
        preRollRef.current = merged;
        return;
      }

      if (!isSpeakingRef.current && isFrameSpeech) {
        isSpeakingRef.current = true;
        lastSpeechAtMsRef.current = now;
        setListeningState('speech');
        if (preRollRef.current.length > 0 && utteranceSamplesRef.current === 0) {
          utteranceChunksRef.current.push(preRollRef.current);
          utteranceSamplesRef.current += preRollRef.current.length;
          preRollRef.current = new Float32Array(0);
        }
      }

      if (isFrameSpeech) {
        lastSpeechAtMsRef.current = now;
        speechSamplesRef.current += pcm16k.length;
        if (!inferInFlightRef.current) {
          setListeningState('speech');
        }
      }

      // Append frame to active utterance buffer (capped at 28s sliding window)
      utteranceChunksRef.current.push(pcm16k);
      utteranceSamplesRef.current += pcm16k.length;

      while (utteranceSamplesRef.current > MAX_UTTERANCE_SAMPLES && utteranceChunksRef.current.length > 1) {
        const dropped = utteranceChunksRef.current.shift()!;
        utteranceSamplesRef.current -= dropped.length;
      }

      const silenceMs = now - lastSpeechAtMsRef.current;

      // Trigger A: natural pause at end of Ayah / phrase
      if (
        !isFrameSpeech &&
        silenceMs >= PAUSE_TRIGGER_MS &&
        speechSamplesRef.current >= MIN_SPEECH_SAMPLES &&
        now - lastInferAtMsRef.current >= 500
      ) {
        dispatchInference(true);
        return;
      }

      // Trigger B: continuous recitation without pausing (Hadr / Wasl)
      if (
        speechSamplesRef.current >= CONTINUOUS_MIN_SAMPLES &&
        now - lastInferAtMsRef.current >= CONTINUOUS_CHECK_INTERVAL_MS
      ) {
        dispatchInference(false);
      }
    },
    [dispatchInference]
  );

  const startListening = useCallback(async () => {
    setErrorMsg(null);
    const worker = ensureWorker();

    if (modelStateRef.current !== 'ready') {
      modelStateRef.current = isModelCached ? 'initializing' : 'downloading';
      setModelState(modelStateRef.current);
      worker.postMessage({ type: 'init_model' } satisfies TajweedWorkerRequest);
    }

    if (micActiveRef.current) return;

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('المتصفح لا يدعم التقاط الصوت عبر الميكروفون (getUserMedia).');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx({ sampleRate: TARGET_SR });
      audioCtxRef.current = audioCtx;
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }

      const source = audioCtx.createMediaStreamSource(stream);
      const actualRate = audioCtx.sampleRate;

      if (audioCtx.audioWorklet) {
        const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
        const blobUrl = URL.createObjectURL(blob);
        workletBlobUrlRef.current = blobUrl;
        await audioCtx.audioWorklet.addModule(blobUrl);

        const workletNode = new AudioWorkletNode(audioCtx, 'shatibi-pcm-capture');
        workletNode.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
          handleAudioFrame(new Float32Array(e.data), actualRate);
        };
        source.connect(workletNode);
        // Connect to a silent gain node so Chrome keeps pulling audio frames without speaker loopback
        const zeroGain = audioCtx.createGain();
        zeroGain.gain.value = 0;
        workletNode.connect(zeroGain);
        zeroGain.connect(audioCtx.destination);
        workletNodeRef.current = workletNode;
      } else {
        const scriptNode = audioCtx.createScriptProcessor(2048, 1, 1);
        scriptNode.onaudioprocess = (ev) => {
          const ch0 = ev.inputBuffer.getChannelData(0);
          handleAudioFrame(new Float32Array(ch0), actualRate);
        };
        source.connect(scriptNode);
        const zeroGain = audioCtx.createGain();
        zeroGain.gain.value = 0;
        scriptNode.connect(zeroGain);
        zeroGain.connect(audioCtx.destination);
        scriptNodeRef.current = scriptNode;
      }

      micActiveRef.current = true;
      setMicActive(true);
      setListeningState(
        pauseForSpeakerRef.current ? 'paused_speaker' : 'listening'
      );
    } catch (err) {
      stopListening();
      const name = (err as Error)?.name;
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setErrorMsg('يرجى السماح بالوصول إلى الميكروفون لتفعيل التسميع الصوتي.');
      } else {
        setErrorMsg((err as Error)?.message || 'تعذّر فتح الميكروفون.');
      }
    }
  }, [ensureWorker, handleAudioFrame, isModelCached, stopListening]);

  return {
    modelState,
    isModelCached,
    downloadPercent,
    listeningState,
    micActive,
    micLevel,
    ayahProgressPct,
    lastScore,
    errorMsg,
    startListening,
    stopListening,
    resetUtterance,
  };
}
