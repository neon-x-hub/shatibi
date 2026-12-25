<div align="center">
  <img src="shared/brand/logo@green.svg" alt="Shatibi — منصة الإمام الشاطبي" height="84" />

  <h1>Shatibi — منصة الإمام الشاطبي</h1>

  <p>
    <strong>Open-source, local-first Quran memorization platform powered by FSRS spaced repetition and interactive Mushaf page spreads.</strong>
  </p>

  <p>
    <strong>English</strong> &nbsp;|&nbsp; <a href="./README.ar.md">العربية</a>
  </p>

  <p>
    <a href="https://github.com/neon-x-hub/shatibi/actions/workflows/web-ci.yml"><img src="https://github.com/neon-x-hub/shatibi/actions/workflows/web-ci.yml/badge.svg" alt="Web CI" /></a>
    <a href="https://github.com/neon-x-hub/shatibi/actions/workflows/notifications-ci.yml"><img src="https://github.com/neon-x-hub/shatibi/actions/workflows/notifications-ci.yml/badge.svg" alt="Notifications CI" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-PUNCDL%201.0-144E35.svg" alt="License: PUNCDL 1.0" /></a>
  </p>
</div>

---

## Overview

**Shatibi** (`neon-x-hub/shatibi`) is an open-source, free-for-everyone Quran memorization and review platform built around actual Mushaf page spreads. Instead of memorizing detached text cards, learners recite directly on interactive Mushaf pages with progressive ayah-mask revelation, FSRS v5 spaced repetition, cross-riwayah ayah mapping, Tafseer, Tilawah recitation, and Mutashabihat (confusable verses) insights.

The repository is structured as a **monorepo** housing the Next.js web/desktop application (`apps/web`), the upcoming Flutter cross-platform mobile application (`apps/mobile`), shared assets/schemas (`shared/`), and a custom GitHub-integrated release & notification pipeline.

---

## Key Features

- **Interactive Two-Page Mushaf Spreads**: Authentic RTL spread layout (`MushafSpreadViewer`) with SVG ayah masks, progressive reveal modes (manual, timed auto-reveal, and experimental voice-assisted reveal), and page/ayah bookmarks.
- **FSRS v5 Spaced Repetition & Quranic Partitioning**:
  - Supports **Warsh Thumuns** (`480` thumuns, including mid-ayah splits where present in the Mushaf), **Hafs Rubs** (`240` quarters), **Hafs + Warsh hybrids**, **fixed ayah counts**, and **Mushaf page ranges**.
  - Daily new-card limits, study-day rollover policies, burial/suspension, custom study modes, and deck import/export bundles.
- **Multi-Riwayah & Custom Mushaf Packages (`.zip`)**:
  - Built-in crosswalk across `kufi`, `madani_akhir`, `madani_awwal`, `makki`, `basri`, and `shami` ayah-numbering schemes.
  - Import custom Mushaf packages (`.zip`) with 6-stage canonical mask validation.
- **Study Companion Side Panel**:
  - Integrated Tafseer commentary, ayah-by-ayah Tilawah audio playback (with auto-play, speed, repeat, and volume controls), and Mutashabihat confusability comparison.
- **Local-First Storage & Settings (`/settings`)**:
  - **Bounded Disk Cache**: Optionally cache remotely hosted Mushaf pages on disk with automatic LRU eviction when total cache size exceeds your configured MB threshold.
  - **Configurable Base Data Folder**: Inspect, initialize, or safely move your active data folder (`db/`, `mushafs/`, `cache/`) with a `shatibi.data.json` declaration header and `StorageProvider` verification.
