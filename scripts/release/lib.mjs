import fs from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';

export const ALLOWED_APPS = ['web', 'mobile', 'all'];
export const ALLOWED_BUMPS = ['none', 'patch', 'minor', 'major'];
export const ALLOWED_KINDS = ['release', 'announcement', 'content', 'maintenance'];
export const ALLOWED_SEVERITIES = ['info', 'update', 'important'];
export const ALLOWED_TARGETS = ['web', 'desktop', 'mobile', 'all'];
export const MAX_NOTIFICATIONS = 30;

const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,80}$/;

export function compareSemver(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

export function bumpSemver(version, bump) {
  if (!SEMVER_RE.test(version)) {
    throw new Error(`Invalid semver version: "${version}"`);
  }
  if (bump === 'none') return version;
  const [maj, min, pat] = version.split('.').map(Number);
  if (bump === 'major') return `${maj + 1}.0.0`;
  if (bump === 'minor') return `${maj}.${min + 1}.0`;
  if (bump === 'patch') return `${maj}.${min}.${pat + 1}`;
  throw new Error(`Unsupported bump type: "${bump}"`);
}

export function pickHighestBump(bumps) {
  let highest = 'none';
  for (const b of bumps) {
    if (ALLOWED_BUMPS.indexOf(b) > ALLOWED_BUMPS.indexOf(highest)) {
      highest = b;
    }
  }
  return highest;
}

export function bumpPubspecVersion(pubspecContent, bump) {
  const match = pubspecContent.match(/^version:\s*([0-9]+\.[0-9]+\.[0-9]+)(?:\+([0-9]+))?\s*$/m);
  if (!match) {
    throw new Error('Could not find "version: X.Y.Z(+N)" in pubspec.yaml');
  }
  const currentSemver = match[1];
  const currentBuild = match[2] ? Number(match[2]) : 0;
  if (bump === 'none') {
    return { nextSemver: currentSemver, nextContent: pubspecContent };
  }
  const nextSemver = bumpSemver(currentSemver, bump);
  const nextBuild = currentBuild + 1;
  const nextLine = `version: ${nextSemver}+${nextBuild}`;
  const nextContent = pubspecContent.replace(match[0], nextLine);
  return { nextSemver, nextContent };
}

function unquoteScalar(raw) {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\'/g, "'");
  }
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
  return trimmed;
}

export function parseFrontmatterMarkdown(rawText) {
  const normalized = rawText.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) {
    throw new Error('Release file must start with "---" YAML frontmatter.');
  }
  const endIdx = normalized.indexOf('\n---\n', 4);
  const endAtEof = endIdx === -1 && normalized.endsWith('\n---') ? normalized.length - 4 : -1;
  const closeIdx = endIdx !== -1 ? endIdx : endAtEof;
  if (closeIdx === -1) {
    throw new Error('Closing "---" frontmatter delimiter not found.');
  }

  const headerLines = normalized.slice(4, closeIdx).split('\n');
  const body = (endIdx !== -1 ? normalized.slice(closeIdx + 5) : '').trim();
  const data = {};

  let currentArrayKey = null;
  for (const rawLine of headerLines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('- ') && currentArrayKey) {
      data[currentArrayKey].push(String(unquoteScalar(line.slice(2))));
      continue;
    }

    currentArrayKey = null;
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) {
      throw new Error(`Invalid frontmatter line: "${rawLine}"`);
    }

    const key = line.slice(0, colonIdx).trim();
    let valPart = line.slice(colonIdx + 1).trim();

    // Strip trailing unquoted comment
    if (!valPart.startsWith('"') && !valPart.startsWith("'")) {
      const hashIdx = valPart.indexOf(' #');
      if (hashIdx !== -1) valPart = valPart.slice(0, hashIdx).trim();
    }

    if (valPart === '') {
      data[key] = [];
      currentArrayKey = key;
    } else if (valPart.startsWith('[') && valPart.endsWith(']')) {
      const inner = valPart.slice(1, -1).trim();
      data[key] = inner
        ? inner.split(',').map((item) => String(unquoteScalar(item)))
        : [];
    } else {
      data[key] = unquoteScalar(valPart);
    }
  }

  return { data, body };
}

