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
