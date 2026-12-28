'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { MushafSearchHit } from './mushaf-viewer-types';

export interface MushafSearchBoxProps {
  mushafId: string;
  onSelectResult: (result: MushafSearchHit) => void;
}

/**
 * Toolbar Quran search input + debounced result dropdown for preview mode.
 * Supports Ctrl/Cmd+K focus shortcut and Escape / outside-click dismissal.
 */
export function MushafSearchBox({ mushafId, onSelectResult }: MushafSearchBoxProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MushafSearchHit[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setTotal(0);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      fetch(`/api/mushafs/${mushafId}/search?q=${encodeURIComponent(trimmed)}&limit=30`, {
        signal: controller.signal,
      })
        .then(async (r) => (r.ok ? r.json() : { results: [], totalMatches: 0 }))
        .then((data) => {
          setResults(data.results ?? []);
          setTotal(data.totalMatches ?? 0);
          setLoading(false);
          setOpen(true);
        })
        .catch((err) => {
          if (err?.name !== 'AbortError') {
            setLoading(false);
          }
        });
    }, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [mushafId, query]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
        return;
      }
      if (e.key === 'Escape' && open) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  return (
    <div ref={boxRef} style={{ position: 'relative' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          height: 32,
          width: 230,
          padding: '0 8px',
          background: 'var(--bg)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-sm)',
        }}
      >
        {loading ? (
          <Loader2 size={14} className="spin-icon" color="var(--primary)" />
        ) : (
          <Search size={14} color="var(--muted)" style={{ flexShrink: 0 }} />
        )}
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => {
            if (query.trim()) setOpen(true);
          }}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="بحث آية، سورة، 2:255..."
          aria-label="البحث في المصحف"
          style={{
            flex: 1,
            minWidth: 0,
            border: 0,
            background: 'transparent',
            fontSize: 12.5,
            outline: 'none',
          }}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults([]);
              setOpen(false);
            }}
            aria-label="مسح البحث"
            style={{
              border: 0,
              background: 'transparent',
              padding: 2,
              display: 'inline-flex',
              color: 'var(--muted)',
            }}
          >
            <X size={13} />
          </button>
        )}
      </div>

      {open && query.trim().length > 0 && (
        <div
          dir="rtl"
          className="surface-card"
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            width: 360,
            maxWidth: '90vw',
            maxHeight: 380,
            overflowY: 'auto',
            padding: 8,
            zIndex: 65,
            boxShadow: 'var(--shadow-md)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '4px 8px 8px',
              borderBottom: '1px solid var(--border-subtle)',
              marginBottom: 6,
              fontSize: 12,
              color: 'var(--muted)',
            }}
          >
            <span>نتائج البحث</span>
            <span>{total} نتيجة</span>
          </div>

          {loading && results.length === 0 ? (
            <div style={{ padding: 16, textAlign: 'center', fontSize: 13, color: 'var(--muted)' }}>
              جاري البحث...
            </div>
          ) : results.length === 0 ? (
            <div style={{ padding: 16, textAlign: 'center', fontSize: 13, color: 'var(--muted)' }}>
              لم يُعثر على نتائج مطابقة.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {results.map((res, idx) => (
                <button
                  key={`${res.matchType}-${res.surah}-${res.ayah}-${res.canonicalPage}-${idx}`}
                  type="button"
                  onClick={() => {
                    onSelectResult(res);
                    setOpen(false);
                  }}
                  style={{
                    width: '100%',
                    textAlign: 'right',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid transparent',
                    background: 'transparent',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'var(--elevated)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent';
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--primary)' }}>
                      {res.matchType === 'page'
                        ? res.surahNameAr
                        : res.matchType === 'surah'
                        ? `سورة ${res.surahNameAr}`
                        : `سورة ${res.surahNameAr} • الآية ${res.ayah}`}
                    </span>
                    <span className="badge" style={{ fontSize: 11, padding: '1px 7px' }}>
                      ص {res.canonicalPage}
                    </span>
                  </div>
                  <div
                    style={{
                      fontSize: 13,
                      color: 'var(--text)',
                      lineHeight: 1.6,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {res.textAr}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
