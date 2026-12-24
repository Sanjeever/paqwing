import { expect, test } from '@playwright/test'
import type { APIRequestContext } from '@playwright/test'
import { mkdir, open } from 'node:fs/promises'
import { dirname } from 'node:path'

const apiKey = process.env.PAQWING_TEST_KEY
if (!apiKey) throw new Error('The test runner must provide a fixture key.')
const auth = (token: string) => ({ Authorization: `Bearer ${token}` })
const binary = { 'Content-Type': 'application/octet-stream' }
const uploads = '/api/v1/uploads'
const transfers = '/api/v1/transfers'
const explorer = '/cdn-cgi/local/explorer/api'

async function query(request: APIRequestContext, sql: string, params: string[]) {
  const response = await request.post(`${explorer}/d1/database/DB/raw`, { data: { sql, params } })
  await expect(response).toBeOK()
  const body = await response.json()
  expect(body.success).toBe(true)
  return body.result[0].results.rows
}

test('Agent discovers the Bearer key, lists active transfers, and resumes multipart uploads', async ({
  request,
}) => {
  const spec = await (await request.get('/openapi.json')).json()
  expect(spec.components.securitySchemes.api_key['x-env-var']).toBe('PAQWING_API_KEY')
  expect(spec.paths[uploads].post.security).toEqual([{ api_key: [] }])
  expect(spec.paths[transfers].get.operationId).toBe('list_transfers')
  const guide = await (await request.get('/llms.txt')).text()
  expect(guide).toContain('${PAQWING_API_KEY}')
  expect(guide).toContain('GET /api/v1/transfers')
  expect(guide).not.toContain(apiKey)

  expect((await request.get(transfers)).status()).toBe(401)

  const size = 32 * 1024 * 1024
  const metadata = { file_name: 'parts.bin', size_bytes: size + 3, retention_hours: 1 }
  expect((await request.post(uploads, { data: metadata })).status()).toBe(401)
  const headers = auth(apiKey)
  const created = await request.post(uploads, { data: metadata, headers })
  expect(created.status()).toBe(201)
  const session = await created.json()
  expect(session.part_bytes).toBe(size)
  const path = `${uploads}/${session.id}`
  const part = Buffer.alloc(size)
  part[size - 1] = 65
  await expect(
    await request.put(`${path}/parts/1`, { data: part, headers: { ...headers, ...binary } })
  ).toBeOK()

  const activeDuring = await (await request.get(transfers, { headers })).json()
  const inProgress = activeDuring.transfers.find((item: { id: string }) => item.id === session.id)
  expect(inProgress).toMatchObject({
    file_name: 'parts.bin',
    state: 'uploading',
    uploaded_parts: 1,
    total_parts: 2,
  })
  expect(activeDuring.quota.used_bytes).toBeGreaterThanOrEqual(size + 3)

  const state = await (await request.get(path, { headers })).json()
  expect(state.uploaded_parts).toEqual([1])
  expect((await request.post(`${path}/complete`, { headers })).status()).toBe(409)
  await expect(
    await request.put(`${path}/parts/2`, {
      data: Buffer.from('BCD'),
      headers: { ...headers, ...binary },
    })
  ).toBeOK()
  const finished = await request.post(`${path}/complete`, { headers })
  await expect(finished).toBeOK()
  const completed = await finished.json()
  const retried = await (await request.post(`${path}/complete`, { headers })).json()
  expect(retried).toEqual(completed)

  const head = await request.head(completed.download_url)
  expect(head.headers()['content-length']).toBe(String(size + 3))
  const resumed = await request.get(completed.download_url, {
    headers: { Range: `bytes=${size - 1}-` },
  })
  expect(resumed.status()).toBe(206)
  expect(await resumed.text()).toBe('ABCD')
  expect(
    (
      await request.get(completed.download_url, { headers: { Range: `bytes=${size + 3}-` } })
    ).status()
  ).toBe(416)

  await expect(await request.delete(`${transfers}/${session.id}`, { headers })).toBeOK()
  const jsonMissing = await request.get(completed.download_url)
  expect(jsonMissing.status()).toBe(404)
  expect(await jsonMissing.json()).toEqual({ error: 'not_found' })

  const htmlMissing = await request.get(completed.download_url, {
    headers: { Accept: 'text/html', 'Accept-Language': 'zh-CN' },
  })
  expect(htmlMissing.status()).toBe(404)
  expect(htmlMissing.headers()['content-type']).toContain('text/html')
  expect(await htmlMissing.text()).toContain('下载链接已过期或已撤销')
})

