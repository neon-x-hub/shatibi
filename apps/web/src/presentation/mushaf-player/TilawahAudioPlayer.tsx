'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';

type RepeatMode = 'off' | 3 | 5 | 'inf';

const REPEAT_SEQUENCE: RepeatMode[] = ['off', 3, 5, 'inf'];
const SPEED_SEQUENCE = [0.75, 1.0, 1.25] as const;

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export interface TilawahAudioPlayerProps {
  audioUrl: string | null;
  reciterNameAr: string;
  riwayahLabelAr: string;
  isRiwayahMatch?: boolean;
  surahNameAr?: string;
  ayahNumber: number;
}

export function TilawahAudioPlayer({
  audioUrl,
  reciterNameAr,
  riwayahLabelAr,
  isRiwayahMatch = true,
  surahNameAr,
  ayahNumber,
}: TilawahAudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1.0);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [completedPlays, setCompletedPlays] = useState<number>(0);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Reset playback counters when switching to a different Ayah audio URL
  useEffect(() => {
    setIsPlaying(false);
    setIsBuffering(false);
    setCurrentTime(0);
    setDuration(0);
    setCompletedPlays(0);
    setLoadError(null);
  }, [audioUrl]);

  // Keep playbackRate & volume synced whenever audio element updates
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = playbackRate;
    el.volume = volume;
    el.muted = isMuted;
  }, [audioUrl, isMuted, playbackRate, volume]);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el || !audioUrl) return;
    setLoadError(null);

    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      try {
        setIsBuffering(true);
        el.playbackRate = playbackRate;
        await el.play();
        setIsPlaying(true);
      } catch {
        setLoadError('تعذّر تشغيل الملف الصوتي. تحقّق من الاتصال بالإنترنت.');
        setIsPlaying(false);
      } finally {
        setIsBuffering(false);
      }
    }
  };

  const handleRestart = async () => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0;
    setCurrentTime(0);
    setCompletedPlays(0);
    if (!isPlaying) {
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        // ignore
      }
    }
  };

  const handleSeekClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = audioRef.current;
    const bar = trackRef.current;
    if (!el || !bar || !duration) return;

    const rect = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const nextTime = ratio * duration;
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const handleEnded = async () => {
    const el = audioRef.current;
    if (!el) return;

    if (repeatMode === 'inf') {
      el.currentTime = 0;
      await el.play().catch(() => {});
      return;
    }

    if (typeof repeatMode === 'number') {
      const nextCount = completedPlays + 1;
      if (nextCount < repeatMode) {
        setCompletedPlays(nextCount);
        el.currentTime = 0;
        await el.play().catch(() => {});
        return;
      }
    }

    setCompletedPlays(0);
    setIsPlaying(false);
    setCurrentTime(0);
  };

  const cycleRepeatMode = () => {
    const idx = REPEAT_SEQUENCE.indexOf(repeatMode);
    const next = REPEAT_SEQUENCE[(idx + 1) % REPEAT_SEQUENCE.length];
    setRepeatMode(next);
    setCompletedPlays(0);
  };

  const cycleSpeed = () => {
    const idx = SPEED_SEQUENCE.indexOf(playbackRate as (typeof SPEED_SEQUENCE)[number]);
    const next = SPEED_SEQUENCE[(idx + 1) % SPEED_SEQUENCE.length];
    setPlaybackRate(next);
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const repeatLabel =
    repeatMode === 'off'
      ? 'تكرار: إيقاف'
      : repeatMode === 'inf'
      ? 'تكرار: مستمر ∞'
      : `تكرار: ${completedPlays + 1}/${repeatMode}`;

  return (
    <div className="tilawah-player-card">
      {/* Important: Standard HTML5 <audio> WITHOUT crossOrigin attribute so EveryAyah plays without CORS errors */}
      {audioUrl && (
        <audio
          ref={audioRef}
          key={audioUrl}
          src={audioUrl}
          preload="metadata"
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
          onWaiting={() => setIsBuffering(true)}
          onCanPlay={() => setIsBuffering(false)}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={handleEnded}
          onError={() => {
            setIsBuffering(false);
            setIsPlaying(false);
            setLoadError('تعذّر تحميل التلاوة الصوتية لهذه الآية.');
          }}
        />
      )}

      {/* Top Reciter Banner */}
      <div className="tilawah-player-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
            <span style={{ fontWeight: 800, fontSize: 16 }}>{reciterNameAr}</span>
            {isRiwayahMatch && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 11,
                  padding: '2px 8px',
                  borderRadius: 999,
                  background: 'rgba(251, 249, 244, 0.16)',
                  color: '#F0CE7E',
                }}
              >
                <CheckCircle2 size={11} />
                مطابق للرواية
              </span>
            )}
          </div>
          <div style={{ fontSize: 12.5, opacity: 0.86 }}>{riwayahLabelAr}</div>
        </div>

        {/* Live Animated Equalizer Bars */}
        <div
          className="tilawah-eq"
          data-playing={isPlaying}
          aria-hidden="true"
          title={isPlaying ? 'جاري التلاوة' : 'متوقف'}
        >
          <span className="tilawah-eq-bar" />
          <span className="tilawah-eq-bar" />
          <span className="tilawah-eq-bar" />
          <span className="tilawah-eq-bar" />
        </div>
      </div>

      {/* Body: Verse Pill, Scrubber & Controls */}
      <div style={{ padding: '16px 18px', background: 'var(--bg)' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 12.5,
            color: 'var(--muted)',
            marginBottom: 12,
          }}
        >
          <span>
            {surahNameAr ? `سورة ${surahNameAr}` : 'الموضع المحدد'} • الآية {ayahNumber}
          </span>
          <button
            type="button"
            onClick={cycleRepeatMode}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '3px 9px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 700,
              border: '1px solid var(--border)',
              background: repeatMode !== 'off' ? 'var(--accent-soft)' : 'var(--surface)',
              color: repeatMode !== 'off' ? 'var(--primary)' : 'var(--muted)',
            }}
            title="تبديل وضع تكرار الآية لتثبيت الحفظ"
          >
            <Repeat size={12} />
            {repeatLabel}
          </button>
        </div>

        {/* Scrubber Timeline (LTR so progress fills naturally from 0:00 -> duration) */}
        <div dir="ltr" style={{ marginBottom: 16 }}>
          <div
            ref={trackRef}
            className="tilawah-scrubber-track"
            onClick={handleSeekClick}
            role="slider"
            aria-label="شريط تقدّم التلاوة"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(currentTime)}
          >
            <div
              className="tilawah-scrubber-fill"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 11.5,
              color: 'var(--muted)',
              marginTop: 6,
              fontVariantNumeric: 'tabular-nums',
              fontWeight: 600,
            }}
          >
            <span>{formatTime(currentTime)}</span>
            <span>{duration > 0 ? formatTime(duration) : '--:--'}</span>
          </div>
        </div>

        {/* Main Transport Controls Row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          {/* Speed & Restart */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ height: 34, padding: '0 10px', fontSize: 12.5, minWidth: 54 }}
              onClick={cycleSpeed}
              title="تغيير سرعة التلاوة"
            >
              {playbackRate}×
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ height: 34, width: 34, padding: 0 }}
              onClick={handleRestart}
              disabled={!audioUrl}
              title="إعادة التلاوة من بداية الآية"
            >
              <RotateCcw size={15} />
            </button>
          </div>

          {/* Center Primary Play/Pause Button */}
          <button
            type="button"
            className="tilawah-play-btn"
            disabled={!audioUrl}
            onClick={togglePlay}
            aria-label={isPlaying ? 'إيقاف التلاوة مؤقتاً' : 'تشغيل التلاوة'}
          >
            {isBuffering ? (
              <Loader2 size={22} className="spin-icon" />
            ) : isPlaying ? (
              <Pause size={22} />
            ) : (
              <Play size={22} style={{ marginLeft: 2 }} />
            )}
          </button>

          {/* Volume Control */}
          <div dir="ltr" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ height: 32, width: 32, padding: 0 }}
              onClick={() => setIsMuted((m) => !m)}
              title={isMuted ? 'إلغاء كتم الصوت' : 'كتم الصوت'}
            >
              {isMuted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              aria-label="مستوى الصوت"
              className="tilawah-volume-slider"
              onChange={(e) => {
                const v = Number(e.target.value);
                setVolume(v);
                if (v > 0 && isMuted) setIsMuted(false);
              }}
            />
          </div>
        </div>

        {loadError && (
          <div
            style={{
              marginTop: 12,
              padding: '8px 12px',
              borderRadius: 8,
              background: 'var(--danger-soft)',
              color: 'var(--danger)',
              fontSize: 12.5,
              textAlign: 'center',
            }}
          >
            {loadError}
          </div>
        )}
      </div>
    </div>
  );
}
