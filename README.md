# PaqWing

[简体中文](README.zh-CN.md) · [Local development](docs/implementation.md#local-development) · [Implementation](docs/implementation.md) · [Changelog](CHANGELOG.md)

PaqWing is a self-hosted, expiring file transfer service for browsers, CLI tools
and AI agents. Your Cloudflare account runs the application on Workers, tracks
transfers and quotas in D1, and stores objects in private R2.

## Start on Cloudflare

1. [Fork PaqWing](https://github.com/Sanjeever/paqwing/fork). Copying `main` is enough.
2. Create an empty D1 database named `paqwing-db` and a private Standard R2 bucket named `paqwing-files` to match the [Wrangler configuration](wrangler.jsonc). Optionally add a bucket lifecycle rule as an expiration backstop:
   ```sh
   wrangler r2 bucket lifecycle add paqwing-files paqwing-expiration files/ \
     --expire-days 7 --abort-multipart-days 2
   ```
   For multiple instances in one account, see [multi-instance deployment](docs/implementation.md#deployment).
3. In Workers & Pages, create an application, connect GitHub and select your fork. Set the Worker name to `paqwing` and the production branch to `main`. Leave the build command blank. Set the deploy command to `pnpm run deploy`. Disable builds for other branches.
4. Open your deployed site and click **Generate key**. Store a copy offline and keep the tab open. In Cloudflare, open the Worker's **Settings → Variables and Secrets**, add `PAQWING_API_KEY` as a **Secret** and deploy.
5. Return to the tab and click **Check configuration**. PaqWing detects the secret and unlocks uploads.

To allow anonymous uploads, add `PAQWING_AUTH_MODE` with the value `public`
under **Variables and Secrets** and deploy. Downloads still require a share
link, and the R2 bucket stays private. Rolling updates preserve Dashboard
variables.

## Update your instance

PaqWing delivers rolling updates on `main`. You decide when to sync your fork.

1. Review the [changelog](CHANGELOG.md) for schema or behavior notes.
2. Open your GitHub fork on `main` and click **Sync fork → Update branch**. If you customized resource names, preserve those changes when resolving conflicts.
3. Cloudflare Workers Builds compiles the updated branch, applies remote D1 migrations and deploys the Worker while keeping your existing database, bucket, variables and secrets. The footer displays the deployed commit hash.

## Use in the browser

Sign in with `PAQWING_API_KEY` in key mode, or open the page directly in public
mode.

- Drop a file anywhere on the window, paste from the clipboard or choose a file.
- Pick a retention window (`1 hour`, `24 hours`, or `72 hours` with an API key; `1 hour` or `24 hours` for anonymous uploads) and start the upload.
- Large files split automatically into 32 MiB parts with bounded concurrency, live transfer speed and ETA. Pause or resume from confirmed parts at any time.
- Copy the share link or a ready-to-run `curl -fC -` command.
- Signed-in owners see all active and in-progress transfers with live storage quota, one-click link/curl copying, cross-reload resume for incomplete uploads and immediate revocation. Anonymous sessions keep their own links for the current browser tab.

## Use with CLI and agents

Point an agent at `/llms.txt` or `/openapi.json` on your instance and expose
`PAQWING_API_KEY` in its runtime environment.

Direct upload up to 64 MiB:

```sh
curl -fsS -H "Authorization: Bearer ${PAQWING_API_KEY}" \
  -H 'Content-Type: application/octet-stream' \
  --data-binary @archive.zip \
  'https://your-instance.example/api/v1/transfers?file_name=archive.zip&retention_hours=24'
```

Larger files up to 5 GiB (256 MiB for anonymous uploads):

1. `POST /api/v1/uploads` with `file_name`, `size_bytes` and optional `retention_hours` returns `id` and `part_bytes`.
2. `PUT /api/v1/uploads/{id}/parts/{part_number}` uploads numbered raw parts starting at 1.
3. `GET /api/v1/uploads/{id}` lists confirmed parts for resumption.
4. `POST /api/v1/uploads/{id}/complete` returns the `download_url` and `expires_at`.
5. `GET /api/v1/transfers` lists active transfers and remaining quota (API key required). `DELETE /api/v1/transfers/{id}` cancels an upload or revokes a link.

Recipients download directly with any browser or `curl -fC - -o archive.zip "$DOWNLOAD_URL"`.
In public mode, retain the returned `upload_token` to manage an anonymous transfer.

[Verification](docs/implementation.md#verification) · [MIT license](LICENSE)
