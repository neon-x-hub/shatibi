'use client';

import React, { useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Bookmark, BookMarked, Plus, Trash2 } from 'lucide-react';
import { MushafBookmark } from '@/domain/deck/entities';

export interface MushafBookmarksPopoverProps {
  bookmarks: MushafBookmark[];
  rightPageNumber?: number;
  leftPageNumber?: number;
  selectedTarget: { surah: number; ayah: number } | null;
  selectedAyahPage: number;
  onTogglePageBookmark: (canonicalPage: number, label?: string) => Promise<void>;
  onToggleAyahBookmark: (
    surah: number,
    ayah: number,
    canonicalPage: number,
    label?: string
  ) => Promise<void>;
  onDeleteBookmark: (bookmarkId: string) => Promise<void>;
  onSelectBookmark: (bookmark: MushafBookmark) => void;
}

/**
 * Toolbar popover for saving, navigating, and deleting Mushaf page & ayah bookmarks.
 */
export function MushafBookmarksPopover({
  bookmarks,
  rightPageNumber,
  leftPageNumber,
  selectedTarget,
  selectedAyahPage,
  onTogglePageBookmark,
  onToggleAyahBookmark,
  onDeleteBookmark,
  onSelectBookmark,
}: MushafBookmarksPopoverProps) {
  const [open, setOpen] = useState(false);
  const [bookmarkLabel, setBookmarkLabel] = useState('');

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="btn btn-secondary"
          style={{ height: 32, padding: '0 10px', fontSize: 13 }}
          title="إدارة العلامات المحفوظة"
        >
          <Bookmark
            size={14}
            color={bookmarks.length > 0 ? 'var(--accent)' : 'currentColor'}
            fill={bookmarks.length > 0 ? 'var(--accent)' : 'none'}
          />
          <span>العلامات</span>
          {bookmarks.length > 0 && (
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                padding: '1px 6px',
                borderRadius: 999,
                background: 'var(--elevated)',
                color: 'var(--primary)',
              }}
            >
              {bookmarks.length}
            </span>
          )}
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          className="radix-popover-content"
          align="end"
          sideOffset={8}
          dir="rtl"
          style={{ width: 310, padding: 12 }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 10,
            }}
          >
            <span style={{ fontWeight: 800, fontSize: 13.5, color: 'var(--primary)' }}>
              علامات المصحف
            </span>
            <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
              {bookmarks.length} محفوظة
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              padding: 8,
              marginBottom: 10,
              borderRadius: 'var(--radius-sm)',
              background: 'var(--bg)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <input
              type="text"
              className="input-field"
              placeholder="ملاحظة قصيرة (اختياري)..."
              value={bookmarkLabel}
              onChange={(e) => setBookmarkLabel(e.target.value)}
              maxLength={60}
              style={{ height: 30, fontSize: 12.5, padding: '4px 9px' }}
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {rightPageNumber !== undefined && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 28, padding: '0 8px', fontSize: 12, flex: 1 }}
                  onClick={async () => {
                    await onTogglePageBookmark(rightPageNumber, bookmarkLabel);
                    setBookmarkLabel('');
                  }}
                >
                  <Plus size={13} />
                  ص {rightPageNumber}
                </button>
              )}
              {leftPageNumber !== undefined && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 28, padding: '0 8px', fontSize: 12, flex: 1 }}
                  onClick={async () => {
                    await onTogglePageBookmark(leftPageNumber, bookmarkLabel);
                    setBookmarkLabel('');
                  }}
                >
                  <Plus size={13} />
                  ص {leftPageNumber}
                </button>
              )}
              {selectedTarget && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 28, padding: '0 8px', fontSize: 12, width: '100%' }}
                  onClick={async () => {
                    await onToggleAyahBookmark(
                      selectedTarget.surah,
                      selectedTarget.ayah,
                      selectedAyahPage,
                      bookmarkLabel
                    );
                    setBookmarkLabel('');
                  }}
                >
                  <BookMarked size={13} color="var(--accent)" />
                  حفظ الآية {selectedTarget.surah}:{selectedTarget.ayah}
                </button>
              )}
            </div>
          </div>

          {bookmarks.length === 0 ? (
            <div
              style={{
                textAlign: 'center',
                padding: '14px 8px',
                fontSize: 12.5,
                color: 'var(--muted)',
              }}
            >
              لا توجد علامات محفوظة لهذا المصحف بعد.
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                maxHeight: 240,
                overflowY: 'auto',
              }}
            >
              {bookmarks.map((b) => (
                <div
                  key={b.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '6px 8px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--surface)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectBookmark(b);
                      setOpen(false);
                    }}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      border: 0,
                      background: 'transparent',
                      padding: 0,
                      textAlign: 'right',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    {b.kind === 'ayah' ? (
                      <BookMarked
                        size={14}
                        color="var(--accent)"
                        style={{ flexShrink: 0 }}
                      />
                    ) : (
                      <Bookmark
                        size={14}
                        color="var(--primary)"
                        style={{ flexShrink: 0 }}
                      />
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          color: 'var(--text)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {b.kind === 'ayah'
                          ? `${b.surahNameAr ? `سورة ${b.surahNameAr}` : `سورة ${b.surah}`} • الآية ${b.ayah}`
                          : `صفحة ${b.canonicalPage}`}
                      </div>
                      {(b.kind === 'ayah' || b.label) && (
                        <div
                          style={{
                            fontSize: 11.5,
                            color: 'var(--muted)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {b.kind === 'ayah' ? `ص ${b.canonicalPage}` : ''}
                          {b.kind === 'ayah' && b.label ? ' • ' : ''}
                          {b.label ?? ''}
                        </div>
                      )}
                    </div>
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => onDeleteBookmark(b.id)}
                    style={{
                      width: 26,
                      height: 26,
                      padding: 0,
                      color: 'var(--muted)',
                      flexShrink: 0,
                    }}
                    aria-label="حذف العلامة"
                    title="حذف العلامة"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
