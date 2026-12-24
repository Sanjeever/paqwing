# 更新日志

[English](CHANGELOG.md)

## [2026-12-24] · 滚动基线

### 新增

- 支持直接 Fork 并接入 Cloudflare Workers Builds 自动滚动部署（`pnpm run deploy`）；`wrangler.jsonc` 不再硬编码 D1 UUID，并通过 `keep_vars: true` 保留控制台变量。
- 缺少 `PAQWING_API_KEY` 时提供浏览器内初始化引导：本地生成随机密钥、复制配置到 Worker Secret 后直接检查生效并解锁。
- 新增管理员活跃传输列表与实时存储配额视图（`GET /api/v1/transfers`），支持跨刷新续传未完成分片，并在公开模式下保留当前标签页的本机记录。
- 支持全窗口拖拽遮罩、剪贴板粘贴文件、分段有效期选择、3 路并发分片上传（带速率、分片进度与预计剩余时间）以及一键复制 `curl -fC -` 命令。
- 浏览器访问已过期或已撤销的 `/d/{share_token}` 链接时返回双语 HTML 404 提示页，命令行与 API 客户端保持返回 JSON 错误码。
- 设计 PaqWing 矢量折翼图标（`public/paqwing.svg`），建立 Tailwind v4 中性工具风主题变量、明暗/跟随系统切换、减弱动态适配、`Geist Mono` 等宽数字排版及 Workers Builds 页脚提交标识。
- 补齐 Vitest 单元测试、SQLite 基线结构测试、双语词条一致性校验，以及覆盖密钥、公开与初始化三种模式的 Playwright 端到端测试。
