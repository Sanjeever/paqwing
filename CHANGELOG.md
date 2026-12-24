# Changelog

[简体中文](CHANGELOG.zh-CN.md)

## [2026-12-24] · Rolling baseline

### Added

- Fork-ready Cloudflare Workers Builds deployment (`pnpm run deploy`) using `wrangler.jsonc` without hardcoded D1 UUIDs, with `keep_vars: true` to preserve Dashboard variables across rolling updates.
- In-browser Worker setup flow when `PAQWING_API_KEY` is missing: generate a key locally, copy it, configure the Worker Secret and verify activation without CLI tooling.
- Active transfers and live storage quota panel (`GET /api/v1/transfers`) for signed-in owners, including cross-reload resumption for incomplete multipart uploads, plus per-tab history for anonymous sessions.
- Full-window drag-and-drop overlay, clipboard file paste, segmented retention picker, bounded 3-way concurrent multipart uploads with speed and ETA telemetry, and one-click `curl -fC -` copy.
- Bilingual HTML 404 page when opening expired or revoked `/d/{share_token}` links in a browser while keeping JSON error responses for CLI and API clients.
- Custom vector brand icon (`public/paqwing.svg`), Tailwind v4 semantic theme tokens with system/light/dark modes and reduced-motion support, `Geist Mono` tabular numerals, and `PAQWING_BUILD` commit footer stamp on Workers Builds.
- Vitest unit, SQLite schema baseline and i18n parity tests alongside Playwright end-to-end coverage across key, public and setup modes.
