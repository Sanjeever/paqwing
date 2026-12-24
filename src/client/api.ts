import { z } from 'zod'

const error = z.object({ error: z.string() })
export const access = z.object({
  auth_mode: z.enum(['key', 'public']),
  signed_in: z.boolean(),
  needs_key: z.boolean(),
})
export const receipt = z.object({
  id: z.string(),
  download_url: z.url(),
  size_bytes: z.number(),
  expires_at: z.iso.datetime(),
  upload_token: z.string().optional(),
})
export const session = z.object({
  id: z.string(),
  part_bytes: z.number().int().positive(),
  upload_expires_at: z.iso.datetime(),
  upload_token: z.string().optional(),
})
export const status = z.discriminatedUnion('state', [
  receipt.extend({ state: z.literal('ready') }),
  z.object({
    state: z.enum(['uploading', 'completing']),
    uploaded_parts: z.array(z.number().int()),
  }),
])

export type Access = z.infer<typeof access>
export type Receipt = z.infer<typeof receipt>
export type UploadSession = z.infer<typeof session>

export class ApiError extends Error {
  constructor(public code: string) {
    super(code)
  }
}

function validate<T>(code: number, value: unknown, schema: z.ZodType<T>) {
  if (code >= 200 && code < 300) {
    const parsed = schema.safeParse(value)
    if (parsed.success) return parsed.data
    throw new ApiError('invalid_response')
  }
  const parsed = error.safeParse(value)
  throw new ApiError(
    parsed.success ? parsed.data.error : code === 413 ? 'file_too_large' : 'server_error'
  )
}

export function credential(uploadToken?: string) {
  return uploadToken ? { Authorization: `Bearer ${uploadToken}` } : undefined
}

export async function api<T>(path: string, schema: z.ZodType<T>, options?: RequestInit) {
  const response = await fetch('/api/v1' + path, options)
  const value: unknown = response.status === 204 ? null : await response.json().catch(() => null)
  return validate(response.status, value, schema)
}

export function bytes<T>(
  path: string,
  method: 'POST' | 'PUT',
  blob: Blob,
  schema: z.ZodType<T>,
  signal: AbortSignal,
  progress: (sent: number) => void,
  uploadToken?: string
) {
  return new Promise<T>((resolve, reject) => {
    signal.throwIfAborted()
    const request = new XMLHttpRequest()
    const abort = () => request.abort()
    request.open(method, '/api/v1' + path)
    request.responseType = 'json'
    request.setRequestHeader('Content-Type', 'application/octet-stream')
    if (uploadToken) request.setRequestHeader('Authorization', `Bearer ${uploadToken}`)
    request.upload.onprogress = event => progress(event.loaded)
    request.onload = () => {
      try {
        resolve(validate(request.status, request.response, schema))
      } catch (error) {
        reject(error)
      }
    }
    request.onerror = () => reject(new ApiError('network_error'))
    request.onabort = () => reject(new DOMException('Upload paused', 'AbortError'))
    request.onloadend = () => signal.removeEventListener('abort', abort)
    signal.addEventListener('abort', abort, { once: true })
    request.send(blob)
  })
}
