# PaqWing

[English](README.md) · [本地开发](docs/implementation.zh-CN.md#本地开发) · [实现说明](docs/implementation.zh-CN.md) · [更新日志](CHANGELOG.zh-CN.md)

PaqWing 是面向浏览器、命令行与 AI Agent 的自托管临时文件中转服务。
应用运行在你的 Cloudflare Workers 上，传输状态与配额存放在 D1，文件存放在私有 R2 存储桶。

## 在 Cloudflare 部署

1. [Fork PaqWing](https://github.com/Sanjeever/paqwing/fork)，仅复制 `main` 分支即可。
2. 按 [Wrangler 配置](wrangler.jsonc) 创建空的 D1 数据库 `paqwing-db` 和使用 Standard 存储类型的私有 R2 存储桶 `paqwing-files`。建议补充生命周期规则作为过期清理兜底：
   ```sh
   wrangler r2 bucket lifecycle add paqwing-files paqwing-expiration files/ \
     --expire-days 7 --abort-multipart-days 2
   ```
   同账号部署多个实例时，请先阅读[多实例部署说明](docs/implementation.zh-CN.md#部署)。
3. 在 Workers 和 Pages 创建应用，连接 GitHub 并选择你的 Fork。Worker 名称填 `paqwing`，生产分支选 `main`。构建命令留空，部署命令填 `pnpm run deploy`。关闭其他分支的自动构建。
4. 打开部署完成的首页，点击「生成密钥」。离线保存副本并保留当前标签页。前往 Cloudflare 对应 Worker 的「设置 → 变量和机密」，添加名为 `PAQWING_API_KEY` 的 **Secret** 并部署。
5. 回到原页面点击「检查配置」，系统检测到密钥后即自动解锁上传。

如需开放匿名上传，在「变量和机密」中新增普通变量 `PAQWING_AUTH_MODE`，值设为 `public` 并部署。
下载仍需持有分享链接，R2 存储桶保持私有。后续滚动部署会保留你在控制台配置的变量。

## 滚动更新

PaqWing 通过 `main` 持续发布更新，由你决定同步时机。

1. 查看[更新日志](CHANGELOG.zh-CN.md)确认表结构或行为变化。
2. 在 GitHub 打开自己的 Fork，选择 `main` 并点击 **Sync fork → Update branch**。若曾修改过资源名称，解决冲突时保留本地配置。
3. Cloudflare Workers Builds 自动执行构建、远程 D1 迁移与部署，沿用既有数据库、存储桶、变量和密钥。页脚会显示当前运行的提交哈希。

## 浏览器使用

密钥模式下输入 `PAQWING_API_KEY` 解锁；公开模式打开页面即可上传。

- 拖放文件到窗口任意位置、直接粘贴剪贴板文件或截图，或点击选择文件。
- 选择有效期（密钥模式支持 1 / 24 / 72 小时，匿名上传支持 1 / 24 小时）并开始上传。
- 大文件自动按 32 MiB 并发分片上传，实时显示速率、分片进度与预计剩余时间，支持随时暂停与断点续传。
- 完成后可一键复制下载链接或现成的 `curl -fC -` 命令。
- 已登录管理员可查看全部活跃与上传中的传输、实时存储配额，支持复制链接、跨刷新续传和随时撤销；匿名上传在当前浏览器标签页保留本机记录。

## 命令行与 Agent 接入

将实例的 `/llms.txt` 或 `/openapi.json` 提供给 Agent，并在其运行环境设置 `PAQWING_API_KEY`。

64 MiB 以内直接上传原始字节：

```sh
curl -fsS -H "Authorization: Bearer ${PAQWING_API_KEY}" \
  -H 'Content-Type: application/octet-stream' \
  --data-binary @archive.zip \
  'https://your-instance.example/api/v1/transfers?file_name=archive.zip&retention_hours=24'
```

更大文件（认证上限 5 GiB，匿名上限 256 MiB）：

1. 调用 `POST /api/v1/uploads` 提交 `file_name`、`size_bytes` 及可选 `retention_hours`，获取 `id` 与 `part_bytes`。
2. 从第 1 片起，将原始字节上传至 `PUT /api/v1/uploads/{id}/parts/{part_number}`。
3. 中断后通过 `GET /api/v1/uploads/{id}` 查询已确认分片，仅补传缺失分片。
4. 调用 `POST /api/v1/uploads/{id}/complete` 获取 `download_url` 和 `expires_at`。
5. 管理员可调用 `GET /api/v1/transfers` 查看活跃传输与剩余额度，调用 `DELETE /api/v1/transfers/{id}` 取消上传或撤销链接。

收件人可直接在浏览器打开链接，或执行 `curl -fC - -o archive.zip "$DOWNLOAD_URL"` 断点续传下载。
公开模式下请妥善保存响应中的 `upload_token`，用于后续管理该次匿名传输。

[验证与开发说明](docs/implementation.zh-CN.md#验证) · [MIT 许可证](LICENSE)
