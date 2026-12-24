export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string
  ) {
    super(code)
  }
}

export function json(value: unknown, status = 200, headers?: HeadersInit) {
  const response = Response.json(value, { status, headers })
  response.headers.set('Cache-Control', 'no-store')
  return response
}

export function fail(status: number, code: string): never {
  throw new HttpError(status, code)
}

export function checkOrigin(request: Request, required = false) {
  const origin = request.headers.get('Origin')
  if ((required || origin !== null) && origin !== new URL(request.url).origin) {
    fail(403, 'invalid_origin')
  }
}

export async function readJson(request: Request): Promise<unknown> {
  const reader = request.body?.getReader()
  if (!reader) return fail(400, 'invalid_request')
  const decoder = new TextDecoder()
  let value = ''
  let length = 0
  try {
    for (;;) {
      const { done, value: chunk } = await reader.read()
      if (done) break
      length += chunk.byteLength
      if (length > 8192) {
        await reader.cancel()
        fail(413, 'request_too_large')
      }
      value += decoder.decode(chunk, { stream: true })
    }
    return JSON.parse(value + decoder.decode()) as unknown
  } catch (error) {
    if (error instanceof SyntaxError) fail(400, 'invalid_request')
    throw error
  } finally {
    reader.releaseLock()
  }
}

export function contentLength(request: Request) {
  const header = request.headers.get('Content-Length')
  if (header === null) return fail(411, 'length_required')
  return byteCount(header)
}

export function byteCount(value: string | number | null) {
  const count = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  if (typeof count !== 'number' || count < 0 || !Number.isSafeInteger(count)) {
    return fail(400, 'invalid_size')
  }
  return count
}