test('public mode needs only a transfer token, and expiry removes stored data', async ({
  playwright,
}) => {
  const request = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:8895' })
  try {
    const spec = await (await request.get('/openapi.json')).json()
    expect(spec.paths[uploads].post.security).toContainEqual({})
    const ready = await request.post(`${transfers}?file_name=expiring.bin`, {
      headers: binary,
      data: Buffer.from('PaqWing'),
    })
    expect(ready.status()).toBe(201)
    const published = await ready.json()
    expect(Date.parse(published.expires_at) - Date.now()).toBeLessThanOrEqual(3_600_000)
    expect(Date.parse(published.expires_at) - Date.now()).toBeGreaterThan(3_500_000)
    const tooLong = await request.post(uploads, {
      data: { file_name: 'long-retention.bin', size_bytes: 1, retention_hours: 72 },
    })
    expect(tooLong.status()).toBe(400)
    expect(await tooLong.json()).toEqual({ error: 'invalid_retention' })
    expect(await (await request.get(published.download_url)).text()).toBe('PaqWing')
    const start = await request.post(uploads, {
      data: { file_name: 'unfinished.bin', size_bytes: 3 },
    })
    expect(start.status()).toBe(201)
    const pending = await start.json()
    expect((await request.get(`${uploads}/${pending.id}`)).status()).toBe(401)
    await expect(
      await request.put(`${uploads}/${pending.id}/parts/1`, {
        headers: { ...binary, ...auth(pending.upload_token) },
        data: Buffer.from('123'),
      })
    ).toBeOK()
    expect(
      (
        await request.delete(`${transfers}/${pending.id}`, {
          headers: auth(published.upload_token),
        })
      ).status()
    ).toBe(401)
    expect(
      (
        await request.post(uploads, {
          data: { file_name: 'oversize.bin', size_bytes: 256 * 1024 * 1024 + 1 },
        })
      ).status()
    ).toBe(413)

    const ids = [published.id, pending.id]
    await query(request, 'UPDATE transfers SET expires_at = 0 WHERE id IN (?, ?)', ids)
    expect((await request.get(published.download_url)).status()).toBe(404)
    const key = encodeURIComponent(`files/${published.id}`)
    await expect(await request.get(`${explorer}/r2/buckets/paqwing-files/objects/${key}`)).toBeOK()
    const scheduled = await request.get('/cdn-cgi/local/scheduled', {
      params: { cron: '*/5 * * * *' },
    })
    await expect(scheduled).toBeOK()
    expect(await scheduled.text()).toBe('ok')
    await expect
      .poll(() => query(request, 'SELECT id FROM transfers WHERE id IN (?, ?)', ids))
      .toEqual([])
    expect(
      (await request.get(`${explorer}/r2/buckets/paqwing-files/objects/${key}`)).status()
    ).toBe(404)
    expect(
      await query(request, 'SELECT transfer_id FROM parts WHERE transfer_id = ?', [pending.id])
    ).toEqual([])
  } finally {
    await request.dispose()
  }
})

test('missing key mode guides in-browser Worker setup', async ({ page }) => {
  await page.goto('http://127.0.0.1:8896/')
  await expect(page.getByRole('heading', { name: 'Connect Cloudflare' })).toBeVisible()
  await page.getByRole('button', { name: 'Generate key' }).click()
  const secretField = page.getByLabel('PAQWING_API_KEY', { exact: true })
  await expect(secretField).toHaveValue(/^[\w-]{43}$/)
  await page.getByRole('button', { name: 'Show key' }).click()
  await expect(secretField).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: 'Check configuration' }).click()
  await expect(page.getByRole('alert')).toContainText('PAQWING_API_KEY is not active yet')
})

