# Contributing to Shatibi

Thank you for considering contributing to **Shatibi** (`neon-x-hub/shatibi`)! We welcome bug reports, feature improvements, Mushaf package tools, translations, and documentation enhancements.

---

## Getting Started

### Prerequisites

- **Node.js** `22+` (or `20+`) and **npm**
- **Git**
- *(Future mobile work)* **Flutter** `stable` SDK when working inside `apps/mobile/`

### Local Setup

```bash
git clone https://github.com/neon-x-hub/shatibi.git
cd shatibi/apps/web
npm install
npm run dev
```

---

## Codebase Overview (`apps/web`)

`apps/web/src/` follows a clean layered architecture:

- **`src/domain/`** — Pure domain entities, Quran numbering/partitioning/crosswalk rules, FSRS scheduling interfaces, repository contracts (`repositories/index.ts`), `StorageProvider` / `MushafPackageStore` (`storage/provider.ts`), and notification filtering (`notifications/types.ts`). Keep this layer free of framework (`next`, `react`) and Node `fs` imports.
- **`src/application/`** — Application services (`DeckApplicationService`, deck export/import codec).
- **`src/infrastructure/`** — Concrete implementations: `SegmonStorageProvider` & `StorageProvider` registry (`storage/registry.ts`), `FileSystemMushafPackageStore`, `MushafPageDiskCache`, ZIP Mushaf importer, and external content providers.
- **`src/presentation/` & `src/app/`** — Next.js App Router pages, API route handlers, and React UI components.

### Adding a New `StorageProvider` (e.g., SQLite or Remote)

1. Implement the `StorageProvider` interface from `apps/web/src/domain/storage/provider.ts` (including `init()`, `close()`, `verifyLocation()`, `initializeLocation()`, `relocateData()`, `cleanupLocation()`, and all 7 repositories).
2. Register your provider factory in `apps/web/src/infrastructure/storage/registry.ts` using `registerStorageProvider(medium, factory)`.
3. Add integration tests verifying CRUD, verification, and clean lifecycle close/reopen.

---

## Verification Checklist

Before pushing or opening a pull request, run all checks from the repository root:

```bash
npm run validate:notifications
npm run web:typecheck
npm run web:test
npm run web:build
```

All CI workflows (`.github/workflows/web-ci.yml` and `.github/workflows/notifications-ci.yml`) must pass cleanly.

---

## Release & Notification Entries (`.releases/pending/`)

If your PR introduces a user-facing feature, bug fix, or release announcement:

1. Generate a pending release entry:
   ```bash
   npm run release:new -- --app=web --bump=patch --notify
   ```
2. Edit the generated `.releases/pending/<timestamp>-*.md` file with clear Arabic title/summary (`titleAr`, `bodyAr`, optional `titleEn`/`bodyEn`) and concise bullet points for `CHANGELOG.md`.
3. Validate it with `npm run validate:notifications` (do **not** manually edit `notifications/notifications.json` for release items; the release workflow generates it automatically).

---

## Pull Request Guidelines

- Keep PRs focused on a single feature, fix, or refactor.
- Preserve existing documentation/comments unrelated to your change.
- Never commit runtime data directories (`apps/web/data/db/`, `apps/web/data/mushafs/`, `apps/web/data/cache/`, `.shatibi-paths.json`) or local assets/secrets.
- Write tests for new domain logic, storage behaviors, or API endpoints.

---

## Code of Conduct

Be respectful, constructive, and welcoming to all contributors. By participating in this project, you agree to keep discussions focused on improving the software for the community.
