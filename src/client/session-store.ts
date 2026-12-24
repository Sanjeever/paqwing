import { z } from 'zod'

const RECENT_KEY = 'paqwing.session.recent'
const PENDING_KEY = 'paqwing.session.pending'

const recentEntry = z.object({
  /** 传输内部标识。 */
  id: z.string(),
  /** 原始文件名。 */
  file_name: z.string(),
  /** 文件大小，单位字节。 */
  size_bytes: z.number().int().nonnegative(),
  /** 下载链接。 */
  download_url: z.url(),
  /** 到期时间，ISO 字符串。 */
  expires_at: z.iso.datetime(),
  /** 匿名管理令牌，管理员模式为空。 */
  upload_token: z.string().optional(),
})

const pendingEntry = z.object({
  /** 上传会话标识。 */
  id: z.string(),
  /** 文件名，用于刷新后校验续传目标。 */
  file_name: z.string(),
  /** 文件大小，用于刷新后校验续传目标。 */
  size_bytes: z.number().int().positive(),
  /** 单片大小，单位字节。 */
  part_bytes: z.number().int().positive(),
  /** 上传会话截止时间。 */
  upload_expires_at: z.iso.datetime(),
  /** 匿名管理令牌，管理员模式为空。 */
  upload_token: z.string().optional(),
})

export type SessionReceipt = z.infer<typeof recentEntry>
export type PendingUpload = z.infer<typeof pendingEntry>

export function loadSessionReceipts(): SessionReceipt[] {
  try {
    const raw = sessionStorage.getItem(RECENT_KEY)
    if (!raw) return []
    const parsed = z.array(recentEntry).safeParse(JSON.parse(raw))
    if (!parsed.success) return []
    const now = Date.now()
    const valid = parsed.data.filter(item => Date.parse(item.expires_at) > now)
    if (valid.length !== parsed.data.length) saveSessionReceipts(valid)
    return valid
  } catch {
    return []
  }
}

export function saveSessionReceipts(items: SessionReceipt[]) {
  try {
    sessionStorage.setItem(RECENT_KEY, JSON.stringify(items.slice(0, 50)))
  } catch {
    /* 禁用存储时保留内存状态。 */
  }
}

export function loadPendingUpload(): PendingUpload | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY)
    if (!raw) return null
    const parsed = pendingEntry.safeParse(JSON.parse(raw))
    if (!parsed.success || Date.parse(parsed.data.upload_expires_at) <= Date.now()) {
      clearPendingUpload()
      return null
    }
    return parsed.data
  } catch {
    return null
  }
}

export function savePendingUpload(item: PendingUpload) {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(item))
  } catch {
    /* 禁用存储时保留内存状态。 */
  }
}

export function clearPendingUpload() {
  try {
    sessionStorage.removeItem(PENDING_KEY)
  } catch {
    /* 忽略不可用存储。 */
  }
}
