import { GIB, MIB } from '../shared/limits'
import type { Locale } from '../shared/locale'

export function formatBytes(size: number, locale: Locale) {
  const [value, unit] =
    size >= GIB
      ? [size / GIB, 'GiB']
      : size >= MIB
        ? [size / MIB, 'MiB']
        : size >= 1024
          ? [size / 1024, 'KiB']
          : [size, 'B']
  const digits = unit === 'B' ? 0 : value >= 100 ? 0 : 1
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value)} ${unit}`
}

export function formatSpeed(bytesPerSecond: number, locale: Locale) {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return ''
  return `${formatBytes(bytesPerSecond, locale)}/s`
}

export function formatDuration(ms: number, locale: Locale) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
  const zh = locale === 'zh-CN'
  if (totalSeconds < 60) return zh ? `${totalSeconds} 秒` : `${totalSeconds}s`
  const totalMinutes = Math.ceil(totalSeconds / 60)
  if (totalMinutes < 60) return zh ? `${totalMinutes} 分钟` : `${totalMinutes}m`
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (minutes === 0) return zh ? `${hours} 小时` : `${hours}h`
  return zh ? `${hours} 小时 ${minutes} 分` : `${hours}h ${minutes}m`
}

function shellQuote(value: string) {
  // 去掉控制字符并采用 POSIX 单引号转义，防止文件名注入 shell。
  // oxlint-disable-next-line no-control-regex -- 清理文件名中的控制字符。
  const cleaned = value.replace(/[\x00-\x1f\x7f]/g, '_')
  return `'${cleaned.replaceAll("'", "'\\''")}'`
}

export function curlCommand(downloadUrl: string, fileName: string) {
  return `curl -fC - -o ${shellQuote(fileName)} ${shellQuote(downloadUrl)}`
}

export function generateApiKey() {
  const raw = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...raw))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}
