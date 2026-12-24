import { expect, it } from 'vitest'
import { acceptsHtml, expiredDownloadResponse } from '../src/server/expired-page'
import { byteCount, HttpError } from '../src/server/http'
import { disposition, fileName, parseRange, retentionHours } from '../src/server/transfers'
import { detectLocale } from '../src/shared/locale'

it('validates file names and formats Content-Disposition safely', () => {
  expect(fileName('report.tar.gz')).toBe('report.tar.gz')
  expect(fileName('寄送 2026.txt')).toBe('寄送 2026.txt')
  expect(() => fileName('')).toThrow(HttpError)
  expect(() => fileName('  ')).toThrow(HttpError)
  expect(() => fileName('..')).toThrow(HttpError)
  expect(() => fileName('dir/file.txt')).toThrow(HttpError)
  expect(() => fileName('bad\x00name.txt')).toThrow(HttpError)

  expect(disposition('寄送 "v1".txt')).toBe(
    'attachment; filename="__ _v1_.txt"; filename*=UTF-8\'\'%E5%AF%84%E9%80%81%20%22v1%22.txt'
  )
})

it('validates retention hours separately for admin and public callers', () => {
  expect(retentionHours(null, true)).toBe(24)
  expect(retentionHours(72, true)).toBe(72)
  expect(retentionHours('1', false)).toBe(1)
  expect(retentionHours(null, false)).toBe(1)
  expect(() => retentionHours(72, false)).toThrow(HttpError)
  expect(() => retentionHours(12, true)).toThrow(HttpError)
})

it('parses byte counts and HTTP Range headers', () => {
  expect(byteCount('0')).toBe(0)
  expect(byteCount('4096')).toBe(4096)
  expect(() => byteCount('-1')).toThrow(HttpError)
  expect(() => byteCount('12.3')).toThrow(HttpError)

  expect(parseRange('bytes=0-9', 100)).toEqual({ offset: 0, length: 10 })
  expect(parseRange('bytes=90-', 100)).toEqual({ offset: 90, length: 10 })
  expect(parseRange('bytes=-15', 100)).toEqual({ offset: 85, length: 15 })
  expect(parseRange('bytes=50-500', 100)).toEqual({ offset: 50, length: 50 })
  expect(parseRange('bytes=100-', 100)).toBeNull()
  expect(parseRange('bytes=20-10', 100)).toBeNull()
  expect(parseRange('bytes=-', 100)).toBeNull()
})

it('detects locale from cookie before Accept-Language', () => {
  expect(detectLocale('paqwing_lang=zh-CN', 'en-US,en;q=0.9')).toBe('zh-CN')
  expect(detectLocale('paqwing_lang=en', 'zh-CN,zh;q=0.9')).toBe('en')
  expect(detectLocale(null, 'zh-Hans-CN,zh;q=0.9,en;q=0.8')).toBe('zh-CN')
  expect(detectLocale(null, 'fr-FR,en;q=0.8')).toBe('en')
  expect(detectLocale(null, null)).toBe('en')
})

it('serves bilingual HTML for browser 404 downloads and keeps JSON for API clients', async () => {
  const browserEn = new Request('https://example.com/d/missing', {
    headers: { Accept: 'text/html,application/xhtml+xml' },
  })
  const browserZh = new Request('https://example.com/d/missing', {
    headers: { Accept: 'text/html', 'Accept-Language': 'zh-CN,zh;q=0.9' },
  })
  const cli = new Request('https://example.com/d/missing', {
    headers: { Accept: '*/*' },
  })

  expect(acceptsHtml(browserEn)).toBe(true)
  expect(acceptsHtml(cli)).toBe(false)

  const enResponse = expiredDownloadResponse(browserEn)
  expect(enResponse.status).toBe(404)
  expect(enResponse.headers.get('Content-Type')).toContain('text/html')
  expect(enResponse.headers.get('Cache-Control')).toBe('private, no-store')
  expect(await enResponse.text()).toContain('This download link is no longer available')

  const zhResponse = expiredDownloadResponse(browserZh)
  expect(zhResponse.status).toBe(404)
  expect(await zhResponse.text()).toContain('下载链接已过期或已撤销')
})
