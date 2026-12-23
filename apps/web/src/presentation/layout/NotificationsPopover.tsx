'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import * as Popover from '@radix-ui/react-popover';
import {
  AlertTriangle,
  Bell,
  BellOff,
  BookMarked,
  CheckCheck,
  ExternalLink,
  Info,
  Loader2,
  Megaphone,
  RefreshCw,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import {
  NotificationItem,
  NotificationKind,
  NotificationSeverity,
  resolveLocalizedNotificationText,
} from '@/domain/notifications/types';

const SEEN_STORAGE_KEY = 'shatibi.notifications.seenIds';

interface NotificationsApiResponse {
  status: 'ok' | 'unreachable';
  currentVersion: string;
  generatedAt?: string;
  notifications: NotificationItem[];
  error?: string;
}

const KIND_META: Record<
  NotificationKind,
  { labelAr: string; icon: React.ComponentType<{ size?: number }> }
> = {
  release: { labelAr: 'تحديث جديد', icon: Sparkles },
  announcement: { labelAr: 'إعلان', icon: Megaphone },
  content: { labelAr: 'محتوى جديد', icon: BookMarked },
  maintenance: { labelAr: 'صيانة', icon: AlertTriangle },
};

const SEVERITY_ACCENT: Record<
  NotificationSeverity,
  { border: string; badgeBg: string; badgeColor: string }
> = {
  info: {
    border: 'var(--border)',
    badgeBg: 'var(--elevated)',
    badgeColor: 'var(--text)',
  },
  update: {
    border: 'rgba(20, 78, 53, 0.35)',
    badgeBg: 'var(--success-soft)',
    badgeColor: 'var(--primary)',
  },
  important: {
    border: 'rgba(158, 42, 43, 0.38)',
    badgeBg: 'var(--danger-soft)',
    badgeColor: 'var(--danger)',
  },
};

function formatPublishedDateAr(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  try {
    return new Date(ts).toLocaleDateString('ar-DZ', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

function readSeenIdsFromStorage(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SEEN_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeSeenIdsToStorage(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(ids.slice(-100)));
  } catch {
    // Ignore storage quota errors
  }
}

function NotificationCard({
  item,
  isUnread,
  onNavigate,
}: {
  item: NotificationItem;
  isUnread: boolean;
  onNavigate: () => void;
}) {
  const kindMeta = KIND_META[item.kind] ?? { labelAr: 'إشعار', icon: Info };
  const KindIcon = kindMeta.icon;
  const severityStyle = SEVERITY_ACCENT[item.severity] ?? SEVERITY_ACCENT.info;

  const titleText = resolveLocalizedNotificationText(item.title, 'ar');
  const bodyText = resolveLocalizedNotificationText(item.body, 'ar');
  const dateLabel = formatPublishedDateAr(item.publishedAt);
  const actionUrl = item.action?.url;
  const isExternalAction = Boolean(
    actionUrl && (actionUrl.startsWith('https://') || actionUrl.startsWith('http://'))
  );

  return (
    <article
      style={{
        padding: '12px 13px',
        borderRadius: 'var(--radius-sm)',
        border: `1px solid ${isUnread ? 'var(--accent)' : severityStyle.border}`,
        background: isUnread ? 'rgba(196, 154, 69, 0.08)' : 'var(--bg)',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span
            className="badge"
            style={{
              fontSize: 11.5,
              padding: '2px 8px',
              background: severityStyle.badgeBg,
              color: severityStyle.badgeColor,
              borderColor: 'transparent',
            }}
          >
            <KindIcon size={12} />
            <span>{kindMeta.labelAr}</span>
          </span>

          {item.version && (
            <span className="badge" style={{ fontSize: 11, padding: '2px 7px' }}>
              v{item.version}
            </span>
          )}

          {isUnread && (
            <span
              className="badge"
              style={{
                fontSize: 11,
                padding: '2px 7px',
                background: 'var(--accent-soft)',
                color: 'var(--primary)',
                borderColor: 'rgba(196, 154, 69, 0.45)',
              }}
            >
              جديد
            </span>
          )}
        </div>

        {dateLabel && (
          <time
            dateTime={item.publishedAt}
            style={{ fontSize: 11.5, color: 'var(--muted)', whiteSpace: 'nowrap' }}
          >
            {dateLabel}
          </time>
        )}
      </div>

      <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 800, color: 'var(--text)' }}>
        {titleText}
      </h3>

      <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)', lineHeight: 1.65 }}>
        {bodyText}
      </p>

      {item.action && actionUrl && (
        <div style={{ marginTop: 2 }}>
          {isExternalAction ? (
            <a
              href={actionUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onNavigate}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontSize: 12.5,
                fontWeight: 700,
                color: 'var(--primary)',
              }}
            >
              <span>{resolveLocalizedNotificationText(item.action.label, 'ar')}</span>
              <ExternalLink size={12} />
            </a>
          ) : (
            <Link
              href={actionUrl}
              onClick={onNavigate}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontSize: 12.5,
                fontWeight: 700,
                color: 'var(--primary)',
              }}
            >
              <span>{resolveLocalizedNotificationText(item.action.label, 'ar')}</span>
            </Link>
          )}
        </div>
      )}
    </article>
  );
}