export function validateNotificationItem(item, indexLabel = 'item') {
  const errors = [];
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return [`${indexLabel}: must be an object`];
  }
  if (typeof item.id !== 'string' || !ID_RE.test(item.id)) {
    errors.push(`${indexLabel}.id: invalid or missing notification id "${String(item.id)}"`);
  }
  if (!ALLOWED_KINDS.includes(item.kind)) {
    errors.push(`${indexLabel}.kind: invalid kind "${String(item.kind)}"`);
  }
  if (!ALLOWED_SEVERITIES.includes(item.severity)) {
    errors.push(`${indexLabel}.severity: invalid severity "${String(item.severity)}"`);
  }
  if (
    !Array.isArray(item.targets) ||
    item.targets.length === 0 ||
    item.targets.some((t) => !ALLOWED_TARGETS.includes(t))
  ) {
    errors.push(`${indexLabel}.targets: must be a non-empty array of ${ALLOWED_TARGETS.join(', ')}`);
  }
  if (item.app !== undefined && !ALLOWED_APPS.includes(item.app)) {
    errors.push(`${indexLabel}.app: invalid app "${String(item.app)}"`);
  }
  if (item.version !== undefined && (typeof item.version !== 'string' || !SEMVER_RE.test(item.version))) {
    errors.push(`${indexLabel}.version: invalid semver "${String(item.version)}"`);
  }
  if (item.versionRange !== undefined) {
    if (!item.versionRange || typeof item.versionRange !== 'object' || Array.isArray(item.versionRange)) {
      errors.push(`${indexLabel}.versionRange: must be an object`);
    } else {
      for (const op of ['lt', 'lte', 'gt', 'gte']) {
        if (item.versionRange[op] !== undefined && !SEMVER_RE.test(String(item.versionRange[op]))) {
          errors.push(`${indexLabel}.versionRange.${op}: invalid semver`);
        }
      }
    }
  }
  if (!item.title || typeof item.title !== 'object' || typeof item.title.ar !== 'string' || !item.title.ar.trim()) {
    errors.push(`${indexLabel}.title.ar: required non-empty string`);
  }
  if (!item.body || typeof item.body !== 'object' || typeof item.body.ar !== 'string' || !item.body.ar.trim()) {
    errors.push(`${indexLabel}.body.ar: required non-empty string`);
  }
  if (item.action !== undefined) {
    if (!item.action || typeof item.action !== 'object') {
      errors.push(`${indexLabel}.action: must be an object`);
    } else {
      if (
        !item.action.label ||
        typeof item.action.label.ar !== 'string' ||
        !item.action.label.ar.trim()
      ) {
        errors.push(`${indexLabel}.action.label.ar: required non-empty string`);
      }
      if (
        typeof item.action.url !== 'string' ||
        (!item.action.url.startsWith('https://') &&
          !item.action.url.startsWith('http://') &&
          !item.action.url.startsWith('/'))
      ) {
        errors.push(`${indexLabel}.action.url: must start with https://, http://, or /`);
      }
    }
  }
  if (typeof item.publishedAt !== 'string' || Number.isNaN(Date.parse(item.publishedAt))) {
    errors.push(`${indexLabel}.publishedAt: must be a valid ISO-8601 date-time string`);
  }
  if (
    item.expiresAt !== undefined &&
    item.expiresAt !== null &&
    (typeof item.expiresAt !== 'string' || Number.isNaN(Date.parse(item.expiresAt)))
  ) {
    errors.push(`${indexLabel}.expiresAt: must be null or valid ISO-8601 date-time string`);
  }

  return errors;
}

