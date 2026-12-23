export type NotificationKind = 'release' | 'announcement' | 'content' | 'maintenance';
export type NotificationSeverity = 'info' | 'update' | 'important';
export type NotificationTarget = 'web' | 'desktop' | 'mobile' | 'all';

export interface LocalizedNotificationText {
  ar: string;
  [lang: string]: string | undefined;
}

export interface NotificationVersionRange {
  lt?: string;
  lte?: string;
  gt?: string;
  gte?: string;
}

export interface NotificationAction {
  label: LocalizedNotificationText;
  url: string;
}

export interface NotificationItem {
  id: string;
  kind: NotificationKind;
  severity: NotificationSeverity;
  targets: NotificationTarget[];
  app?: 'web' | 'mobile' | 'all';
  version?: string;
  versionRange?: NotificationVersionRange;
  title: LocalizedNotificationText;
  body: LocalizedNotificationText;
  action?: NotificationAction;
  publishedAt: string;
  expiresAt?: string | null;
}

export interface NotificationsFeed {
  schemaVersion: 1;
  generatedAt: string;
  notifications: NotificationItem[];
}

const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

export function isValidNotificationsFeed(raw: unknown): raw is NotificationsFeed {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 1 || !Array.isArray(obj.notifications)) return false;
  return obj.notifications.every((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
    const n = item as Record<string, unknown>;
    const title = n.title as Record<string, unknown> | undefined;
    const body = n.body as Record<string, unknown> | undefined;
    return (
      typeof n.id === 'string' &&
      typeof n.kind === 'string' &&
      typeof n.severity === 'string' &&
      Array.isArray(n.targets) &&
      typeof title?.ar === 'string' &&
      typeof body?.ar === 'string' &&
      typeof n.publishedAt === 'string'
    );
  });
}

export function isNotificationActive(item: NotificationItem, nowMs: number = Date.now()): boolean {
  if (!item.expiresAt) return true;
  const exp = Date.parse(item.expiresAt);
  if (Number.isNaN(exp)) return true;
  return exp > nowMs;
}

export function matchesNotificationTarget(
  item: NotificationItem,
  target: 'web' | 'desktop' | 'mobile'
): boolean {
  return item.targets.includes('all') || item.targets.includes(target);
}

export function matchesNotificationVersion(
  item: NotificationItem,
  currentVersion: string
): boolean {
  if (!item.versionRange) return true;
  if (!SEMVER_RE.test(currentVersion)) return true;

  const { lt, lte, gt, gte } = item.versionRange;
  if (lt && SEMVER_RE.test(lt) && !(compareSemver(currentVersion, lt) < 0)) return false;
  if (lte && SEMVER_RE.test(lte) && !(compareSemver(currentVersion, lte) <= 0)) return false;
  if (gt && SEMVER_RE.test(gt) && !(compareSemver(currentVersion, gt) > 0)) return false;
  if (gte && SEMVER_RE.test(gte) && !(compareSemver(currentVersion, gte) >= 0)) return false;
  return true;
}

export function filterRelevantNotifications(
  feed: NotificationsFeed,
  options: {
    target: 'web' | 'desktop' | 'mobile';
    currentVersion: string;
    nowMs?: number;
  }
): NotificationItem[] {
  const nowMs = options.nowMs ?? Date.now();
  return feed.notifications
    .filter(
      (item) =>
        isNotificationActive(item, nowMs) &&
        matchesNotificationTarget(item, options.target) &&
        matchesNotificationVersion(item, options.currentVersion)
    )
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

export function resolveLocalizedNotificationText(
  text: LocalizedNotificationText,
  lang: string = 'ar'
): string {
  return text[lang] ?? text.ar;
}
