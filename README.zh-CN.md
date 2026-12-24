# PaqWing

[English](README.md)

部署在 Cloudflare Workers 上的临时文件中转服务。

```sh
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm dev
```

运行 `pnpm verify` 构建并检查项目。

上传前，在 `.dev.vars` 设置随机生成的 `PAQWING_API_KEY`，使用至少 32 个 URL 安全字符。
64 MiB 以内的文件可以直接发送到 `POST /api/v1/transfers?file_name=archive.zip`，
请求以 Bearer Token 携带密钥，正文为文件字节。响应包含 `download_url` 和到期时间。
收件人可直接使用链接下载，也可用 `curl --continue-at -` 续传。
