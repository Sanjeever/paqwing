export type Locale = 'en' | 'zh-CN'

export const LOCALE_COOKIE = 'paqwing_lang'

export function parseLocale(value: string | null | undefined): Locale | null {
  if (!value) return null
  if (value === 'zh-CN' || value.toLowerCase().startsWith('zh')) return 'zh-CN'
  if (value === 'en' || value.toLowerCase().startsWith('en')) return 'en'
  return null
}

export function cookieValue(header: string | null, name: string) {
  if (!header) return null
  for (const part of header.split(';')) {
    const trimmed = part.trim()
    if (trimmed.startsWith(name + '=')) return trimmed.slice(name.length + 1)
  }
  return null
}

export function detectLocale(cookieHeader: string | null, acceptLanguage: string | null): Locale {
  const fromCookie = parseLocale(cookieValue(cookieHeader, LOCALE_COOKIE))
  if (fromCookie) return fromCookie
  if (acceptLanguage) {
    for (const entry of acceptLanguage.split(',')) {
      const tag = entry.split(';')[0]?.trim()
      const matched = parseLocale(tag)
      if (matched) return matched
    }
  }
  return 'en'
}
