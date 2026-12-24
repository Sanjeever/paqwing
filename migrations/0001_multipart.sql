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
-- R2 分片会话标识，迁移前的单文件记录保留空值。
ALTER TABLE `transfers` ADD `multipart_id` text;
--> statement-breakpoint
-- 完成尝试租约的截止时间，单位毫秒。
ALTER TABLE `transfers` ADD `completion_lease` integer;
