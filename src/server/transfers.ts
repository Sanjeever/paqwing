import {
  DEFAULT_RETENTION_HOURS,
  HOUR,
  MAX_TRANSFERS,
  PART_BYTES,
  PUBLIC_DAILY_BYTES,
  PUBLIC_DAILY_TRANSFERS,
  PUBLIC_DEFAULT_RETENTION_HOURS,
  PUBLIC_RETENTION_HOURS,
  RETENTION_HOURS,
  SINGLE_UPLOAD_BYTES,
  STORAGE_BYTES,
  UPLOAD_TTL,
} from '../shared/limits'
import { allowCreate, allowManage, digest, limit, requireAdmin, token } from './auth'
import type { Env } from './env'
import { acceptsHtml, expiredDownloadResponse } from './expired-page'
import { contentLength, fail, json } from './http'
import type { Transfer } from './schema'

export const objectKey = (id: string) => `files/${id}`
const today = () => new Date().toISOString().slice(0, 10)

export function fileName(value: unknown) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > 240 ||
    // oxlint-disable-next-line no-control-regex -- 文件名不能携带控制字符。
    /[\x00-\x1f\x7f/\\]/.test(value) ||
    value === '.' ||
    value === '..'
  ) {
    return fail(400, 'invalid_filename')
  }
  return value.toWellFormed()
}

export function retentionHours(value: unknown, admin: boolean) {
  if (
    value !== null &&
    value !== undefined &&
    typeof value !== 'number' &&
    typeof value !== 'string'
  ) {
    return fail(400, 'invalid_retention')
  }
  const hours =
    value === null || value === undefined
      ? admin
        ? DEFAULT_RETENTION_HOURS
        : PUBLIC_DEFAULT_RETENTION_HOURS
      : Number(value)
  const allowed = admin ? RETENTION_HOURS : PUBLIC_RETENTION_HOURS
  if (!allowed.some(option => option === hours)) return fail(400, 'invalid_retention')
  return hours
}

export async function reserve(env: Env, admin: boolean, name: string, size: number, hours: number) {
  const id = crypto.randomUUID()
  const shareToken = token()
  const uploadToken = admin ? undefined : token()
  const uploadDigest = uploadToken ? await digest(uploadToken) : null
  const now = Date.now()
  const day = today()
  const insert = env.DB.prepare(`
    INSERT INTO transfers (id, file_name, size_bytes, state, share_token, upload_digest, retention_hours, created_at, expires_at)
    SELECT ?, ?, ?, 'writing', ?, ?, ?, ?, ?
    WHERE (SELECT coalesce(sum(size_bytes), 0) FROM transfers) + ? <= ?
      AND (SELECT count(*) FROM transfers) < ?
      AND (? OR (SELECT coalesce(sum(size_bytes), 0) FROM public_admissions WHERE day = ?) + ? <= ?
             AND (SELECT count(*) FROM public_admissions WHERE day = ?) < ?)
  `).bind(
    id,
    name,
    size,
    shareToken,
    uploadDigest,
    hours,
    now,
    now + UPLOAD_TTL,
    size,
    STORAGE_BYTES,
    MAX_TRANSFERS,
    Number(admin),
    day,
    size,
    PUBLIC_DAILY_BYTES,
    day,
    PUBLIC_DAILY_TRANSFERS
  )
  const admission = env.DB.prepare(`
    INSERT INTO public_admissions (transfer_id, day, size_bytes)
    SELECT id, ?, size_bytes FROM transfers WHERE id = ? AND upload_digest IS NOT NULL
  `).bind(day, id)
  const [created] = await env.DB.batch([insert, admission])
  if (!created.meta.changes) return fail(admin ? 507 : 429, 'quota_exceeded')
  return { id, shareToken, uploadToken, expiresAt: now + UPLOAD_TTL }
}

export function receipt(
  origin: string,
  id: string,
  shareToken: string,
  size: number,
  expiresAt: number,
  uploadToken?: string
) {
  return {
    id,
    download_url: `${origin}/d/${shareToken}`,
    size_bytes: size,
    expires_at: new Date(expiresAt).toISOString(),
    ...(uploadToken && { upload_token: uploadToken }),
  }
}

export async function publish(
  env: Env,
  id: string,
  hours: number,
  etag: string,
  lease: number | null = null
) {
  const expiresAt = Date.now() + hours * HOUR
  const updated = await env.DB.prepare(`
    UPDATE transfers SET state = 'ready', expires_at = ?, etag = ?, completion_lease = NULL
    WHERE id = ? AND state = ? AND completion_lease IS ?
  `)
    .bind(expiresAt, etag, id, lease === null ? 'writing' : 'completing', lease)
    .run()
  if (!updated.meta.changes) return fail(409, 'upload_closed')
  return expiresAt
}

