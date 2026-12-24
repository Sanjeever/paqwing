import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

export const transfers = sqliteTable(
  'transfers',
  {
    /** 分片会话和对象共享的内部标识。 */
    id: text().primaryKey(),
    /** 原始文件名，用于下载响应。 */
    file_name: text().notNull(),
    /** 保留容量，等于最终文件的字节数。 */
    size_bytes: integer().notNull(),
    /** 上传、可下载或删除阶段。 */
    state: text({ enum: ['writing', 'uploading', 'completing', 'ready', 'deleting'] }).notNull(),
    /** 下载链接中随机生成的凭据。 */
    share_token: text().notNull().unique(),
    /** 匿名操作凭据的摘要，密钥模式可为空。 */
    upload_digest: text(),
    /** 文件提交后继续保留的小时数。 */
    retention_hours: integer().notNull(),
    /** 传输创建时间，单位毫秒。 */
    created_at: integer().notNull(),
    /** 上传时为上传截止，提交后为下载截止，单位毫秒。 */
    expires_at: integer().notNull(),
    /** 已提交 R2 文件的实体标记。 */
    etag: text(),
    /** R2 分片上传会话标识，单请求上传为空。 */
    multipart_id: text(),
    /** 当前完成尝试的截止时间，单位毫秒。 */
    completion_lease: integer(),
  },
  table => [
    index('transfers_expiration').on(table.expires_at),
    index('transfers_created').on(table.created_at),
  ]
)

export const publicAdmissions = sqliteTable(
  'public_admissions',
  {
    /** 已占用匿名额度的传输标识。 */
    transfer_id: text().primaryKey(),
    /** UTC 日期，匿名额度按日结算。 */
    day: text().notNull(),
    /** 本次传输占用的匿名字节数。 */
    size_bytes: integer().notNull(),
  },
  table => [index('public_admissions_day').on(table.day)]
)

export type Transfer = typeof transfers.$inferSelect

export const parts = sqliteTable(
  'parts',
  {
    /** 该分片所属传输。 */
    transfer_id: text().notNull(),
    /** 从 1 开始的分片序号。 */
    part_number: integer().notNull(),
    /** 该分片的 R2 实体标记，写入中为空。 */
    etag: text(),
    /** 当前写入尝试的截止时间，单位毫秒。 */
    lease_until: integer().notNull(),
  },
  table => [uniqueIndex('parts_transfer_number').on(table.transfer_id, table.part_number)]
)

export type Part = typeof parts.$inferSelect
