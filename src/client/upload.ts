import { SINGLE_UPLOAD_BYTES } from '../shared/limits'
import { api, bytes, credential, receipt, session, status } from './api'
import type { UploadSession } from './api'
import { z } from 'zod'

export async function sendFile(
  file: File,
  retention: number,
  existing: UploadSession | null,
  signal: AbortSignal,
  progress: (sent: number) => void,
  remember: (session: UploadSession) => void
) {
  if (file.size <= SINGLE_UPLOAD_BYTES) {
    const query = new URLSearchParams({ file_name: file.name, retention_hours: String(retention) })
    return bytes(`/transfers?${query}`, 'POST', file, receipt, signal, progress)
  }

  const upload =
    existing ??
    (await api('/uploads', session, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        file_name: file.name,
        size_bytes: file.size,
        retention_hours: retention,
      }),
    }))
  remember(upload)
  const root = `/uploads/${upload.id}`
  const headers = credential(upload.upload_token)
  const state = await api(root, status, { headers, signal })
  if (state.state === 'ready') return state

  const uploaded = new Set(state.uploaded_parts)
  let sent = [...uploaded].reduce(
    (total, part) =>
      total + Math.min(upload.part_bytes, file.size - (part - 1) * upload.part_bytes),
    0
  )
  progress(sent)

  for (let offset = 0, part = 1; offset < file.size; offset += upload.part_bytes, part++) {
    if (uploaded.has(part)) continue
    const blob = file.slice(offset, offset + upload.part_bytes)
    await bytes(
      `${root}/parts/${part}`,
      'PUT',
      blob,
      z.object({ part_number: z.number() }),
      signal,
      loaded => progress(sent + loaded),
      upload.upload_token
    )
    sent += blob.size
    progress(sent)
  }
  return api(`${root}/complete`, receipt, { method: 'POST', headers, signal })
}