export async function uploadSmall(request: Request, env: Env, url: URL) {
  await limit(request, env, 'transfer')
  const admin = await allowCreate(request, env)
  const name = fileName(url.searchParams.get('file_name'))
  const hours = retentionHours(url.searchParams.get('retention_hours'), admin)
  const size = contentLength(request)
  if (size > SINGLE_UPLOAD_BYTES) return fail(413, 'use_multipart')
  if (size > 0 && !request.body) return fail(400, 'invalid_request')

  const { id, shareToken, uploadToken } = await reserve(env, admin, name, size, hours)
  try {
    const object = await env.FILES.put(objectKey(id), request.body ?? new Uint8Array())
    if (!object || object.size !== size) return fail(400, 'invalid_size')
    const expiresAt = await publish(env, id, hours, object.httpEtag)
    return json(receipt(url.origin, id, shareToken, size, expiresAt, uploadToken), 201)
  } catch (error) {
    // 先撤销记录的可见性，定时任务负责回收未成功清掉的对象。
    await env.DB.prepare(
      "UPDATE transfers SET state = 'deleting', expires_at = ? WHERE id = ? AND state = 'writing'"
    )
      .bind(Date.now(), id)
      .run()
    throw error
  }
}

export async function findTransfer(env: Env, id: string) {
  const row = await env.DB.prepare('SELECT * FROM transfers WHERE id = ?')
    .bind(id)
    .first<Transfer>()
  if (!row) return fail(404, 'not_found')
  return row
}

