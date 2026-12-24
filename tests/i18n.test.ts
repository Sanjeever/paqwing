import { expect, it } from 'vitest'
import { resources } from '../src/client/i18n'

function flatten(object: Record<string, unknown>, prefix = ''): Record<string, string> {
  const entries: Record<string, string> = {}
  for (const [key, value] of Object.entries(object)) {
    const full = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'string') {
      entries[full] = value
    } else if (value && typeof value === 'object') {
      Object.assign(entries, flatten(value as Record<string, unknown>, full))
    }
  }
  return entries
}

function placeholders(text: string) {
  return Array.from(text.matchAll(/\{\{(\w+)\}\}/g), match => match[1]).sort()
}

it('keeps en and zh-CN translation keys, values, and interpolation placeholders aligned', () => {
  const en = flatten(resources.en.translation)
  const zh = flatten(resources['zh-CN'].translation)

  expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort())

  for (const [key, enValue] of Object.entries(en)) {
    const zhValue = zh[key]
    expect(enValue.trim(), `en.${key}`).not.toBe('')
    expect(zhValue.trim(), `zh-CN.${key}`).not.toBe('')
    expect(placeholders(zhValue), `placeholders for ${key}`).toEqual(placeholders(enValue))
  }
})
