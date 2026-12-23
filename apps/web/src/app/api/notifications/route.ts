import fs from 'fs/promises';
import path from 'path';
import { NextResponse } from 'next/server';
import {
  filterRelevantNotifications,
  isValidNotificationsFeed,
} from '@/domain/notifications/types';

export const dynamic = 'force-dynamic';

const DEFAULT_NOTIFICATIONS_RAW_URL =
  'https://raw.githubusercontent.com/neon-x-hub/shatibi/main/notifications/notifications.json';

async function getWebAppVersion(): Promise<string> {
  try {
    const raw = await fs.readFile(path.join(process.cwd(), 'package.json'), 'utf8');
    const pkg = JSON.parse(raw) as { version?: unknown };
    return typeof pkg.version === 'string' ? pkg.version : '0.1.0';
  } catch {
    return '0.1.0';
  }
}

export async function GET() {
  const currentVersion = await getWebAppVersion();
  const feedUrl = process.env.SHATIBI_NOTIFICATIONS_URL?.trim() || DEFAULT_NOTIFICATIONS_RAW_URL;

  try {
    const res = await fetch(feedUrl, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      return NextResponse.json({
        status: 'unreachable',
        currentVersion,
        notifications: [],
        error: `HTTP ${res.status}`,
      });
    }

    const data = (await res.json()) as unknown;
    if (!isValidNotificationsFeed(data)) {
      return NextResponse.json({
        status: 'unreachable',
        currentVersion,
        notifications: [],
        error: 'INVALID_FEED_SCHEMA',
      });
    }

    const notifications = filterRelevantNotifications(data, {
      target: 'web',
      currentVersion,
    });

    return NextResponse.json({
      status: 'ok',
      currentVersion,
      generatedAt: data.generatedAt,
      notifications,
    });
  } catch (err) {
    return NextResponse.json({
      status: 'unreachable',
      currentVersion,
      notifications: [],
      error: err instanceof Error ? err.message : 'FETCH_FAILED',
    });
  }
}
