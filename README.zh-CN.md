# PaqWing

[English](README.md)

部署在 Cloudflare Workers 上的临时文件中转服务。

```sh
pnpm install --frozen-lockfile
pnpm setup:local
pnpm dev
```

运行 `pnpm verify` 构建并检查项目。通过 `pnpm exec playwright install chromium` 安装
Chromium，再运行 `pnpm test:e2e`，在隔离的本地 D1 和 R2 上验证浏览器与 API 流程。

本地初始化会在 `.dev.vars` 不存在时生成随机 `PAQWING_API_KEY`，并应用本地 D1 迁移。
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

## 部署到 Cloudflare

登录 Wrangler，创建数据库和使用 Standard 存储类型的私有 R2 桶。可以按客户端位置调整位置提示。

```sh
pnpm exec wrangler login
pnpm exec wrangler d1 create paqwing-db
pnpm exec wrangler r2 bucket create paqwing-files --location apac
pnpm exec wrangler r2 bucket lifecycle add paqwing-files paqwing-expiration files/ \
  --expire-days 7 --abort-multipart-days 2
```

将 `d1 create` 输出的 UUID 设置为 `PAQWING_D1_ID`，再执行 `pnpm deploy:init`。PowerShell
可用 `$env:PAQWING_D1_ID = '<uuid>'`。该命令应用远程迁移并部署 `paqwing` Worker，清理任务每五分钟执行一次。
密钥模式下，首次部署会将生成的密钥写入 `.wrangler/production-secrets.json`，并上传为 Worker Secret。
将密钥保存到自己的密钥库。升级使用 `pnpm deploy`，沿用现有的 Worker Secret。

若要接受匿名上传，部署时将 `PAQWING_AUTH_MODE` 设为 `public`。下载仍需分享链接，R2 桶保持私有。
认证上传单文件上限为 5 GiB，匿名上传为 256 MiB。所有活跃传输共享 10 GiB 容量，匿名上传
每天另有 2 GiB 和 100 次新传输的额度，按 UTC 日期计算。匿名链接默认保留 1 小时，最长 24 小时。
密钥上传默认保留 24 小时，最长 72 小时。

链接到期即失效。定时任务分批清理过期或已取消的 R2 对象和未完成的分片上传，由 R2 生命周期规则兜底。