- **Cross-Platform Notifications Feed**:
  - Top navbar notifications popover fetching [`notifications/notifications.json`](https://raw.githubusercontent.com/neon-x-hub/shatibi/main/notifications/notifications.json) with target & version filtering, unread indicator dot, and offline/empty handling.

---

## Monorepo Structure

```text
shatibi/
├── apps/
│   ├── web/                    # Next.js 15 / React 19 / TypeScript web & desktop app
│   └── mobile/                 # Upcoming Flutter cross-platform mobile app
├── shared/
│   ├── brand/                  # Shared logos, color palette, cover & explainer media
│   ├── schemas/                # JSON schemas (e.g., notification.schema.json)
│   └── scripts/                # Static dataset preparation scripts
├── notifications/
│   ├── notifications.json      # Unified feed served via GitHub Raw for web & mobile
│   └── manual/                 # Optional non-release manual notification entries
├── .releases/
│   ├── pending/                # Pending changelog/notification markdown files
│   ├── archive/                # Processed release entries
│   └── notes/                  # Generated per-tag GitHub release notes
├── scripts/release/            # Zero-dependency release, changelog & feed CLI
└── .github/workflows/          # Path-filtered CI, notification validation & release PRs
```

---

## Quick Start (Web)

### Prerequisites

- **Node.js** `22+` (or `20+`) and **npm**

### Install & Run

```bash
git clone https://github.com/neon-x-hub/shatibi.git
cd shatibi/apps/web
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). On first launch, Shatibi initializes `apps/web/data/` (with `shatibi.data.json`) and automatically seeds the built-in Mushafs (Mushaf Ashathili and the King Fahd Complex editions for Hafs, Warsh, Qalun, and Shu'bah).

### Root Workspace Commands

From the repository root:

```bash
npm run web:dev                 # Start Next.js development server
npm run web:typecheck           # Run TypeScript typechecking (tsc --noEmit)
npm run web:test                # Run Vitest unit & integration suite
npm run web:build               # Build production Next.js bundle
npm run validate:notifications  # Validate notifications.json & .releases/pending/*.md
npm run test                    # Validate notifications + web typecheck + web tests
```

---

## Environment Variables (Optional)

| Variable | Default | Description |
| --- | --- | --- |
| `SHATIBI_DATA_DIR` | `apps/web/data` (or `.shatibi-paths.json`) | Overrides and locks the base data folder path. |
| `SHATIBI_STORAGE_MEDIUM` | `segmon` | Selects the registered `StorageProvider` backend. |
| `SHATIBI_NOTIFICATIONS_URL` | GitHub Raw `notifications/notifications.json` | Overrides the remote notification feed URL (useful for local/staging tests). |

---

## Architecture Highlights

- **Hexagonal / Clean Layering (`apps/web/src/`)**:
  - `domain/` — Entities, scheduling (`fsrs`), Quran partitioning/crosswalk interfaces, repository contracts, `StorageProvider`, `MushafPackageStore`, and notification filtering.
  - `application/` — Use-case orchestration (`DeckApplicationService`, deck export codec).
  - `infrastructure/` — `SegmonStorageProvider` & `StorageProvider` registry, `FileSystemMushafPackageStore`, `MushafPageDiskCache`, ZIP importer, static reference & partition implementations.
  - `presentation/` & `app/` — Next.js App Router pages, API route handlers, and Radix/Lucide UI components.
- **Pluggable Storage (`StorageProvider`)**:
  - New backends (such as SQLite or remote storage) can implement `StorageProvider` in `apps/web/src/domain/storage/provider.ts` and register in `apps/web/src/infrastructure/storage/registry.ts`.

---

## Release & Notifications Workflow

Shatibi includes a lightweight, zero-dependency release system in `scripts/release/`:

1. **Author a change or announcement**:
   ```bash
   npm run release:new -- --app=web --bump=minor --notify
   ```
   Edit the generated `.releases/pending/*.md` file (use `bump: none` for announcements without a version bump).
2. **Validate locally**:
   ```bash
   npm run validate:notifications
   ```
3. **Prepare Release PR**:
   Run the **Prepare Release PR** GitHub Action (`workflow_dispatch`)—or run `npm run release` locally—to bump versions, update `CHANGELOG.md`, update `notifications/notifications.json`, archive `.releases/pending/*.md`, and create `.releases/notes/<tag>.md`.
4. **Publish**:
   Merging the generated Release PR into `main` triggers `.github/workflows/publish-release.yml` to create the git tag and publish the GitHub Release.

See [`.releases/README.md`](./.releases/README.md) for full frontmatter options.

---

## Contributing & License

Contributions of all kinds are welcome! Please read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening a pull request.

This project is source-available for personal and non-commercial use under the [Personal Use & Non-Commercial Distribution Licence (PUNCDL v1.0)](./LICENSE).
