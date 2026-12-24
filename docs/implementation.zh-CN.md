# 实现说明

[English](implementation.md) · [使用指南](../README.zh-CN.md) · [更新日志](../CHANGELOG.zh-CN.md)

## 运行架构

PaqWing 在 Cloudflare Workers 上运行单个 TanStack Start 应用。Static Assets 负责分发客户端资源、内置 Geist 字体与 `/paqwing.svg`；[Worker 入口](../src/server.ts)处理 `/api/v1/*`、`/d/{share_token}`、`/openapi.json`、`/llms.txt`、HTML 响应以及每 5 分钟执行一次的清理任务。

D1 存储传输元数据、分片租约与每日匿名额度计数，私有 R2 在 `files/{id}` 路径下存储文件内容。下载请求先查 D1 再读取 R2，固定返回 `Content-Type: application/octet-stream`、`Content-Disposition: attachment`、`Cache-Control: private, no-store` 与 `X-Content-Type-Options: nosniff`，防止上传文件在同源执行脚本。

链接无效、已撤销或已过期时，[下载处理函数](../src/server/transfers.ts)根据 `Accept` 请求头区分客户端：请求 `text/html` 的浏览器 `GET` 请求返回双语 404 提示页（[expired-page.ts](../src/server/expired-page.ts)），命令行与 API 调用方仍收到 `{"error":"not_found"}`。

样式采用 Tailwind CSS v4，主题变量定义在 [theme.css](../src/styles/theme.css)，基础色板与减弱动态规则位于 [base.css](../src/styles/base.css)，控件与工作台 BEM 样式分置在 [controls.css](../src/styles/controls.css) 和 [workbench.css](../src/styles/workbench.css)。主题切换在首屏绘制前同步写入 `data-theme` 与 `<meta name="color-scheme">`，并通过 `storage` 事件在多标签页间保持同步。

## 本地开发

Node.js 版本参照 [CI](../.github/workflows/verify.yml)，包管理器使用 pnpm。首次克隆后执行：

```sh
pnpm install --frozen-lockfile
pnpm start:local
```

[本地初始化脚本](../scripts/init-local.mjs)在缺少 `.dev.vars` 时生成随机 `PAQWING_API_KEY`，向 `.wrangler/paqwing` 应用本地 D1 迁移并启动 `vite dev`。不要提交 `.dev.vars`。

如需隔离的本地存储目录，先运行 `pnpm init:local`，再执行 `pnpm exec wrangler d1 migrations apply DB --local --persist-to <目录>`，将 `PAQWING_STATE_DIR` 指向该目录后运行 `pnpm dev`。

**重置会永久删除本地数据。** 先停止开发服务，再执行 `pnpm reset:local`。该命令清空 `.wrangler/paqwing`，保留 `.dev.vars`，重新建库并启动。设置了 `PAQWING_STATE_DIR` 时重置命令会拒绝执行。

## 数据库升级

滚动更新的表结构基线为 [0000_schema.sql](../migrations/0000_schema.sql)。修改 [schema.ts](../src/server/schema.ts) 后执行 `pnpm db:generate --name <name>` 并核对生成的 SQL。保持每张表、字段和索引都有清晰注释，不使用数据库外键或触发器，关联清理与一致性由应用层保证。

公开发布后只追加新迁移，不改动已应用的 SQL 或 snapshot。由于远程 D1 迁移先于 Worker 部署且回退 Worker 不会撤销表变更，新增迁移必须保证旧版本 Worker 仍可正常运行。[数据库测试](../tests/database.test.ts)使用 Node 内置 `node:sqlite` 验证空库初始化与索引约束。

## 传输、额度与清理

所有容量与时间上限集中定义在 [limits.ts](../src/shared/limits.ts)：

- 单请求直传上限：64 MiB（`SINGLE_UPLOAD_BYTES`）
- 分片大小：32 MiB（`PART_BYTES`）
- 单文件上限：认证模式 5 GiB（`MAX_FILE_BYTES`），匿名模式 256 MiB（`PUBLIC_FILE_BYTES`）
- 活跃总容量预算：10 GiB（`STORAGE_BYTES`）且不超过 1,024 条传输（`MAX_TRANSFERS`）
- 匿名每日额度：按 UTC 日期计 2 GiB（`PUBLIC_DAILY_BYTES`）与 100 次新传输（`PUBLIC_DAILY_TRANSFERS`）
- 保留时长：认证模式 1 / 24 / 72 小时（默认 24），匿名模式 1 / 24 小时（默认 1）

`reserve()` 在同一个 D1 批次中原子校验并预留总容量与匿名日额度。分片写入通过 15 分钟分片租约与 `FixedLengthStream` 防止并发重试覆盖已确认分片；合并阶段使用 60 秒完成租约，若 R2 已完成但 D1 尚未更新状态，重复提交完成请求可安全恢复。

浏览器端[上传引擎](../src/client/upload.ts)最多并行上传 3 个分片，按片实时聚合进度、速率与预计剩余时间，并在会话存储中记录未完成元数据以便跨刷新续传。点击暂停会立刻中止全部在途分片；若某片发生网络错误，则停止派发新分片并等待其余健康分片提交完成，续传时不再重复上传已确认分片。

链接到期或撤销后立即失效。每 5 分钟触发的清理任务（`sweep()`）每批最多清理 12 条过期或取消记录，以适配 Workers Free 的单次子请求上限，清理失败时延迟 5 分钟重试。可选的 R2 生命周期规则作为对象回收兜底。

## 部署

资源名称和 Workers Builds 配置见[部署步骤](../README.zh-CN.md#在-cloudflare-部署)。保持 [wrangler.jsonc](../wrangler.jsonc) 中的绑定名（`DB`、`FILES`、`REQUEST_LIMIT`）不变。

`wrangler.jsonc` 不写 `database_id` 和 `vars`，并显式开启 `"keep_vars": true`。Wrangler 会按名称解析账号下的 `paqwing-db`，同时在每次自动滚动部署时保留你在 Cloudflare 控制台设置的 `PAQWING_AUTH_MODE` 等变量，Fork 无需改动仓库代码。

同账号部署多个实例时，在对应 Fork 的 `wrangler.jsonc` 中修改为彼此独立的 `name`、`database_name` 和 `bucket_name`。通过 Workers Builds 构建时，[vite.config.ts](../vite.config.ts) 自动注入 `WORKERS_CI_COMMIT_SHA` 与构建时间至 `PAQWING_BUILD` 并在页脚展示。

## 验证

执行 `pnpm verify` 可一次性运行类型检查、Oxlint、Oxfmt 格式校验、Vitest 单元与数据库测试及生产构建。运行 `pnpm exec playwright install chromium` 后执行 `pnpm test:e2e`，可在本地隔离的 D1 与 R2 上启动 3 个 Worker 实例（密钥模式、公开模式、未配置密钥的初始化模式）验证完整链路。本地已有 Chrome 时可设置 `PLAYWRIGHT_CHANNEL=chrome` 复用。
