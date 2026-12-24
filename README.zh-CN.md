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

也可以在首页用同一密钥登录，拖入或选择文件、设置有效期，再复制生成的链接。
分片上传可以在同一个浏览器标签页中继续。

较大的文件先用 `POST /api/v1/uploads` 提交 `file_name`、`size_bytes` 和可选的
`retention_hours`。按响应中的 `part_bytes` 切分文件，从第 1 片开始把原始字节发送到
`PUT /api/v1/uploads/{id}/parts/{part_number}`。通过 `GET /api/v1/uploads/{id}` 查询已确认分片后续传。
调用 `POST /api/v1/uploads/{id}/complete` 获取下载链接。
`DELETE /api/v1/transfers/{id}` 可以取消上传或撤销链接。

将实例的 `/llms.txt` 或 `/openapi.json` 提供给 Agent，并在 Agent 的运行环境设置
`PAQWING_API_KEY`。收件人凭下载链接取文件。公开模式下，保留响应中的 `upload_token`，
用于管理该次匿名传输。