export function validateNotificationFeed(feed) {
  const errors = [];
  if (!feed || typeof feed !== 'object' || Array.isArray(feed)) {
    return ['Feed must be a JSON object'];
  }
  if (feed.schemaVersion !== 1) {
    errors.push(`schemaVersion must be 1, got ${String(feed.schemaVersion)}`);
  }
  if (typeof feed.generatedAt !== 'string' || Number.isNaN(Date.parse(feed.generatedAt))) {
    errors.push('generatedAt must be a valid ISO-8601 date-time string');
  }
  if (!Array.isArray(feed.notifications)) {
    errors.push('notifications must be an array');
    return errors;
  }
  if (feed.notifications.length > MAX_NOTIFICATIONS) {
    errors.push(`notifications array exceeds max of ${MAX_NOTIFICATIONS}`);
  }

  const seenIds = new Set();
  feed.notifications.forEach((item, idx) => {
    errors.push(...validateNotificationItem(item, `notifications[${idx}]`));
    if (item && typeof item.id === 'string') {
      if (seenIds.has(item.id)) {
        errors.push(`Duplicate notification id "${item.id}"`);
      }
      seenIds.add(item.id);
    }
  });

  return errors;
}

export function validatePendingRelease(parsed, filename) {
  const errors = [];
  const { data, body } = parsed;

  if (!ALLOWED_APPS.includes(data.app)) {
    errors.push(`${filename}: "app" must be one of ${ALLOWED_APPS.join(', ')}`);
  }
  if (!ALLOWED_BUMPS.includes(data.bump)) {
    errors.push(`${filename}: "bump" must be one of ${ALLOWED_BUMPS.join(', ')}`);
  }
  if (typeof data.notify !== 'boolean') {
    errors.push(`${filename}: "notify" must be true or false`);
  }
  if (!body) {
    errors.push(`${filename}: markdown changelog body cannot be empty`);
  }

  if (data.notify === true) {
    if (data.kind !== undefined && !ALLOWED_KINDS.includes(data.kind)) {
      errors.push(`${filename}: invalid "kind" "${String(data.kind)}"`);
    }
    if (data.severity !== undefined && !ALLOWED_SEVERITIES.includes(data.severity)) {
      errors.push(`${filename}: invalid "severity" "${String(data.severity)}"`);
    }
    if (data.targets !== undefined) {
      if (
        !Array.isArray(data.targets) ||
        data.targets.length === 0 ||
        data.targets.some((t) => !ALLOWED_TARGETS.includes(t))
      ) {
        errors.push(`${filename}: "targets" must be non-empty array of ${ALLOWED_TARGETS.join(', ')}`);
      }
    }
    if (typeof data.titleAr !== 'string' || !data.titleAr.trim()) {
      errors.push(`${filename}: "titleAr" is required when notify is true`);
    }
    if (typeof data.bodyAr !== 'string' || !data.bodyAr.trim()) {
      errors.push(`${filename}: "bodyAr" is required when notify is true`);
    }
    if (data.id !== undefined && (typeof data.id !== 'string' || !ID_RE.test(data.id))) {
      errors.push(`${filename}: invalid custom "id" "${String(data.id)}"`);
    }
    if (
      data.expiresInDays !== undefined &&
      (typeof data.expiresInDays !== 'number' || data.expiresInDays <= 0)
    ) {
      errors.push(`${filename}: "expiresInDays" must be a positive number`);
    }
  }

  return errors;
}

export async function readPendingReleases(repoRoot) {
  const pendingDir = path.join(repoRoot, '.releases', 'pending');
  if (!existsSync(pendingDir)) return [];
  const entries = (await fs.readdir(pendingDir, { withFileTypes: true }))
    .filter((d) => d.isFile() && d.name.endsWith('.md') && d.name.toLowerCase() !== 'readme.md')
    .sort((a, b) => a.name.localeCompare(b.name));

  const results = [];
  for (const entry of entries) {
    const filePath = path.join(pendingDir, entry.name);
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = parseFrontmatterMarkdown(raw);
    const errors = validatePendingRelease(parsed, entry.name);
    if (errors.length > 0) {
      throw new Error(errors.join('\n'));
    }
    results.push({
      filename: entry.name,
      slug: entry.name.replace(/\.md$/i, ''),
      filePath,
      data: parsed.data,
      body: parsed.body,
    });
  }
  return results;
}

