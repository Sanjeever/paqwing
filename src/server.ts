import {
  createServerEntry,
  createStartHandler,
  defaultRenderHandler,
} from '@tanstack/react-start/server'
import { auth } from './server/auth'
import { agentGuide, openapi } from './server/discovery'
import type { Env } from './server/env'
import { checkOrigin, fail, HttpError, json } from './server/http'
import { completeMultipart, createMultipart, uploadStatus, writePart } from './server/multipart'
import { download, listTransfers, revoke, sweep, uploadSmall } from './server/transfers'

const app = createServerEntry({
  fetch: createStartHandler(defaultRenderHandler),
})

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url)
    const path = url.pathname
    try {
      if (request.method === 'GET' && path === '/openapi.json') return openapi(url, env)
      if (request.method === 'GET' && path === '/llms.txt') return agentGuide(url, env)
      if (path.startsWith('/api/v1/')) {
        checkOrigin(request)
        if (path === '/api/v1/auth') return await auth(request, env)
        if (path === '/api/v1/transfers') {
          if (request.method === 'GET') return await listTransfers(request, env, url)
          if (request.method === 'POST') return await uploadSmall(request, env, url)
          return fail(405, 'method_not_allowed')
        }
        if (path === '/api/v1/uploads' && request.method === 'POST')
          return await createMultipart(request, env)
        const upload = /^\/api\/v1\/uploads\/([a-f0-9-]{36})(?:\/(complete|parts\/(\d+)))?$/.exec(
          path
        )
        if (upload) {
          const [, id, action, part] = upload
          if (!action && request.method === 'GET') return await uploadStatus(request, env, id)
          if (action === 'complete' && request.method === 'POST')
            return await completeMultipart(request, env, id)
          if (part && request.method === 'PUT')
            return await writePart(request, env, id, Number(part))
          return fail(405, 'method_not_allowed')
        }
        const target = /^\/api\/v1\/transfers\/([a-f0-9-]{36})$/.exec(path)
        if (target && request.method === 'DELETE') return await revoke(request, env, target[1])
        return fail(404, 'not_found')
      }
      if (path.startsWith('/d/')) return await download(request, env, path.slice(3))
      const response = await app.fetch(request)
      response.headers.set('Cache-Control', 'private, no-store')
      response.headers.set('Referrer-Policy', 'no-referrer')
      response.headers.set('X-Content-Type-Options', 'nosniff')
      response.headers.set('X-Frame-Options', 'DENY')
      return response
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.code }, error.status)
      console.error(
        JSON.stringify({
          event: 'request_failed',
          error: error instanceof Error ? error.name : 'unknown',
        })
      )
      return json({ error: 'server_error' }, 500)
    }
  },
  scheduled(_event: ScheduledController, env: Env, context: ExecutionContext) {
    context.waitUntil(sweep(env))
  },
} satisfies ExportedHandler<Env>
