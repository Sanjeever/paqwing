import { timingSafeEqual } from 'node:crypto'
import { HOUR } from '../shared/limits'
import type { Env } from './env'
import { checkOrigin, fail, json, readJson } from './http'

const cookieName = 'paqwing_session'
const encoder = new TextEncoder()

function base64(value: Uint8Array) {
  return btoa(String.fromCharCode(...value))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}

export function token() {
  return base64(crypto.getRandomValues(new Uint8Array(32)))
}

export async function digest(value: string) {
  return base64(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))))
}

function equal(left: string, right: string) {
  const a = encoder.encode(left)
  const b = encoder.encode(right)
  return a.length === b.length && timingSafeEqual(a, b)
}

async function sessionSignature(key: string, value: string) {
  const signer = await crypto.subtle.importKey(
    'raw',
    encoder.encode(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  return base64(
    new Uint8Array(
      await crypto.subtle.sign('HMAC', signer, encoder.encode('paqwing/session/v1:' + value))
    )
  )
}

export function authMode(env: Env) {
  if (env.PAQWING_AUTH_MODE === 'public') return 'public'
  if (!env.PAQWING_AUTH_MODE || env.PAQWING_AUTH_MODE === 'key') return 'key'
  return fail(503, 'invalid_configuration')
}

function principalKey(env: Env) {
  const key = env.PAQWING_API_KEY
  return key && /^[\w-]{32,256}$/.test(key) ? key : undefined
}

function bearer(request: Request) {
  return /^Bearer ([\w-]{1,256})$/i.exec(request.headers.get('Authorization') ?? '')?.[1]
}

export async function isAdmin(request: Request, env: Env) {
  const key = principalKey(env)
  if (!key) return false
  const supplied = bearer(request)
  if (supplied) return equal(supplied, key)

  const cookie = request.headers
    .get('Cookie')
    ?.split(';')
    .map(part => part.trim())
    .find(part => part.startsWith(cookieName + '='))
    ?.slice(cookieName.length + 1)
  const match = /^(\d{13}\.[\w-]{43})\.([\w-]{43})$/.exec(cookie ?? '')
  if (!match || Number(match[1].split('.')[0]) <= Date.now()) return false
  if (!equal(match[2], await sessionSignature(key, match[1]))) return false
  if (!['GET', 'HEAD'].includes(request.method)) checkOrigin(request, true)
  return true
}

export async function limit(request: Request, env: Env, area: string) {
  const address = request.headers.get('CF-Connecting-IP') ?? 'local'
  const { success } = await env.REQUEST_LIMIT.limit({ key: `${area}:${address}` })
  if (!success) fail(429, 'rate_limited')
}

export async function allowCreate(request: Request, env: Env) {
  if (authMode(env) === 'key' && !principalKey(env)) fail(503, 'key_required')
  if (await isAdmin(request, env)) return true
  if (request.headers.has('Authorization') || authMode(env) === 'key') {
    fail(401, 'unauthorized')
  }
  return false
}

export async function requireAdmin(request: Request, env: Env) {
  if (authMode(env) === 'key' && !principalKey(env)) fail(503, 'key_required')
  if (!(await isAdmin(request, env))) fail(401, 'unauthorized')
}

export async function allowManage(request: Request, env: Env, uploadDigest: string | null) {
  if (await isAdmin(request, env)) return
  const supplied = bearer(request)
  if (
    authMode(env) === 'public' &&
    uploadDigest &&
    supplied &&
    equal(await digest(supplied), uploadDigest)
  )
    return
  fail(401, 'unauthorized')
}

function sessionCookie(request: Request, value: string, age: number) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  return `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure}`
}

export async function auth(request: Request, env: Env) {
  if (request.method === 'GET') {
    return json({
      auth_mode: authMode(env),
      signed_in: await isAdmin(request, env),
      needs_key: authMode(env) === 'key' && !principalKey(env),
    })
  }
  checkOrigin(request, true)
  if (request.method === 'DELETE') {
    return new Response(null, {
      status: 204,
      headers: { 'Set-Cookie': sessionCookie(request, '', 0) },
    })
  }
  if (request.method !== 'POST') return fail(405, 'method_not_allowed')
  await limit(request, env, 'login')
  const key = principalKey(env)
  if (!key) return fail(503, 'key_required')
  const body = await readJson(request)
  if (
    !body ||
    typeof body !== 'object' ||
    !('api_key' in body) ||
    typeof body.api_key !== 'string' ||
    !equal(key, body.api_key)
  ) {
    return fail(401, 'unauthorized')
  }
  const value = `${Date.now() + 12 * HOUR}.${token()}`
  const signature = await sessionSignature(key, value)
  return json({ signed_in: true }, 200, {
    'Set-Cookie': sessionCookie(request, `${value}.${signature}`, 12 * 3600),
  })
}
