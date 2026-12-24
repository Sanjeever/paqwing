# Implementation

[简体中文](implementation.zh-CN.md) · [User guide](../README.md) · [Changelog](../CHANGELOG.md)

## Runtime

One TanStack Start application runs on Cloudflare Workers. Static Assets serves
client bundles, bundled Geist fonts and `/paqwing.svg`. The [Worker entry](../src/server.ts)
handles `/api/v1/*`, `/d/{share_token}`, `/openapi.json`, `/llms.txt`, HTML pages
and the five-minute cleanup cron.

D1 stores transfer metadata, multipart leases and daily anonymous admission
counters. Private R2 stores uploaded objects under `files/{id}`. Downloads check
D1 before reading R2 and always respond with `Content-Type: application/octet-stream`,
`Content-Disposition: attachment`, `Cache-Control: private, no-store` and
`X-Content-Type-Options: nosniff` so untrusted uploads cannot execute on the
application origin.

When a download token is invalid, revoked or expired, [the download handler](../src/server/transfers.ts)
checks `Accept`: browser `GET` requests requesting `text/html` receive a
bilingual 404 HTML page ([expired-page.ts](../src/server/expired-page.ts)),
while CLI and API callers receive JSON `{"error":"not_found"}`.

Styling uses Tailwind CSS v4 with semantic tokens in [theme.css](../src/styles/theme.css),
base variables and reduced-motion rules in [base.css](../src/styles/base.css),
and BEM component classes in [controls.css](../src/styles/controls.css) and
[workbench.css](../src/styles/workbench.css). Theme overrides update both
`data-theme` and `<meta name="color-scheme">` before first paint and synchronize
across tabs via `storage` events.

## Local development

Use the Node.js version in [CI](../.github/workflows/verify.yml) and pnpm. From
a fresh checkout run:

```sh
pnpm install --frozen-lockfile
pnpm start:local
```

[Local initialization](../scripts/init-local.mjs) creates `.dev.vars` with a
random `PAQWING_API_KEY` if the file is absent, applies local D1 migrations to
`.wrangler/paqwing` and starts `vite dev`. Keep `.dev.vars` out of Git.

For separate local storage, run `pnpm init:local` if needed, apply migrations
with `pnpm exec wrangler d1 migrations apply DB --local --persist-to <directory>`,
set `PAQWING_STATE_DIR` to that directory and run `pnpm dev`.

**Destructive reset.** Stop the dev server before running `pnpm reset:local`.
It deletes `.wrangler/paqwing`, keeps `.dev.vars`, re-applies migrations and
restarts. It refuses to run while `PAQWING_STATE_DIR` is set.

## Database upgrades

The rolling baseline schema is [0000_schema.sql](../migrations/0000_schema.sql).
Update [schema.ts](../src/server/schema.ts), run `pnpm db:generate --name <name>`
and inspect the generated SQL. Keep comments on every table, column and index,
and avoid database foreign keys or triggers (integrity and cleanup are handled in
application code).

Once published, append new migrations without modifying applied SQL or
snapshots. Keep the previous Worker build functional against newly migrated
tables because remote D1 migration succeeds before Worker deployment and is not
reverted on rollback. [Database tests](../tests/database.test.ts) verify fresh
installs and baseline constraints using `node:sqlite`.

## Transfers, quotas and cleanup

All numeric caps live in [limits.ts](../src/shared/limits.ts):

- Single-request upload limit: 64 MiB (`SINGLE_UPLOAD_BYTES`)
- Multipart chunk size: 32 MiB (`PART_BYTES`)
- File size limit: 5 GiB authenticated (`MAX_FILE_BYTES`), 256 MiB anonymous (`PUBLIC_FILE_BYTES`)
- Active storage budget: 10 GiB (`STORAGE_BYTES`) and 1,024 transfers (`MAX_TRANSFERS`)
- Anonymous daily budget: 2 GiB (`PUBLIC_DAILY_BYTES`) and 100 transfers (`PUBLIC_DAILY_TRANSFERS`) per UTC day
- Retention: 1 / 24 / 72 hours authenticated (default 24), 1 / 24 hours anonymous (default 1)

`reserve()` enforces storage and daily admission caps atomically inside a single
D1 batch. Multipart writes claim 15-minute per-part leases and stream through
`FixedLengthStream` so concurrent retries cannot overwrite confirmed parts.
Completion uses a 60-second lease and recovers cleanly if R2 finalized before D1
recorded `ready`.

The browser [upload engine](../src/client/upload.ts) runs up to 3 part uploads
concurrently, tracks in-flight progress per part and persists session metadata
for cross-reload resumption. Pausing aborts all active requests immediately; a
single-part network failure stops scheduling new parts while letting healthy
in-flight parts commit so resuming skips them.

Links become inaccessible immediately upon expiration or revocation. The
five-minute cron job (`sweep()`) deletes up to 12 expired or canceled transfers
per tick to stay within Workers Free subrequest limits, retrying failures with a
five-minute backoff. The optional R2 lifecycle rule acts as a storage backstop.

## Deployment

Follow the [Cloudflare setup](../README.md#start-on-cloudflare) for resource
names and Workers Builds settings. Keep binding names (`DB`, `FILES`,
`REQUEST_LIMIT`) stable in [wrangler.jsonc](../wrangler.jsonc).

`wrangler.jsonc` intentionally omits `database_id` and `vars` and enables
`"keep_vars": true`. Wrangler resolves `paqwing-db` by name in your account and
preserves Dashboard variables such as `PAQWING_AUTH_MODE=public` across rolling
deployments without requiring changes inside your fork.

To run multiple instances in one Cloudflare account, give each fork distinct
`name`, `database_name` and `bucket_name` values in `wrangler.jsonc`. When
built on Workers Builds, [vite.config.ts](../vite.config.ts) embeds
`WORKERS_CI_COMMIT_SHA` and the build timestamp into `PAQWING_BUILD` for display
in the footer.

## Verification

Run `pnpm verify` to execute typechecking, Oxlint, Oxfmt checks, Vitest unit and
database tests, and a production build. Install Chromium with
`pnpm exec playwright install chromium` and run `pnpm test:e2e` to test three
isolated local Workers (key mode, public mode and missing-key setup mode)
against local D1 and R2 bindings. Set `PLAYWRIGHT_CHANNEL=chrome` to reuse an
installed Chrome binary locally.