function prependChangelogSection(existingContent, headerFallback, sectionMarkdown) {
  const normalized = existingContent ? existingContent.replace(/\r\n/g, '\n') : `${headerFallback}\n`;
  const lines = normalized.split('\n');
  const titleIdx = lines.findIndex((l) => l.startsWith('# '));
  if (titleIdx === -1) {
    return `${headerFallback}\n\n${sectionMarkdown}\n\n${normalized.trim()}\n`;
  }
  // Insert after top title + optional intro paragraph
  let insertIdx = titleIdx + 1;
  while (insertIdx < lines.length && !lines[insertIdx].startsWith('## ')) {
    insertIdx++;
  }
  const before = lines.slice(0, insertIdx).join('\n').trimEnd();
  const after = lines.slice(insertIdx).join('\n').trimStart();
  return after
    ? `${before}\n\n${sectionMarkdown}\n\n${after}\n`
    : `${before}\n\n${sectionMarkdown}\n`;
}

export async function loadManualNotifications(repoRoot) {
  const manualDir = path.join(repoRoot, 'notifications', 'manual');
  if (!existsSync(manualDir)) return [];
  const files = (await fs.readdir(manualDir, { withFileTypes: true }))
    .filter((d) => d.isFile() && d.name.endsWith('.json'))
    .sort((a, b) => a.name.localeCompare(b.name));

  const items = [];
  for (const f of files) {
    const raw = await fs.readFile(path.join(manualDir, f.name), 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) items.push(...parsed);
    else if (parsed && Array.isArray(parsed.notifications)) items.push(...parsed.notifications);
    else if (parsed && typeof parsed === 'object') items.push(parsed);
  }
  return items;
}

export async function validateRepositoryNotifications(repoRoot) {
  const errors = [];
  const feedPath = path.join(repoRoot, 'notifications', 'notifications.json');
  if (!existsSync(feedPath)) {
    errors.push('Missing notifications/notifications.json');
  } else {
    try {
      const feed = JSON.parse(await fs.readFile(feedPath, 'utf8'));
      errors.push(...validateNotificationFeed(feed));
    } catch (err) {
      errors.push(`Invalid JSON in notifications/notifications.json: ${err.message}`);
    }
  }

  try {
    const manual = await loadManualNotifications(repoRoot);
    manual.forEach((item, idx) => {
      errors.push(...validateNotificationItem(item, `notifications/manual[${idx}]`));
    });
  } catch (err) {
    errors.push(`Failed reading notifications/manual: ${err.message}`);
  }

  const pendingDir = path.join(repoRoot, '.releases', 'pending');
  if (existsSync(pendingDir)) {
    const files = (await fs.readdir(pendingDir, { withFileTypes: true }))
      .filter((d) => d.isFile() && d.name.endsWith('.md') && d.name.toLowerCase() !== 'readme.md');
    for (const f of files) {
      try {
        const raw = await fs.readFile(path.join(pendingDir, f.name), 'utf8');
        const parsed = parseFrontmatterMarkdown(raw);
        errors.push(...validatePendingRelease(parsed, f.name));
      } catch (err) {
        errors.push(`${f.name}: ${err.message}`);
      }
    }
  }

  return errors;
}

function buildLocalizedObj(ar, en) {
  const obj = { ar: ar.trim() };
  if (typeof en === 'string' && en.trim()) {
    obj.en = en.trim();
  }
  return obj;
}

