# PaqWing

[简体中文](README.zh-CN.md)

Self-hosted, expiring file transfers on Cloudflare Workers.

```sh
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm dev
```

Run `pnpm verify` to build and check the project.

Put a random URL-safe `PAQWING_API_KEY` of at least 32 characters in `.dev.vars`
before uploading. For a file up to 64 MiB, send its raw bytes to
`POST /api/v1/transfers?file_name=archive.zip` with that key as a Bearer token.
The response contains a `download_url` and its expiration time. The recipient
can use the link directly, including with `curl --continue-at -`.

For larger files, `POST /api/v1/uploads` accepts `file_name`, `size_bytes`, and
optional `retention_hours`. Use the returned `part_bytes` to split the file,
then upload raw parts to `PUT /api/v1/uploads/{id}/parts/{part_number}` starting
at 1. `GET /api/v1/uploads/{id}` lists confirmed parts for resumption.
`POST /api/v1/uploads/{id}/complete` returns the download link.
`DELETE /api/v1/transfers/{id}` cancels an upload or revokes a download.