export function disposition(fileName: string) {
  const ascii = fileName.replace(/[^\x20-\x7e]|["\\]/g, '_')
  const encoded = encodeURIComponent(fileName).replace(
    /['()*]/g,
    char => '%' + char.charCodeAt(0).toString(16).toUpperCase()
  )
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`
}

export function parseRange(value: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value)
  if (!match || !size || (!match[1] && !match[2])) return null
  const start = match[1] ? Number(match[1]) : Math.max(size - Number(match[2]), 0)
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
  return start <= end ? { offset: start, length: end - start + 1 } : null
}

type ListedTransfer = Transfer & {
  /** 已确认分片数量，单文件上传为 0。 */
  uploaded_parts: number
}

type StorageUsage = {
  /** 当前所有未清理传输占用的总字节数。 */
  used_bytes: number
  /** 当前表内传输总条数。 */
  total_count: number
}

type DailyUsage = {
  /** 今日匿名上传已占用的字节数。 */
  public_bytes: number
  /** 今日匿名上传已创建的次数。 */
  public_count: number
}

export async function listTransfers(request: Request, env: Env, url: URL) {
  await limit(request, env, 'transfer')
  await requireAdmin(request, env)
  const now = Date.now()
  const day = today()
  const [rows, storage, daily] = await env.DB.batch([
    env.DB.prepare(`
      SELECT t.*,
             (SELECT count(*) FROM parts p WHERE p.transfer_id = t.id AND p.etag IS NOT NULL) AS uploaded_parts
      FROM transfers t
      WHERE t.state IN ('ready', 'uploading', 'completing') AND t.expires_at > ?
      ORDER BY t.created_at DESC
      LIMIT 200
    `).bind(now),
    env.DB.prepare(
      'SELECT coalesce(sum(size_bytes), 0) AS used_bytes, count(*) AS total_count FROM transfers'
    ),
    env.DB.prepare(
      'SELECT coalesce(sum(size_bytes), 0) AS public_bytes, count(*) AS public_count FROM public_admissions WHERE day = ?'
    ).bind(day),
  ])

  const items = (rows.results as ListedTransfer[]).map(row => ({
    id: row.id,
    file_name: row.file_name,
    size_bytes: row.size_bytes,
    state: row.state,
    retention_hours: row.retention_hours,
    created_at: new Date(row.created_at).toISOString(),
    expires_at: new Date(row.expires_at).toISOString(),
    ...(row.state === 'ready' && { download_url: `${url.origin}/d/${row.share_token}` }),
    ...(row.state !== 'ready' &&
      row.multipart_id && {
        part_bytes: PART_BYTES,
        uploaded_parts: Number(row.uploaded_parts),
        total_parts: Math.max(1, Math.ceil(row.size_bytes / PART_BYTES)),
      }),
  }))

  const storageRow = (storage.results[0] as StorageUsage | undefined) ?? {
    used_bytes: 0,
    total_count: 0,
  }
  const dailyRow = (daily.results[0] as DailyUsage | undefined) ?? {
    public_bytes: 0,
    public_count: 0,
  }

  return json({
    transfers: items,
    quota: {
      used_bytes: Number(storageRow.used_bytes),
      storage_bytes: STORAGE_BYTES,
      active_count: Number(storageRow.total_count),
      max_transfers: MAX_TRANSFERS,
      public_daily_used_bytes: Number(dailyRow.public_bytes),
      public_daily_bytes: PUBLIC_DAILY_BYTES,
      public_daily_used_transfers: Number(dailyRow.public_count),
      public_daily_transfers: PUBLIC_DAILY_TRANSFERS,
    },
  })
}

function notFoundDownload(request: Request) {
  if (request.method === 'GET' && acceptsHtml(request)) {
    return expiredDownloadResponse(request)
  }
  return fail(404, 'not_found')
}

export async function download(request: Request, env: Env, shareToken: string) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return fail(405, 'method_not_allowed')
  if (!/^[\w-]{43}$/.test(shareToken)) return notFoundDownload(request)
  await limit(request, env, 'download')
  const row = await env.DB.prepare(
    "SELECT * FROM transfers WHERE share_token = ? AND state = 'ready' AND expires_at > ?"
  )
    .bind(shareToken, Date.now())
    .first<Transfer>()
  if (!row || !row.etag) return notFoundDownload(request)
  const headers = new Headers({
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-store',
    'Content-Disposition': disposition(row.file_name),
    'Content-Length': String(row.size_bytes),
    'Content-Type': 'application/octet-stream',
    ETag: row.etag,
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  })
  if (request.method === 'HEAD') return new Response(null, { headers })

  const ifRange = request.headers.get('If-Range')
  const rangeHeader = !ifRange || ifRange === row.etag ? request.headers.get('Range') : null
  const range = rangeHeader ? parseRange(rangeHeader, row.size_bytes) : null
  if (rangeHeader && !range) {
    headers.set('Content-Range', `bytes */${row.size_bytes}`)
    headers.set('Content-Length', '0')
    return new Response(null, { status: 416, headers })
  }
  const object = await env.FILES.get(objectKey(row.id), range ? { range } : undefined)
  if (!object) return notFoundDownload(request)
  if (range) {
    headers.set('Content-Length', String(range.length))
    headers.set(
      'Content-Range',
      `bytes ${range.offset}-${range.offset + range.length - 1}/${row.size_bytes}`
    )
  }
  return new Response(object.body, { status: range ? 206 : 200, headers })
}

export async function erase(env: Env, row: Transfer) {
  if (row.multipart_id && !row.etag) {
    try {
      await env.FILES.resumeMultipartUpload(objectKey(row.id), row.multipart_id).abort()
    } catch (error) {
      // 已完成或已中止的 R2 会话可以直接继续收尾。
      if (!(error instanceof Error) || !error.message.endsWith('(10024)')) throw error
    }
  }
  await env.FILES.delete(objectKey(row.id))
  await env.DB.batch([
    env.DB.prepare('DELETE FROM parts WHERE transfer_id = ?').bind(row.id),
    env.DB.prepare("DELETE FROM transfers WHERE id = ? AND state = 'deleting'").bind(row.id),
  ])
}

export async function revoke(request: Request, env: Env, id: string) {
  await limit(request, env, 'transfer')
  const row = await findTransfer(env, id)
  await allowManage(request, env, row.upload_digest)
  if (row.state === 'writing') return fail(409, 'upload_busy')
  await env.DB.prepare("UPDATE transfers SET state = 'deleting', expires_at = ? WHERE id = ?")
    .bind(Date.now(), id)
    .run()
  await erase(env, row)
  return new Response(null, { status: 204 })
}

export async function sweep(env: Env) {
  const { results } = await env.DB.prepare(`
    UPDATE transfers SET state = 'deleting'
    WHERE id IN (SELECT id FROM transfers WHERE expires_at <= ? ORDER BY expires_at LIMIT 12)
    RETURNING *
  `)
    .bind(Date.now())
    .all<Transfer>()
  for (const row of results) {
    try {
      await erase(env, row)
    } catch {
      console.error(JSON.stringify({ event: 'cleanup_failed', transfer_id: row.id }))
      await env.DB.prepare(
        "UPDATE transfers SET expires_at = ? WHERE id = ? AND state = 'deleting'"
      )
        .bind(Date.now() + 5 * 60 * 1000, row.id)
        .run()
    }
  }
  await env.DB.prepare('DELETE FROM public_admissions WHERE day < ?').bind(today()).run()
}
