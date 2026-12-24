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
    `expires_at` integer NOT NULL, -- 当前阶段过期时间，单位毫秒。
    `etag` text -- 已完成对象的实体标记。
);
--> statement-breakpoint
-- 按分享凭据定位可下载对象。
CREATE UNIQUE INDEX `transfers_share_token_unique` ON `transfers` (`share_token`);
--> statement-breakpoint
-- 依照过期时间查找待清理传输。
CREATE INDEX `transfers_expiration` ON `transfers` (`expires_at`);
