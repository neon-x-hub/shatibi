import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const releaseLibUrl = pathToFileURL(
  path.resolve(process.cwd(), '..', '..', 'scripts', 'release', 'lib.mjs')
).href;

describe('Custom Release, Changelog & Unified Notifications Engine', () => {
  let tmpRepo: string;

  beforeEach(async () => {
    tmpRepo = await fs.mkdtemp(path.join(os.tmpdir(), 'shatibi-release-test-'));
    await fs.mkdir(path.join(tmpRepo, 'apps', 'web'), { recursive: true });
    await fs.mkdir(path.join(tmpRepo, 'apps', 'mobile'), { recursive: true });
    await fs.mkdir(path.join(tmpRepo, '.releases', 'pending'), { recursive: true });
    await fs.mkdir(path.join(tmpRepo, 'notifications', 'manual'), { recursive: true });

    await fs.writeFile(
      path.join(tmpRepo, 'apps', 'web', 'package.json'),
      JSON.stringify({ name: 'shatibi', version: '0.1.0' }, null, 2),
      'utf8'
    );
    await fs.writeFile(
      path.join(tmpRepo, 'apps', 'web', 'CHANGELOG.md'),
      '# Changelog — Shatibi Web\n',
      'utf8'
    );
    await fs.writeFile(
      path.join(tmpRepo, 'apps', 'mobile', 'pubspec.yaml'),
      'name: shatibi_mobile\nversion: 0.2.0+4\n',
      'utf8'
    );
    await fs.writeFile(
      path.join(tmpRepo, 'apps', 'mobile', 'CHANGELOG.md'),
      '# Changelog — Shatibi Mobile\n',
      'utf8'
    );
    await fs.writeFile(
      path.join(tmpRepo, 'notifications', 'notifications.json'),
      JSON.stringify(
        {
          schemaVersion: 1,
          generatedAt: '2026-01-01T00:00:00.000Z',
          notifications: [
            {
              id: 'expired-old',
              kind: 'announcement',
              severity: 'info',
              targets: ['all'],
              title: { ar: 'إشعار منتهي' },
              body: { ar: 'يجب حذفه تلقائياً' },
              publishedAt: '2025-01-01T00:00:00.000Z',
              expiresAt: '2025-02-01T00:00:00.000Z',
            },
          ],
        },
        null,
        2
      ),
      'utf8'
    );
  });

  afterEach(async () => {
    await fs.rm(tmpRepo, { recursive: true, force: true });
  });

  it('bumps web package.json & mobile pubspec.yaml, generates changelogs, prunes expired notifications, and archives pending files', async () => {
    const lib = await import(/* @vite-ignore */ releaseLibUrl);

    await fs.writeFile(
      path.join(tmpRepo, '.releases', 'pending', '001-web-cache.md'),
      `---
app: web
bump: minor
notify: true
kind: release
severity: update
targets: [web, desktop]
titleAr: "تحديث التخزين المؤقت"
bodyAr: "إضافة التخزين المؤقت للمصاحف على القرص."
---

- Added bounded LRU disk cache for Mushaf pages
`,
      'utf8'
    );

    await fs.writeFile(
      path.join(tmpRepo, '.releases', 'pending', '002-mobile-fix.md'),
      `---
app: mobile
bump: patch
notify: true
titleAr: "إصلاح في تطبيق الجوال"
bodyAr: "تحسين أداء العرض الليلي."
expiresInDays: 30
---

- Improved dark mode rendering on Flutter
`,
      'utf8'
    );

    await fs.writeFile(
      path.join(tmpRepo, '.releases', 'pending', '003-ramadan-notice.md'),
      `---
app: all
bump: none
notify: true
kind: announcement
severity: info
id: ramadan-1448
targets: [all]
titleAr: "إعلان خاص"
bodyAr: "إضافة مصحف جديد للمكتبة."
---

- Announced new Mushaf pack without version bump
`,
      'utf8'
    );

    const now = new Date('2026-12-23T20:00:00.000Z');
    const result = await lib.runRelease({ repoRoot: tmpRepo, targetApp: 'all', now });

    expect(result.hasChanges).toBe(true);
    expect(result.createdTags).toEqual(['web-v0.2.0', 'mobile-v0.2.1']);

    const webPkg = JSON.parse(
      await fs.readFile(path.join(tmpRepo, 'apps', 'web', 'package.json'), 'utf8')
    );
    expect(webPkg.version).toBe('0.2.0');

    const pubspec = await fs.readFile(path.join(tmpRepo, 'apps', 'mobile', 'pubspec.yaml'), 'utf8');
    expect(pubspec).toContain('version: 0.2.1+5');

    const webChangelog = await fs.readFile(
      path.join(tmpRepo, 'apps', 'web', 'CHANGELOG.md'),
      'utf8'
    );
    expect(webChangelog).toContain('## [0.2.0] - 2026-12-23');
    expect(webChangelog).toContain('Added bounded LRU disk cache');

    const feed = JSON.parse(
      await fs.readFile(path.join(tmpRepo, 'notifications', 'notifications.json'), 'utf8')
    );
    expect(feed.schemaVersion).toBe(1);
    // Expired notification must be pruned; web-0.2.0, mobile-0.2.1, ramadan-1448 present
    const ids = feed.notifications.map((n: { id: string }) => n.id);
    expect(ids).not.toContain('expired-old');
    expect(ids).toContain('web-0.2.0');
    expect(ids).toContain('mobile-0.2.1');
    expect(ids).toContain('ramadan-1448');

    const webNotif = feed.notifications.find((n: { id: string }) => n.id === 'web-0.2.0');
    expect(webNotif.versionRange).toEqual({ lt: '0.2.0' });

    // Pending directory should now be empty and files moved to archive
    const pendingFiles = (await fs.readdir(path.join(tmpRepo, '.releases', 'pending'))).filter(
      (f) => f.endsWith('.md')
    );
    expect(pendingFiles).toEqual([]);
    const archivedFiles = await fs.readdir(path.join(tmpRepo, '.releases', 'archive'));
    expect(archivedFiles).toHaveLength(3);

    const validationErrors = await lib.validateRepositoryNotifications(tmpRepo);
    expect(validationErrors).toEqual([]);
  });
});
