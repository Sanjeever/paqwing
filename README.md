# PaqWing

[简体中文](README.zh-CN.md)

Self-hosted, expiring file transfers on Cloudflare Workers.

```sh
pnpm install --frozen-lockfile
pnpm setup:local
pnpm dev
```

Run `pnpm verify` to build and check the project. Install Chromium with
`pnpm exec playwright install chromium` and run `pnpm test:e2e` for browser and
API tests against isolated local D1 and R2 bindings.

Local setup creates a random `PAQWING_API_KEY` in `.dev.vars` if the file is
absent and applies local D1 migrations. For a file up to 64 MiB, send its raw bytes to
`POST /api/v1/transfers?file_name=archive.zip` with that key as a Bearer token.
The response contains a `download_url` and its expiration time. The recipient
can use the link directly, including with `curl --continue-at -`.

Open the home page to use the same key in the browser. Select or drop a file,
choose its retention, and copy the resulting link. The upload can be resumed in
the same tab for multipart files.

For larger files, `POST /api/v1/uploads` accepts `file_name`, `size_bytes`, and
optional `retention_hours`. Use the returned `part_bytes` to split the file,
then upload raw parts to `PUT /api/v1/uploads/{id}/parts/{part_number}` starting
at 1. `GET /api/v1/uploads/{id}` lists confirmed parts for resumption.
`POST /api/v1/uploads/{id}/complete` returns the download link.
`DELETE /api/v1/transfers/{id}` cancels an upload or revokes a download.

Point an agent at your instance's `/llms.txt` or `/openapi.json` and set
`PAQWING_API_KEY` in its runtime environment. Download links require only the
link. In public mode, retain the returned `upload_token` for managing an
anonymous transfer.

## Deploy to Cloudflare

Authenticate Wrangler, then provision the database and the private Standard R2
bucket. Adjust the location hint for your clients if needed.

```sh
pnpm exec wrangler login
pnpm exec wrangler d1 create paqwing-db
pnpm exec wrangler r2 bucket create paqwing-files --location apac
pnpm exec wrangler r2 bucket lifecycle add paqwing-files paqwing-expiration files/ \
  --expire-days 7 --abort-multipart-days 2
```

Set `PAQWING_D1_ID` to the UUID printed by `d1 create` and run
`pnpm deploy:init`. On PowerShell use `$env:PAQWING_D1_ID = '<uuid>'`. This applies
remote migrations and publishes the `paqwing` Worker with its five-minute cleanup
schedule. In key mode, the initial deployment generates the key in
`.wrangler/production-secrets.json` and uploads it as a Worker Secret. Keep the
generated key in your secret store. Use `pnpm deploy` for updates. It preserves
the existing Worker Secret.

For anonymous uploads, set `PAQWING_AUTH_MODE=public` when deploying. Downloads
still require a share link and the R2 bucket stays private. Authenticated files
can be up to 5 GiB and anonymous files up to 256 MiB. Active transfers share a
10 GiB capacity budget. Anonymous uploads also share 2 GiB and 100 new
transfers per UTC day. Anonymous links default to one hour and can last up to
24 hours. With an API key, the default is 24 hours and the maximum is 72 hours.

Links expire immediately. The scheduled job removes expired or canceled R2
objects and incomplete uploads in batches. The bucket lifecycle is a backstop.
