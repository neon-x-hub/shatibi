<div align="center">
  <img src="shared/brand/logo@green.svg" alt="Shatibi — منصة الإمام الشاطبي" height="84" />

  <h1>Shatibi — منصة الإمام الشاطبي</h1>

  <p>
    <strong>Open-source, local-first Quran memorization platform for Web and Mobile, powered by FSRS v5 spaced repetition, interactive Mushaf spreads, and offline AI recitation.</strong>
  </p>

  <p>
    <strong>English</strong> &nbsp;|&nbsp; <a href="./README.ar.md">العربية</a>
    &nbsp;•&nbsp;
    <a href="https://shatibi.mmmo.dev"><strong>Website &amp; Downloads (shatibi.mmmo.dev)</strong></a>
    &nbsp;•&nbsp;
    <a href="https://github.com/neon-x-hub/shatibi/releases"><strong>GitHub Releases</strong></a>
  </p>

  <p>
    <a href="https://github.com/neon-x-hub/shatibi/actions/workflows/web-ci.yml"><img src="https://github.com/neon-x-hub/shatibi/actions/workflows/web-ci.yml/badge.svg" alt="Web CI" /></a>
    <a href="https://github.com/neon-x-hub/shatibi/actions/workflows/mobile-ci.yml"><img src="https://github.com/neon-x-hub/shatibi/actions/workflows/mobile-ci.yml/badge.svg" alt="Mobile CI" /></a>
    <a href="https://github.com/neon-x-hub/shatibi/actions/workflows/notifications-ci.yml"><img src="https://github.com/neon-x-hub/shatibi/actions/workflows/notifications-ci.yml/badge.svg" alt="Notifications CI" /></a>
    <a href="https://github.com/neon-x-hub/shatibi/actions/workflows/pages.yml"><img src="https://github.com/neon-x-hub/shatibi/actions/workflows/pages.yml/badge.svg" alt="Showcase Pages" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-PUNCDL%201.0-144E35.svg" alt="License: PUNCDL 1.0" /></a>
  </p>
</div>

---

## Overview

**Shatibi** (`neon-x-hub/shatibi`) is a free, local-first Quran memorization and review platform built around authentic Mushaf page layouts. Instead of memorizing detached text flashcards, learners recite directly on Mushaf pages with progressive ayah-mask revelation, FSRS v5 spaced repetition, cross-riwayah ayah mapping, Tafseer, Tilawah audio recitation, Mutashabihat (confusable verses) insights, and offline AI voice-assisted reveal.

The repository is structured as a **monorepo** housing:

