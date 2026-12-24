import { expect, it } from 'vitest'
import {
  curlCommand,
  formatBytes,
  formatDuration,
  formatSpeed,
  generateApiKey,
} from '../src/client/format'

it('formats byte sizes, transfer speeds, and durations in both locales', () => {
  expect(formatBytes(512, 'en')).toBe('512 B')
  expect(formatBytes(2048, 'en')).toBe('2 KiB')
  expect(formatBytes(5 * 1024 * 1024 * 1024, 'en')).toBe('5 GiB')
  expect(formatSpeed(10 * 1024 * 1024, 'en')).toBe('10 MiB/s')
  expect(formatSpeed(0, 'en')).toBe('')

  expect(formatDuration(15_000, 'en')).toBe('15s')
  expect(formatDuration(15_000, 'zh-CN')).toBe('15 秒')
  expect(formatDuration(90 * 60_000, 'en')).toBe('1h 30m')
  expect(formatDuration(90 * 60_000, 'zh-CN')).toBe('1 小时 30 分')
  expect(formatDuration(24 * 3600_000, 'en')).toBe('24h')
  expect(formatDuration(24 * 3600_000, 'zh-CN')).toBe('24 小时')
})

it('escapes file names safely when building curl commands', () => {
  expect(curlCommand('https://paq.example/d/abc', "it's $(rm -rf).zip")).toBe(
    "curl -fC - -o 'it'\\''s $(rm -rf).zip' 'https://paq.example/d/abc'"
  )
  expect(curlCommand('https://paq.example/d/abc', 'a\nb.txt')).toBe(
    "curl -fC - -o 'a_b.txt' 'https://paq.example/d/abc'"
  )
})

it('generates URL-safe API keys matching the server pattern', () => {
  const key = generateApiKey()
  expect(key).toMatch(/^[\w-]{43}$/)
})
