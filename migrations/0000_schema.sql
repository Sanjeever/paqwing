-- 保存每个待上传或已确认的分片。
CREATE TABLE `parts` (
    `transfer_id` text NOT NULL, -- 分片所属的传输标识。
    `part_number` integer NOT NULL, -- 从 1 开始的分片编号。
    `etag` text, -- R2 确认的分片实体标记。
    `lease_until` integer NOT NULL -- 分片写入租约的截止时间，单位毫秒。
);
--> statement-breakpoint
-- 每次传输只能有一个相同编号的分片。
CREATE UNIQUE INDEX `parts_transfer_number` ON `parts` (`transfer_id`,`part_number`);
--> statement-breakpoint
-- 记录匿名上传占用的每日额度，保留至 UTC 日期结束。
CREATE TABLE `public_admissions` (
    `transfer_id` text PRIMARY KEY NOT NULL, -- 传输标识。
    `day` text NOT NULL, -- UTC 日期。
    `size_bytes` integer NOT NULL -- 预留的文件字节数。
);
--> statement-breakpoint
-- 按日统计额度，并删除以往记录。
CREATE INDEX `public_admissions_day` ON `public_admissions` (`day`);
--> statement-breakpoint
-- 文件元数据和对象操作状态。
CREATE TABLE `transfers` (
    `id` text PRIMARY KEY NOT NULL, -- 对象及传输标识。
    `file_name` text NOT NULL, -- 下载附件的原始文件名。
    `size_bytes` integer NOT NULL, -- 文件大小和容量预留，以字节计。
    `state` text NOT NULL, -- 上传、可下载和清理阶段。
    `share_token` text NOT NULL, -- 下载凭据。
    `upload_digest` text, -- 匿名操作凭据摘要。
    `retention_hours` integer NOT NULL, -- 上传完成后的保留小时数。
    `created_at` integer NOT NULL, -- 传输创建时间，单位毫秒。
    `expires_at` integer NOT NULL, -- 当前阶段过期时间，单位毫秒。
    `etag` text, -- 已完成对象的实体标记。
    `multipart_id` text, -- R2 分片上传会话标识，单请求上传为空。
    `completion_lease` integer -- 完成尝试租约的截止时间，单位毫秒。
);
--> statement-breakpoint
-- 按分享凭据定位可下载对象。
CREATE UNIQUE INDEX `transfers_share_token_unique` ON `transfers` (`share_token`);
--> statement-breakpoint
-- 依照过期时间查找待清理传输。
CREATE INDEX `transfers_expiration` ON `transfers` (`expires_at`);
--> statement-breakpoint
-- 依照创建时间倒序列出活跃传输。
CREATE INDEX `transfers_created` ON `transfers` (`created_at`);
