# Shatibi Mobile (Flutter)

Cross-platform mobile application for Shatibi (Android & iOS), sharing brand assets, data schemas, and notification feeds with the web platform.

## Upcoming Setup

Initialize the Flutter project inside this directory:

```bash
flutter create --org dev.shatibi --project-name shatibi_mobile .
```

Once `pubspec.yaml` and `lib/` exist, `.github/workflows/mobile-ci.yml` and `scripts/release/release.mjs` will automatically run Flutter CI checks and bump `pubspec.yaml` versions on release.
