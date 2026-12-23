import { describe, expect, it } from 'vitest';
import {
  filterRelevantNotifications,
  isValidNotificationsFeed,
  NotificationsFeed,
  resolveLocalizedNotificationText,
} from '@/domain/notifications/types';

describe('Web Notification Schema & Filtering', () => {
  const sampleFeed: NotificationsFeed = {
    schemaVersion: 1,
    generatedAt: '2026-12-23T20:00:00.000Z',
    notifications: [
      {
        id: 'web-0.2.0',
        kind: 'release',
        severity: 'update',
        targets: ['web', 'desktop'],
        app: 'web',
        version: '0.2.0',
        versionRange: { lt: '0.2.0' },
        title: { ar: 'تحديث 0.2.0', en: 'Update 0.2.0' },
        body: { ar: 'تحسينات في الأداء.' },
        publishedAt: '2026-12-23T20:00:00.000Z',
        expiresAt: null,
      },
      {
        id: 'mobile-only',
        kind: 'release',
        severity: 'info',
        targets: ['mobile'],
        title: { ar: 'تحديث الجوال' },
        body: { ar: 'نسخة Flutter' },
        publishedAt: '2026-12-23T21:00:00.000Z',
        expiresAt: null,
      },
      {
        id: 'expired-item',
        kind: 'announcement',
        severity: 'info',
        targets: ['all'],
        title: { ar: 'منتهي' },
        body: { ar: 'إعلان قديم' },
        publishedAt: '2026-12-01T00:00:00.000Z',
        expiresAt: '2026-12-10T00:00:00.000Z',
      },
      {
        id: 'all-announcement',
        kind: 'content',
        severity: 'important',
        targets: ['all'],
        title: { ar: 'مصحف جديد' },
        body: { ar: 'تمت إضافة مصحف جديد.' },
        publishedAt: '2026-12-22T12:00:00.000Z',
        expiresAt: '2027-01-30T00:00:00.000Z',
      },
    ],
  };

  it('validates feed schema structure and resolves localized strings with Arabic fallback', () => {
    expect(isValidNotificationsFeed(sampleFeed)).toBe(true);
    expect(isValidNotificationsFeed({ schemaVersion: 2, notifications: [] })).toBe(false);

    expect(resolveLocalizedNotificationText({ ar: 'نص عربي', en: 'English' }, 'en')).toBe(
      'English'
    );
    expect(resolveLocalizedNotificationText({ ar: 'نص عربي' }, 'fr')).toBe('نص عربي');
  });

  it('filters by target, versionRange, and expiry, sorted newest-first', () => {
    const nowMs = Date.parse('2026-12-23T21:30:00.000Z');

    // Web v0.1.0 sees both web-0.2.0 (since 0.1.0 < 0.2.0) and all-announcement
    const forOldWeb = filterRelevantNotifications(sampleFeed, {
      target: 'web',
      currentVersion: '0.1.0',
      nowMs,
    });
    expect(forOldWeb.map((n) => n.id)).toEqual(['web-0.2.0', 'all-announcement']);

    // Web v0.2.0 no longer needs web-0.2.0 update notification
    const forUpdatedWeb = filterRelevantNotifications(sampleFeed, {
      target: 'web',
      currentVersion: '0.2.0',
      nowMs,
    });
    expect(forUpdatedWeb.map((n) => n.id)).toEqual(['all-announcement']);

    // Mobile sees mobile-only and all-announcement
    const forMobile = filterRelevantNotifications(sampleFeed, {
      target: 'mobile',
      currentVersion: '0.1.0',
      nowMs,
    });
    expect(forMobile.map((n) => n.id)).toEqual(['mobile-only', 'all-announcement']);
  });
});