test('browser login, upload, active list persistence, revoke and preferences work at a narrow viewport', async ({
  page,
  request,
}) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Unlock uploads' })).toBeVisible()
  await page.getByLabel('API key').fill(apiKey)
  await page.getByRole('button', { name: 'Unlock' }).press('Enter')
  await expect(page.getByRole('button', { name: 'Choose file' })).toBeEnabled()

  await page.locator('input[type=file]').setInputFiles({
    name: 'release-bundle-2026.tar.gz',
    mimeType: 'application/gzip',
    buffer: Buffer.from('archive payload for desktop preview'),
  })
  await expect(page.getByRole('button', { name: 'Upload' })).toBeVisible()
  await page.getByRole('button', { name: 'Upload' }).click()
  await expect(page.getByLabel('Download link', { exact: true })).toHaveValue(/\/d\//)

  await page.getByLabel('Theme').selectOption('dark')
  await page.getByRole('button', { name: 'Switch to Simplified Chinese' }).click()
  await page.getByRole('button', { name: 'Switch to English' }).click()
  await page.getByLabel('Theme').selectOption('light')
  await page.getByRole('button', { name: 'Revoke', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Choose file' })).toBeVisible()

  await page.setViewportSize({ width: 375, height: 780 })
  await page.locator('input[type=file]').setInputFiles({
    name: '寄送.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('from the browser'),
  })
  await page.getByRole('radio', { name: '1 hour' }).click()
  await page.getByRole('button', { name: 'Upload' }).press('Enter')
  const input = page.getByLabel('Download link', { exact: true })
  await expect(input).toHaveValue(/\/d\//)
  const link = await input.inputValue()
  expect(await (await request.get(link)).text()).toBe('from the browser')

  await page.reload()
  await expect(page.getByText('寄送.txt')).toBeVisible()
  await page.getByRole('button', { name: 'Revoke · 寄送.txt' }).click()
  await expect(page.getByText('No active transfers.')).toBeVisible()
  expect((await request.get(link)).status()).toBe(404)

  await page.getByLabel('Theme').selectOption('dark')
  await page.getByRole('button', { name: 'Switch to Simplified Chinese' }).click()
  await page.reload()
  await expect(page.getByRole('button', { name: '选择文件' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark')
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(375)

  await page.goto(link)
  await expect(page.getByRole('heading', { name: '下载链接已过期或已撤销' })).toBeVisible()
  expect(errors).toEqual([])
})

test('browser retries only missing parts after a connection failure', async ({
  page,
  request,
}, info) => {
  test.setTimeout(60_000)
  const fixture = info.outputPath('resumable.bin')
  await mkdir(dirname(fixture), { recursive: true })
  const file = await open(fixture, 'w')
  try {
    await file.truncate(64 * 1024 * 1024 + 3)
  } finally {
    await file.close()
  }

  await page.goto('http://127.0.0.1:8895/')
  await expect(page.getByRole('button', { name: 'Choose file' })).toBeEnabled()
  let firstPartWrites = 0
  page.on('request', outgoing => {
    if (outgoing.method() === 'PUT' && outgoing.url().endsWith('/parts/1')) firstPartWrites++
  })
  await page.route('**/api/v1/uploads/*/parts/2', route => route.abort(), { times: 1 })
  await page.locator('input[type=file]').setInputFiles(fixture)
  await page.getByRole('button', { name: 'Upload' }).click()
  await expect(page.getByRole('alert')).toContainText('Connection dropped', { timeout: 20_000 })
  await page.getByRole('button', { name: 'Resume' }).click()
  const input = page.getByLabel('Download link', { exact: true })
  await expect(input).toHaveValue(/\/d\//, { timeout: 20_000 })
  expect(firstPartWrites).toBe(1)
  const link = await input.inputValue()
  expect((await request.head(link)).headers()['content-length']).toBe(String(64 * 1024 * 1024 + 3))
  await page.getByRole('button', { name: 'Revoke', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Link revoked.' })).toBeVisible()
})

test('admin can paste a file and resume an incomplete upload from the active list', async ({
  page,
  request,
}, info) => {
  test.setTimeout(60_000)
  const size = 32 * 1024 * 1024
  const fixture = info.outputPath('reload-resume.bin')
  await mkdir(dirname(fixture), { recursive: true })
  const handle = await open(fixture, 'w')
  try {
    await handle.truncate(size + 3)
  } finally {
    await handle.close()
  }

  const headers = auth(apiKey)
  const created = await request.post(uploads, {
    data: { file_name: 'reload-resume.bin', size_bytes: size + 3, retention_hours: 1 },
    headers,
  })
  expect(created.status()).toBe(201)
  const session = await created.json()
  await expect(
    await request.put(`${uploads}/${session.id}/parts/1`, {
      data: Buffer.alloc(size),
      headers: { ...headers, ...binary },
    })
  ).toBeOK()

  await page.goto('/')
  await page.getByLabel('API key').fill(apiKey)
  await page.getByRole('button', { name: 'Unlock' }).click()
  await expect(page.getByText('reload-resume.bin')).toBeVisible()
  await expect(page.getByText('Uploading · 1/2 parts')).toBeVisible()

  // 验证剪贴板粘贴可直接将文件放入待传态。
  await page.evaluate(() => {
    const dt = new DataTransfer()
    dt.items.add(new File(['pasted bytes'], 'clip.txt', { type: 'text/plain' }))
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt }))
  })
  await expect(page.getByText('clip.txt')).toBeVisible()
  await page.getByRole('button', { name: 'Remove file' }).click()

  // 从活跃列表续传时先校验文件名与大小不匹配，再以正确文件完成续传。
  let part1Calls = 0
  page.on('request', outgoing => {
    if (outgoing.method() === 'PUT' && outgoing.url().endsWith('/parts/1')) part1Calls++
  })
  const mismatchChooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Resume · reload-resume.bin' }).click()
  await (
    await mismatchChooser
  ).setFiles({
    name: 'wrong.bin',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('nope'),
  })
  await expect(page.getByRole('alert')).toContainText('reload-resume.bin')

  const matchChooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Resume · reload-resume.bin' }).click()
  await (await matchChooser).setFiles(fixture)
  const linkField = page.getByLabel('Download link', { exact: true })
  await expect(linkField).toHaveValue(/\/d\//, { timeout: 20_000 })
  expect(part1Calls).toBe(0)
  await page.getByRole('button', { name: 'Revoke', exact: true }).click()
  await expect(page.getByText('No active transfers.')).toBeVisible()
})