export async function runRelease({
  repoRoot,
  targetApp = 'all',
  dryRun = false,
  now = new Date(),
}) {
  if (!ALLOWED_APPS.includes(targetApp)) {
    throw new Error(`Invalid target app "${targetApp}". Expected one of ${ALLOWED_APPS.join(', ')}`);
  }

  const allPending = await readPendingReleases(repoRoot);
  const selectedPending = allPending.filter(
    (p) => targetApp === 'all' || p.data.app === targetApp || p.data.app === 'all'
  );

  const feedPath = path.join(repoRoot, 'notifications', 'notifications.json');
  const existingFeed = existsSync(feedPath)
    ? JSON.parse(await fs.readFile(feedPath, 'utf8'))
    : { schemaVersion: 1, generatedAt: now.toISOString(), notifications: [] };

  const manualItems = await loadManualNotifications(repoRoot);
  const nowIso = now.toISOString();
  const dateTag = nowIso.slice(0, 10);

  if (selectedPending.length === 0 && manualItems.length === 0) {
    return {
      hasChanges: false,
      releases: [],
      notificationsCount: existingFeed.notifications.length,
      releaseNotesFiles: [],
      createdTags: [],
    };
  }

  const appsToProcess = targetApp === 'all' ? ['web', 'mobile'] : [targetApp];
  const releases = [];
  const releaseNotesFiles = [];
  const createdTags = [];
  const newNotifications = [];

  for (const appName of appsToProcess) {
    const appPending = selectedPending.filter(
      (p) => p.data.app === appName || p.data.app === 'all'
    );
    if (appPending.length === 0) continue;

    const highestBump = pickHighestBump(appPending.map((p) => p.data.bump));
    let nextVersion = null;
    let previousVersion = null;

    if (appName === 'web') {
      const pkgPath = path.join(repoRoot, 'apps', 'web', 'package.json');
      const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf8'));
      previousVersion = pkg.version;
      nextVersion = bumpSemver(previousVersion, highestBump);
      if (highestBump !== 'none' && !dryRun) {
        pkg.version = nextVersion;
        await fs.writeFile(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
      }
    } else if (appName === 'mobile') {
      const pubspecPath = path.join(repoRoot, 'apps', 'mobile', 'pubspec.yaml');
      if (existsSync(pubspecPath)) {
        const pubRaw = await fs.readFile(pubspecPath, 'utf8');
        const match = pubRaw.match(/^version:\s*([0-9]+\.[0-9]+\.[0-9]+)/m);
        previousVersion = match ? match[1] : '0.1.0';
        const bumped = bumpPubspecVersion(pubRaw, highestBump);
        nextVersion = bumped.nextSemver;
        if (highestBump !== 'none' && !dryRun) {
          await fs.writeFile(pubspecPath, bumped.nextContent, 'utf8');
          const notifServicePath = path.join(
            repoRoot,
            'apps',
            'mobile',
            'lib',
            'infrastructure',
            'notifications',
            'github_notifications_service.dart'
          );
          if (existsSync(notifServicePath)) {
            const notifRaw = await fs.readFile(notifServicePath, 'utf8');
            const synced = notifRaw.replace(
              /const String mobileAppVersion = '[^']+';/,
              `const String mobileAppVersion = '${bumped.nextSemver}';`
            );
            if (synced !== notifRaw) {
              await fs.writeFile(notifServicePath, synced, 'utf8');
            }
          }
        }
      } else {
        const latestMobile = existingFeed.notifications.find(
          (n) => n.app === 'mobile' && typeof n.version === 'string'
        );
        previousVersion = latestMobile?.version ?? '0.1.0';
        nextVersion = bumpSemver(previousVersion, highestBump);
      }
    }

    const headingLabel =
      highestBump !== 'none' ? `[${nextVersion}] - ${dateTag}` : `[Announcement] - ${dateTag}`;
    const bodySections = appPending.map((p) => p.body).join('\n\n');
    const changelogSection = `## ${headingLabel}\n\n${bodySections}`;

    const changelogPath = path.join(repoRoot, 'apps', appName, 'CHANGELOG.md');
    const existingChangelog = existsSync(changelogPath)
      ? await fs.readFile(changelogPath, 'utf8')
      : '';
    const updatedChangelog = prependChangelogSection(
      existingChangelog,
      `# Changelog — Shatibi ${appName === 'web' ? 'Web' : 'Mobile'}`,
      changelogSection
    );
    if (!dryRun) {
      await fs.mkdir(path.dirname(changelogPath), { recursive: true });
      await fs.writeFile(changelogPath, updatedChangelog, 'utf8');
    }

    if (highestBump !== 'none') {
      const tag = `${appName}-v${nextVersion}`;
      createdTags.push(tag);
      const noteRelPath = path.posix.join('.releases', 'notes', `${tag}.md`);
      releaseNotesFiles.push(noteRelPath);
      if (!dryRun) {
        const noteAbs = path.join(repoRoot, noteRelPath);
        await fs.mkdir(path.dirname(noteAbs), { recursive: true });
        await fs.writeFile(noteAbs, `# ${tag} (${dateTag})\n\n${bodySections}\n`, 'utf8');
      }
    }

    releases.push({
      app: appName,
      bump: highestBump,
      previousVersion,
      nextVersion,
      changesCount: appPending.length,
    });

    // Generate notifications for items with notify: true
    for (const item of appPending) {
      if (!item.data.notify) continue;
      const defaultTargets =
        appName === 'web' ? ['web', 'desktop'] : ['mobile'];
      const targets = Array.isArray(item.data.targets) ? item.data.targets : defaultTargets;
      const kind = item.data.kind ?? (item.data.bump !== 'none' ? 'release' : 'announcement');
      const severity = item.data.severity ?? (kind === 'release' ? 'update' : 'info');

      const notifId =
        item.data.id ??
        (item.data.bump !== 'none' && nextVersion
          ? `${appName}-${nextVersion}`
          : `${appName}-${item.slug}`);

      const expiresAt =
        typeof item.data.expiresInDays === 'number'
          ? new Date(now.getTime() + item.data.expiresInDays * 86_400_000).toISOString()
          : null;

      const notif = {
        id: notifId,
        kind,
        severity,
        targets,
        app: appName,
        ...(item.data.bump !== 'none' && nextVersion ? { version: nextVersion } : {}),
        ...(kind === 'release' && item.data.bump !== 'none' && nextVersion
          ? { versionRange: { lt: nextVersion } }
          : {}),
        title: buildLocalizedObj(item.data.titleAr, item.data.titleEn),
        body: buildLocalizedObj(item.data.bodyAr, item.data.bodyEn),
        ...(item.data.actionUrl
          ? {
              action: {
                label: buildLocalizedObj(
                  item.data.actionLabelAr || 'عرض التفاصيل',
                  item.data.actionLabelEn
                ),
                url: item.data.actionUrl,
              },
            }
          : item.data.bump !== 'none' && nextVersion
          ? {
              action: {
                label: { ar: 'عرض سجل التحديث', en: 'View release notes' },
                url: `https://github.com/neon-x-hub/shatibi/releases/tag/${appName}-v${nextVersion}`,
              },
            }
          : {}),
        publishedAt: nowIso,
        expiresAt,
      };
      newNotifications.push(notif);
    }
  }

  // Merge notifications: new > manual > existing, deduplicate, prune expired, sort newest-first
  const mergedMap = new Map();
  for (const existing of existingFeed.notifications ?? []) {
    mergedMap.set(existing.id, existing);
  }
  for (const manual of manualItems) {
    mergedMap.set(manual.id, manual);
  }
  for (const created of newNotifications) {
    mergedMap.set(created.id, created);
  }

  const nowMs = now.getTime();
  const activeNotifications = Array.from(mergedMap.values())
    .filter((n) => !n.expiresAt || Date.parse(n.expiresAt) > nowMs)
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, MAX_NOTIFICATIONS);

  const nextFeed = {
    schemaVersion: 1,
    generatedAt: nowIso,
    notifications: activeNotifications,
  };

  const feedErrors = validateNotificationFeed(nextFeed);
  if (feedErrors.length > 0) {
    throw new Error(`Generated invalid notifications feed:\n${feedErrors.join('\n')}`);
  }

  if (!dryRun) {
    await fs.mkdir(path.dirname(feedPath), { recursive: true });
    await fs.writeFile(feedPath, `${JSON.stringify(nextFeed, null, 2)}\n`, 'utf8');

    const archiveDir = path.join(repoRoot, '.releases', 'archive');
    await fs.mkdir(archiveDir, { recursive: true });
    for (const p of selectedPending) {
      const dest = path.join(archiveDir, `${dateTag}-${p.filename}`);
      await fs.rename(p.filePath, dest);
    }
  }

  return {
    hasChanges: true,
    releases,
    notificationsCount: nextFeed.notifications.length,
    newNotificationsCount: newNotifications.length,
    releaseNotesFiles,
    createdTags,
  };
}
