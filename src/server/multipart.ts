import { MAX_FILE_BYTES, PART_BYTES, PUBLIC_FILE_BYTES } from '../shared/limits'
import { allowCreate, allowManage, limit } from './auth'
import type { Env } from './env'
import { byteCount, contentLength, fail, json, readJson } from './http'
import type { Part, Transfer } from './schema'
import {
  fileName,
  findTransfer,
  objectKey,
  publish,
  receipt,
  reserve,
  retentionHours,
} from './transfers'

const PART_LEASE_MS = 15 * 60 * 1000
const COMPLETION_LEASE_MS = 60 * 1000
const partCount = (size: number) => Math.ceil(size / PART_BYTES)

export async function createMultipart(request: Request, env: Env) {
  await limit(request, env, 'transfer')
  const admin = await allowCreate(request, env)
  const body = await readJson(request)
  if (
    !body ||
    typeof body !== 'object' ||
    !('file_name' in body) ||
    !('size_bytes' in body) ||
    typeof body.size_bytes !== 'number'
  ) {
    return fail(400, 'invalid_request')
  }
  const size = byteCount(body.size_bytes)
  if (!size) return fail(400, 'invalid_size')
  if (size > (admin ? MAX_FILE_BYTES : PUBLIC_FILE_BYTES)) return fail(413, 'file_too_large')
  const hours = retentionHours('retention_hours' in body ? body.retention_hours : null, admin)
  const transfer = await reserve(env, admin, fileName(body.file_name), size, hours)

  try {
    const upload = await env.FILES.createMultipartUpload(objectKey(transfer.id))
    const saved = await env.DB.prepare(
      "UPDATE transfers SET state = 'uploading', multipart_id = ? WHERE id = ? AND state = 'writing'"
    )
      .bind(upload.uploadId, transfer.id)
      .run()
    if (!saved.meta.changes) {
      await upload.abort()
      return fail(409, 'upload_closed')
    }
  } catch (error) {
    await env.DB.prepare(
      "UPDATE transfers SET state = 'deleting', expires_at = ? WHERE id = ? AND state = 'writing'"
    )
      .bind(Date.now(), transfer.id)
      .run()
    throw error
  }

  return json(
    {
      id: transfer.id,
      part_bytes: PART_BYTES,
      upload_expires_at: new Date(transfer.expiresAt).toISOString(),
      ...(transfer.uploadToken && { upload_token: transfer.uploadToken }),
    },
    201
  )
}

async function managedUpload(request: Request, env: Env, id: string) {
  await limit(request, env, 'transfer')
  const row = await findTransfer(env, id)
  await allowManage(request, env, row.upload_digest)
  if (!row.multipart_id || row.state === 'deleting' || row.expires_at <= Date.now())
    return fail(404, 'not_found')
  return { row, upload: env.FILES.resumeMultipartUpload(objectKey(id), row.multipart_id) }
}

function recordedParts(env: Env, id: string) {
  return env.DB.prepare(
    'SELECT * FROM parts WHERE transfer_id = ? AND etag IS NOT NULL ORDER BY part_number'
  )
    .bind(id)
    .all<Part>()
}

function completed(row: Transfer, request: Request) {
  return receipt(
    new URL(request.url).origin,
    row.id,
    row.share_token,
    row.size_bytes,
    row.expires_at
  )
}

export async function uploadStatus(request: Request, env: Env, id: string) {
  const { row } = await managedUpload(request, env, id)
  if (row.state === 'ready') return json({ state: row.state, ...completed(row, request) })
  const { results } = await recordedParts(env, id)
  return json({
    id,
    state: row.state,
    size_bytes: row.size_bytes,
    part_bytes: PART_BYTES,
    upload_expires_at: new Date(row.expires_at).toISOString(),
    uploaded_parts: results.map(part => part.part_number),
  })
}

