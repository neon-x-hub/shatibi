# Shatibi Custom Release & Notifications Workflow

Lightweight, zero-dependency replacement for Changesets tailored to `apps/web`, `apps/mobile`, and the unified `notifications/notifications.json` feed served via GitHub Raw.

## 1. Create a pending change / notification file

Run from repo root:

```bash
npm run release:new -- --app=web --bump=minor --notify
```

Or create `.releases/pending/<slug>.md` manually:

```markdown
---
app: web                # web | mobile | all
bump: minor             # major | minor | patch | none
notify: true            # true | false
kind: release           # release | announcement | content | maintenance
severity: update        # info | update | important
targets: [web, desktop] # web, desktop, mobile, all
titleAr: "تحديث جديد للمنصة"
bodyAr: "وصف موجز للتحديث يظهر للمستخدمين."
actionLabelAr: "عرض التفاصيل"
actionUrl: "https://github.com/neon-x-hub/shatibi/releases"
expiresInDays: 45
---

- إضافة ميزة جديدة في لوحة الأوراد
```

Use `bump: none` with `kind: announcement` or `kind: content` to publish a notification to `notifications/notifications.json` without bumping any app version.

## 2. Validate locally

```bash
npm run validate:notifications
```

## 3. Run release preparation

```bash
npm run release -- --dry-run
npm run release
```

On GitHub, trigger the **Prepare Release PR** workflow (`workflow_dispatch`) to automatically bump versions, update `CHANGELOG.md`, regenerate `notifications/notifications.json`, archive `.releases/pending/*.md`, write `.releases/notes/*.md`, and open a Release PR. Merging that PR triggers **Publish GitHub Release** (`publish-release.yml`) to create tags and GitHub Releases.