export function NotificationsPopover() {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<'ok' | 'unreachable'>('ok');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [seenIds, setSeenIds] = useState<string[]>([]);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/notifications', { cache: 'no-store' });
      if (!res.ok) {
        setStatus('unreachable');
        setNotifications([]);
        return;
      }
      const data = (await res.json()) as NotificationsApiResponse;
      setStatus(data.status === 'ok' ? 'ok' : 'unreachable');
      setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
    } catch {
      setStatus('unreachable');
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setSeenIds(readSeenIdsFromStorage());
    loadNotifications();
  }, [loadNotifications]);

  const seenSet = useMemo(() => new Set(seenIds), [seenIds]);

  const unreadIds = useMemo(
    () => notifications.filter((n) => !seenSet.has(n.id)).map((n) => n.id),
    [notifications, seenSet]
  );

  const hasUnread = unreadIds.length > 0;

  const markAllSeen = useCallback(() => {
    if (notifications.length === 0) return;
    const merged = Array.from(new Set([...seenIds, ...notifications.map((n) => n.id)]));
    setSeenIds(merged);
    writeSeenIdsToStorage(merged);
  }, [notifications, seenIds]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && open && hasUnread) {
      markAllSeen();
    }
    setOpen(nextOpen);
  };

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="btn btn-secondary"
          aria-label={hasUnread ? `الإشعارات (${unreadIds.length} جديد)` : 'الإشعارات'}
          title="الإشعارات والتحديثات"
          style={{
            position: 'relative',
            width: 38,
            padding: 0,
            background: open ? 'var(--elevated)' : undefined,
            borderColor: open ? 'var(--primary)' : undefined,
            color: open ? 'var(--primary)' : undefined,
          }}
        >
          <Bell size={17} />
          {hasUnread && (
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: -3,
                left: -3,
                width: 10,
                height: 10,
                borderRadius: '999px',
                background: 'var(--danger)',
                border: '2px solid var(--surface)',
                boxShadow: '0 0 0 1px rgba(158, 42, 43, 0.25)',
              }}
            />
          )}
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          className="radix-popover-content"
          side="bottom"
          align="end"
          sideOffset={8}
          style={{
            width: 390,
            maxWidth: 'calc(100vw - 24px)',
            padding: 0,
            overflow: 'hidden',
          }}
        >
          {/* Popup Header */}
          <div
            style={{
              padding: '11px 14px',
              borderBottom: '1px solid var(--border-subtle)',
              background: 'var(--surface)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Bell size={15} color="var(--primary)" />
              <span style={{ fontWeight: 800, fontSize: 14.5 }}>الإشعارات</span>
              {hasUnread && (
                <span
                  className="badge"
                  style={{
                    fontSize: 11,
                    padding: '1px 7px',
                    background: 'var(--danger-soft)',
                    color: 'var(--danger)',
                    borderColor: 'transparent',
                  }}
                >
                  {unreadIds.length} جديد
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {hasUnread && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={markAllSeen}
                  style={{ height: 28, padding: '0 8px', fontSize: 12 }}
                  title="تحديد الكل كمقروء"
                >
                  <CheckCheck size={13} />
                  <span>تحديد كمقروء</span>
                </button>
              )}

              <button
                type="button"
                className="btn btn-ghost"
                disabled={loading}
                onClick={loadNotifications}
                aria-label="تحديث الإشعارات"
                title="تحديث الإشعارات"
                style={{ width: 28, height: 28, padding: 0 }}
              >
                <RefreshCw size={14} className={loading ? 'spin-icon' : undefined} />
              </button>
            </div>
          </div>

          {/* Scrollable Body */}
          <div
            style={{
              maxHeight: 380,
              overflowY: 'auto',
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            {loading && notifications.length === 0 ? (
              <div
                style={{
                  padding: '28px 14px',
                  textAlign: 'center',
                  color: 'var(--muted)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 13.5,
                }}
              >
                <Loader2 size={20} className="spin-icon" color="var(--primary)" />
                <span>جاري التحقق من الإشعارات...</span>
              </div>
            ) : status === 'unreachable' ? (
              <div
                style={{
                  padding: '24px 14px',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <WifiOff size={24} color="var(--muted)" />
                <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--text)' }}>
                  تعذّر الوصول إلى الإشعارات عن بُعد
                </div>
                <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.65 }}>
                  لم يتمكن التطبيق من جلب سجل الإشعارات من GitHub حالياً. تحقّق من الاتصال بالإنترنت
                  أو حاول لاحقاً.
                </p>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={loadNotifications}
                  style={{ height: 32, padding: '0 12px', fontSize: 12.5, marginTop: 4 }}
                >
                  <RefreshCw size={13} />
                  <span>إعادة المحاولة</span>
                </button>
              </div>
            ) : notifications.length === 0 ? (
              <div
                style={{
                  padding: '26px 14px',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <BellOff size={24} color="var(--muted)" />
                <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--text)' }}>
                  لا توجد إشعارات متاحة حالياً
                </div>
                <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.65 }}>
                  أنت مطّلع على آخر المستجدات؛ ستظهر هنا التحديثات والإعلانات الجديدة عند توفّرها.
                </p>
              </div>
            ) : (
              notifications.map((item) => (
                <NotificationCard
                  key={item.id}
                  item={item}
                  isUnread={!seenSet.has(item.id)}
                  onNavigate={() => {
                    markAllSeen();
                    setOpen(false);
                  }}
                />
              ))
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