export async function writePart(request: Request, env: Env, id: string, partNumber: number) {
  const { row, upload } = await managedUpload(request, env, id)
  if (row.state !== 'uploading') return fail(409, 'upload_closed')
  if (partNumber < 1 || partNumber > partCount(row.size_bytes)) return fail(400, 'invalid_part')
  const expected = Math.min(PART_BYTES, row.size_bytes - (partNumber - 1) * PART_BYTES)
  if (contentLength(request) !== expected || !request.body) return fail(400, 'invalid_part_size')
  const now = Date.now()
  const lease = now + PART_LEASE_MS
  const claim = await env.DB.prepare(`
    INSERT INTO parts (transfer_id, part_number, lease_until)
    SELECT id, ?, ? FROM transfers WHERE id = ? AND state = 'uploading' AND expires_at > ?
    ON CONFLICT (transfer_id, part_number) DO UPDATE SET lease_until = excluded.lease_until
    WHERE parts.etag IS NULL AND parts.lease_until <= ?
  `)
    .bind(partNumber, lease, id, now, now)
    .run()
  if (!claim.meta.changes) {
    const prior = await env.DB.prepare(
      'SELECT etag FROM parts WHERE transfer_id = ? AND part_number = ?'
    )
      .bind(id, partNumber)
      .first<Pick<Part, 'etag'>>()
    if (prior?.etag) return json({ part_number: partNumber })
    return fail(409, 'upload_busy')
  }

  try {
    // 等文件流和 R2 都结束后释放分片租约，避免并发重试覆盖已确认分片。
    const { readable, writable } = new FixedLengthStream(expected)
    const timeout = AbortSignal.timeout(PART_LEASE_MS - 5000)
    const pipe = request.body.pipeTo(writable, { signal: timeout })
    const [stored, written] = await Promise.allSettled([
      upload.uploadPart(partNumber, readable),
      pipe,
    ])
    if (stored.status === 'rejected') throw stored.reason
    if (written.status === 'rejected') throw written.reason
    const saved = await env.DB.prepare(`
      UPDATE parts SET etag = ? WHERE transfer_id = ? AND part_number = ? AND lease_until = ? AND etag IS NULL
    `)
      .bind(stored.value.etag, id, partNumber, lease)
      .run()
    if (!saved.meta.changes) return fail(409, 'upload_closed')
    return json({ part_number: partNumber })
  } catch (error) {
    await env.DB.prepare(
      'UPDATE parts SET lease_until = 0 WHERE transfer_id = ? AND part_number = ? AND lease_until = ? AND etag IS NULL'
    )
      .bind(id, partNumber, lease)
      .run()
    throw error
  }
}

export async function completeMultipart(request: Request, env: Env, id: string) {
  const { row, upload } = await managedUpload(request, env, id)
  if (row.state === 'ready') return json(completed(row, request))
  const { results } = await recordedParts(env, id)
  if (results.length !== partCount(row.size_bytes)) return fail(409, 'parts_missing')
  const now = Date.now()
  const lease = now + COMPLETION_LEASE_MS
  const claimed = await env.DB.prepare(`
    UPDATE transfers SET state = 'completing', completion_lease = ? WHERE id = ? AND expires_at > ?
    AND (state = 'uploading' OR (state = 'completing' AND coalesce(completion_lease, 0) <= ?))
  `)
    .bind(lease, id, now, now)
    .run()
  if (!claimed.meta.changes) return fail(409, 'upload_busy')

  try {
    // R2 已经提交、D1 尚未发布的传输可从完成请求恢复。
    const existing = row.state === 'completing' ? await env.FILES.head(objectKey(id)) : null
    const parts = results.flatMap(part =>
      part.etag ? [{ partNumber: part.part_number, etag: part.etag }] : []
    )
    const object = existing ?? (await upload.complete(parts))
    if (object.size !== row.size_bytes) return fail(409, 'invalid_size')
    const expiresAt = await publish(env, id, row.retention_hours, object.httpEtag, lease)
    return json(
      receipt(new URL(request.url).origin, id, row.share_token, row.size_bytes, expiresAt)
    )
  } catch (error) {
    await env.DB.prepare(
      "UPDATE transfers SET completion_lease = NULL WHERE id = ? AND state = 'completing' AND completion_lease = ?"
    )
      .bind(id, lease)
      .run()
    throw error
  }
}
