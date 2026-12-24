import { z } from 'zod'
import { SINGLE_UPLOAD_BYTES } from '../shared/limits'
import { api, bytes, credential, receipt, session, status } from './api'
import type { UploadSession } from './api'

const PART_CONCURRENCY = 3

export interface UploadProgress {
  /** 已上传到服务端的总字节数。 */
  loadedBytes: number
  /** 文件总字节数。 */
  totalBytes: number
  /** 已确认完成的分片数量，单文件上传为 0 或 1。 */
  completedParts: number
  /** 总分片数量，单文件上传为 1。 */
  totalParts: number
  /** 当前上传阶段。 */
  phase: 'uploading' | 'completing'
  /** 平滑后的传输速率，单位字节每秒。 */
  bytesPerSecond: number
  /** 预计剩余时间，单位毫秒；未知时为空。 */
  etaMs: number | null
}

function createMeter(totalBytes: number, totalParts: number, emit: (p: UploadProgress) => void) {
  let baselineBytes = 0
  let lastBytes = 0
  let lastTime = performance.now()
  let smoothedRate = 0

  return {
    resetBaseline(initialBytes: number) {
      baselineBytes = initialBytes
      lastBytes = initialBytes
      lastTime = performance.now()
      smoothedRate = 0
    },
    update(loadedBytes: number, completedParts: number, phase: 'uploading' | 'completing') {
      const clamped = Math.min(totalBytes, Math.max(baselineBytes, loadedBytes))
      const now = performance.now()
      const elapsed = (now - lastTime) / 1000
      if (elapsed >= 0.25 && clamped > lastBytes) {
        const instant = (clamped - lastBytes) / elapsed
        smoothedRate = smoothedRate > 0 ? smoothedRate * 0.65 + instant * 0.35 : instant
        lastBytes = clamped
        lastTime = now
      }
      const remaining = Math.max(0, totalBytes - clamped)
      const etaMs =
        phase === 'uploading' && smoothedRate > 0 && remaining > 0
          ? (remaining / smoothedRate) * 1000
          : null
      emit({
        loadedBytes: clamped,
        totalBytes,
        completedParts,
        totalParts,
        phase,
        bytesPerSecond: phase === 'uploading' ? smoothedRate : 0,
        etaMs,
      })
    },
  }
}

export async function sendFile(
  file: File,
  retention: number,
  existing: UploadSession | null,
  signal: AbortSignal,
  onProgress: (progress: UploadProgress) => void,
  remember: (session: UploadSession) => void
) {
  if (!existing && file.size <= SINGLE_UPLOAD_BYTES) {
    const meter = createMeter(file.size, 1, onProgress)
    meter.update(0, 0, 'uploading')
    const query = new URLSearchParams({
      file_name: file.name,
      retention_hours: String(retention),
    })
    const result = await bytes(`/transfers?${query}`, 'POST', file, receipt, signal, loaded =>
      meter.update(loaded, 0, 'uploading')
    )
    meter.update(file.size, 1, 'uploading')
    return result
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
      signal,
    }))
  remember(upload)

  const root = `/uploads/${upload.id}`
  const headers = credential(upload.upload_token)
  const state = await api(root, status, { headers, signal })
  if (state.state === 'ready') return state

  const totalParts = Math.max(1, Math.ceil(file.size / upload.part_bytes))
  const uploaded = new Set(state.uploaded_parts)
  const partSize = (part: number) =>
    Math.min(upload.part_bytes, file.size - (part - 1) * upload.part_bytes)

  let confirmedBytes = [...uploaded].reduce((total, part) => total + partSize(part), 0)
  let completedParts = uploaded.size
  const inFlight = new Map<number, number>()
  const meter = createMeter(file.size, totalParts, onProgress)
  meter.resetBaseline(confirmedBytes)

  const report = (phase: 'uploading' | 'completing' = 'uploading') => {
    let activeBytes = 0
    for (const loaded of inFlight.values()) activeBytes += loaded
    meter.update(confirmedBytes + activeBytes, completedParts, phase)
  }
  report('uploading')

  const pendingParts: number[] = []
  for (let part = 1; part <= totalParts; part++) {
    if (!uploaded.has(part)) pendingParts.push(part)
  }

  // 仅在用户主动暂停或取消时中断全部在途分片；单片出错时让其余健康分片完成提交。
  let cursor = 0
  let firstError: unknown = null

  async function worker() {
    while (!signal.aborted && firstError === null) {
      const index = cursor++
      if (index >= pendingParts.length) return
      const part = pendingParts[index]
      const offset = (part - 1) * upload.part_bytes
      const blob = file.slice(offset, offset + upload.part_bytes)
      inFlight.set(part, 0)
      try {
        await bytes(
          `${root}/parts/${part}`,
          'PUT',
          blob,
          z.object({ part_number: z.number() }),
          signal,
          loaded => {
            inFlight.set(part, Math.min(blob.size, loaded))
            report('uploading')
          },
          upload.upload_token
        )
        inFlight.delete(part)
        confirmedBytes += blob.size
        completedParts += 1
        report('uploading')
      } catch (error) {
        inFlight.delete(part)
        if (!signal.aborted && firstError === null) firstError = error
        return
      }
    }
  }

  const workers = Math.min(PART_CONCURRENCY, pendingParts.length)
  await Promise.all(Array.from({ length: workers }, () => worker()))
  if (signal.aborted) throw new DOMException('Upload paused', 'AbortError')
  if (firstError !== null) throw firstError

  report('completing')
  return api(`${root}/complete`, receipt, { method: 'POST', headers, signal })
}