- **`apps/web`** (`v0.1.1`) — Next.js 15 / React 19 / TypeScript local-first web & desktop application.
- **`apps/mobile`** (`v0.1.1`) — Flutter cross-platform mobile application (signed Android APKs published via GitHub Releases; iOS Xcode project configured for macOS builds).
- **`apps/showcase`** — Arabic responsive landing page and download center deployed to GitHub Pages at [`https://shatibi.mmmo.dev`](https://shatibi.mmmo.dev).
- **`shared/`** — Shared brand assets, explainer media, JSON schemas, and static dataset preparation scripts.
- **`notifications/`**, **`.releases/`**, **`scripts/release/`**, **`.github/workflows/`** — Zero-dependency release, changelog, signed APK build, and cross-platform notification pipeline.

---

## Interface Previews

<table>
  <tr>
    <th align="center">Web — Two-Page Mushaf Spread</th>
    <th align="center">Web — Ayah Info &amp; Mutashabihat</th>
    <th align="center">Web — Deck Stats &amp; Forecast</th>
  </tr>
  <tr>
    <td align="center"><img src="apps/showcase/assets/screenshots/web/mushaf_preview.webp" alt="Web two-page Mushaf spread" width="280" /></td>
    <td align="center"><img src="apps/showcase/assets/screenshots/web/ayah_info_panel.webp" alt="Web ayah info and Mutashabihat panel" width="280" /></td>
    <td align="center"><img src="apps/showcase/assets/screenshots/web/deck_stats.webp" alt="Web deck stats and review forecast" width="280" /></td>
  </tr>
  <tr>
    <th align="center">Android — Interactive Study Masks</th>
    <th align="center">Android — Daily Decks Dashboard</th>
    <th align="center">Android — Built-in Mushafs</th>
  </tr>
  <tr>
    <td align="center"><img src="apps/showcase/assets/screenshots/mobile/playground.webp" alt="Android interactive Mushaf study screen" width="170" /></td>
    <td align="center"><img src="apps/showcase/assets/screenshots/mobile/deck_list.webp" alt="Android decks dashboard" width="170" /></td>
    <td align="center"><img src="apps/showcase/assets/screenshots/mobile/mushaf_list.webp" alt="Android built-in Mushafs catalog" width="170" /></td>
  </tr>
</table>

---

## Key Features

- **Interactive Mushaf Reading & Recitation**:
  - Authentic RTL two-page spread viewer (`MushafSpreadViewer`) on Web and portrait-locked interactive canvas (`MushafPageCanvas`) on Mobile.
  - Automatic normalization of mismatched remote page dimensions inside fixed spread leaves and unified multi-line ayah mask contours without interior horizontal seams.
  - Progressive reveal modes: manual tap/click, timed auto-reveal, and experimental **on-device AI voice-assisted reveal** powered by quantized **Whisper-Tajweed INT8** (`Hisnlabs/tajweed-v2`) via ONNX Runtime (`onnxruntime-web` on Web, `onnxruntime` on Mobile), supporting Hafs and Warsh offline.
  - Page and ayah bookmarks.
- **5 Built-in Mushafs (with Covers) & Custom `.zip` Packages**:
  - Automatically seeded on first launch across both Web and Mobile:
    - **Mushaf Ashathili** (`mushaf-ashathili-warsh`) — Warsh 'an Nafi' (Kufi numbering, 606 pages)
    - **King Fahd Complex — Medina** (`kfqc-hafs`) — Hafs 'an 'Asim (604 SVG pages)
    - **King Fahd Complex — Medina** (`kfqc-warsh`) — Warsh 'an Nafi' (Madani Akhir)
    - **King Fahd Complex — Medina** (`kfqc-qalon`) — Qalun 'an Nafi' (Madani Akhir)
    - **King Fahd Complex — Medina** (`kfqc-shubah`) — Shu'bah 'an 'Asim (Kufi)
  - Built-in crosswalk across `kufi`, `madani_akhir`, `madani_awwal`, `makki`, `basri`, and `shami` ayah-numbering schemes.
  - Import custom Mushaf `.zip` packages with 6-stage canonical mask validation.
- **FSRS v5 Spaced Repetition & Custom Study**:
  - Quranic partitioning by **Warsh Thumuns** (`480` thumuns, including mid-ayah splits), **Hafs Rubs** (`240` quarters), **Hafs + Warsh hybrids**, **fixed ayah counts**, and **Mushaf page ranges**.
  - Daily new-card limits, study-day rollover hour, burial/suspension, and custom study modes (extra new cards for today, review-ahead, weak/lapsed focus, and Hizb/range drills).
  - Deck analytics with card-state breakdown, 14/30/60-day review forecasts, and annual activity history.
  - Cross-platform `.json` deck export & import (preserving review logs and scheduling state) between Web and Mobile.
- **Study Companion Panel / Sheet**:
  - Multi-language **Tafseer** commentary, ayah-by-ayah **Tilawah** audio playback (filtered by riwayah, with auto-play, speed, repeat, and volume controls), instant ayah text copy, and **Mutashabihat** comparison with shared-word highlighting.
- **Local-First Storage & Bounded Disk Cache**:
  - **Web**: Pluggable `StorageProvider` (`segmon` by default) and configurable base data folder (`db/`, `mushafs/`, `cache/`, `shatibi.data.json`) with inspect/initialize/relocate tools in `/settings`.
  - **Mobile**: Local **SQLite** (`sqflite`) database and filesystem `MushafPackageStore`.
  - **Bounded Disk Cache**: Caches remote Mushaf pages on disk with automatic LRU eviction when exceeding your configured MB threshold (250 MB default).
- **Cross-Platform Notifications Feed**:
  - In-app notifications UI fetching [`notifications/notifications.json`](https://raw.githubusercontent.com/neon-x-hub/shatibi/main/notifications/notifications.json) with target (`web`, `desktop`, `mobile`, `all`) and version-range filtering.

---

## Monorepo Structure

```text
shatibi/
├── apps/
│   ├── web/                    # Next.js 15 / React 19 / TypeScript local-first web & desktop app
│   ├── mobile/                 # Flutter cross-platform app (Android & iOS, SQLite + ONNX)
│   └── showcase/               # Arabic landing & download center (GitHub Pages: shatibi.mmmo.dev)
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
├── scripts/release/            # Zero-dependency release, version-sync & feed CLI
└── .github/workflows/          # Web CI, Mobile CI, Notifications CI, Pages deploy & Release automation
```

---

## Getting Started

### Option 1: Mobile App (Android & iOS)

#### Download Prebuilt Android APKs

Signed Android releases (with `SHA256SUMS.txt` verification) are available from [`https://shatibi.mmmo.dev`](https://shatibi.mmmo.dev) or [GitHub Releases](https://github.com/neon-x-hub/shatibi/releases):

- `shatibi-mobile-v<version>-arm64-v8a.apk` — Recommended for most modern Android devices
- `shatibi-mobile-v<version>-armeabi-v7a.apk` — Older 32-bit ARM devices
- `shatibi-mobile-v<version>-universal.apk` — Universal multi-ABI package

> **iOS Note:** The iOS project configuration lives in `apps/mobile/ios/`, but direct `.ipa` distribution requires macOS Xcode signing and an Apple Developer membership. Developers on macOS can build and run directly from `apps/mobile/`.

#### Build & Run Mobile from Source

Prerequisites: **Flutter** `3.24.4` (Dart `^3.5.4`), Android SDK / Xcode.

```bash
git clone https://github.com/neon-x-hub/shatibi.git
cd shatibi/apps/mobile
flutter pub get
flutter run
```

Mobile verification commands (run inside `apps/mobile`):

```bash
dart format --output=none --set-exit-if-changed .
flutter analyze
flutter test
```

---

### Option 2: Web & Desktop App (`apps/web`)

#### Prerequisites

- **Node.js** `22+` (or `20+`) and **npm**

#### Install & Run

```bash
git clone https://github.com/neon-x-hub/shatibi.git
cd shatibi/apps/web
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). On first launch, Shatibi initializes `apps/web/data/` (with `shatibi.data.json`) and automatically seeds all five built-in Mushafs.

#### Root Workspace Commands

From the repository root:

```bash
npm run web:dev                 # Start Next.js development server
npm run web:typecheck           # Run TypeScript typechecking (tsc --noEmit)
npm run web:test                # Run Vitest unit & integration suite
npm run web:build               # Build production Next.js bundle
npm run prepare:data            # Regenerate static Quran/Qiraat/Mutashabihat datasets
npm run validate:notifications  # Validate notifications.json & .releases/pending/*.md
npm run test                    # Validate notifications + web typecheck + web tests
```

---

## Environment Variables (`apps/web`, Optional)

| Variable | Default | Description |
| --- | --- | --- |
| `SHATIBI_DATA_DIR` | `apps/web/data` (or `.shatibi-paths.json`) | Overrides and locks the base data folder path. |
| `SHATIBI_STORAGE_MEDIUM` | `segmon` | Selects the registered `StorageProvider` backend. |
| `SHATIBI_NOTIFICATIONS_URL` | GitHub Raw `notifications/notifications.json` | Overrides the remote notification feed URL (useful for local/staging tests). |

---

## Architecture Highlights

Both `apps/web/src/` and `apps/mobile/lib/` follow a **hexagonal / clean layered architecture**:

- **`domain/`** — Pure entities, FSRS scheduling contracts, Quran partitioning & cross-riwayah numbering rules, mask schema & contour math, `StorageProvider` / `MushafPackageStore` contracts, recitation matching (`tajweed_model` / `ayah_matcher`), and notification filtering.
- **`application/`** — Use-case orchestration (`DeckApplicationService` / `deck_service`) and cross-platform `.json` deck export/import codec.
- **`infrastructure/`** — Concrete adapters:
  - **Web**: `SegmonStorageProvider` & `StorageProvider` registry, `FileSystemMushafPackageStore`, `MushafPageDiskCache`, ZIP Mushaf importer, `onnxruntime-web` Whisper-Tajweed worker, and FSRS scheduling engine.
  - **Mobile**: `SqliteStorageProvider` (`sqflite`), `FileSystemMushafPackageStore`, `MushafDiskCache`, ZIP importer & built-in seeder, `onnxruntime` Whisper-Tajweed patcher, and FSRS engine.
- **`presentation/`** (and `app/` in Web/Mobile) — UI screens, Mushaf spread/canvas viewers, study companion panels, and API route handlers (Web).

To add a new Web `StorageProvider` (e.g., SQLite or remote storage), implement `StorageProvider` in `apps/web/src/domain/storage/provider.ts` and register it in `apps/web/src/infrastructure/storage/registry.ts`.

---

## Release & Notifications Workflow

Shatibi includes a lightweight, zero-dependency release system in `scripts/release/`:

1. **Author a change or announcement**:
   ```bash
   npm run release:new -- --app=web --bump=minor --notify
   ```
   Use `--app=mobile` or `--app=all` as needed, or `bump: none` for announcements without a version bump. Edit the generated `.releases/pending/*.md` file.
2. **Validate locally**:
   ```bash
   npm run validate:notifications
   ```
3. **Prepare Release PR**:
   Run the **Prepare Release PR** GitHub Action (`workflow_dispatch`)—or run `npm run release` locally—to bump versions (`apps/web/package.json`, `apps/mobile/pubspec.yaml`, and synced `mobileAppVersion`), update `CHANGELOG.md`, regenerate `notifications/notifications.json`, archive `.releases/pending/*.md`, and create `.releases/notes/<tag>.md`.
4. **Publish**:
   Merging the generated Release PR into `main` triggers `.github/workflows/publish-release.yml`, which verifies web builds, builds signed split-per-ABI & universal Android APKs (plus `.aab` and `SHA256SUMS.txt`), creates git tags, and publishes GitHub Releases.

See [`.releases/README.md`](./.releases/README.md) for full frontmatter options.

---

## Contributing & License

Contributions of all kinds are welcome! Please read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening a pull request.

This project is source-available for personal and non-commercial use under the [Personal Use & Non-Commercial Distribution Licence (PUNCDL v1.0)](./LICENSE).
