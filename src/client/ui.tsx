import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Check, Copy, Monitor, Moon, Sun } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Locale } from '../shared/locale'
import { i18n } from './i18n'

export type ThemeMode = 'system' | 'light' | 'dark'

export function applyTheme(mode: ThemeMode) {
  document.documentElement.dataset.theme = mode
  let meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')
  if (!meta) {
    meta = document.createElement('meta')
    meta.name = 'color-scheme'
    document.head.appendChild(meta)
  }
  meta.content = mode === 'light' || mode === 'dark' ? mode : 'light dark'
}

export function Logo({ badge }: { badge?: string }) {
  return (
    <span className='logo'>
      <img src='/paqwing.svg' width={28} height={28} alt='' />
      <span>PaqWing</span>
      {badge && (
        <span className='rounded-[4px] border border-line bg-surface px-1.5 py-0.5 text-[11px] font-medium tracking-normal text-muted'>
          {badge}
        </span>
      )}
    </span>
  )
}

export function Startup({ locale }: { locale: Locale }) {
  const { t } = useTranslation(undefined, { i18n, lng: locale })
  return (
    <main className='grid min-h-svh place-items-center px-6 py-16'>
      <div className='logo flex-col gap-4 text-[19px]' role='status'>
        <img className='startup__mark' src='/paqwing.svg' width={44} height={44} alt='' />
        <span>PaqWing</span>
        <span className='sr-only'>{t('loading')}</span>
      </div>
    </main>
  )
}

export function ThemePicker({
  locale,
  theme,
  onChange,
}: {
  locale: Locale
  theme: ThemeMode
  onChange: (next: ThemeMode) => void
}) {
  const { t } = useTranslation(undefined, { i18n, lng: locale })
  const modes: Record<ThemeMode, string> = {
    system: t('themeSystem'),
    light: t('themeLight'),
    dark: t('themeDark'),
  }
  const label = t('theme')
  const Icon = theme === 'system' ? Monitor : theme === 'light' ? Sun : Moon

  return (
    <span className='button--icon theme-picker relative' title={`${label} · ${modes[theme]}`}>
      <Icon size={16} aria-hidden='true' />
      <select
        className='absolute inset-0 h-full w-full cursor-pointer opacity-0'
        aria-label={label}
        value={theme}
        onChange={event => {
          const value = event.target.value
          const next: ThemeMode = value === 'light' || value === 'dark' ? value : 'system'
          onChange(next)
        }}
      >
        {(Object.entries(modes) as Array<[ThemeMode, string]>).map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    </span>
  )
}

let lastAnnouncement = ''

export function CopyButton({
  text,
  label,
  copiedLabel,
  failedLabel,
  ariaLabel,
  title,
  variant = 'secondary',
  icon,
  className = '',
  onError,
}: {
  text: string
  label?: string
  copiedLabel: string
  failedLabel: string
  ariaLabel?: string
  title?: string
  variant?: 'primary' | 'secondary' | 'icon'
  icon?: ReactNode
  className?: string
  onError?: () => void
}) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [announcement, setAnnouncement] = useState('')
  const timer = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    },
    []
  )

  async function handleCopy() {
    if (timer.current !== null) window.clearTimeout(timer.current)
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
      let message = copiedLabel
      if (message === lastAnnouncement) message += '\u00A0'
      lastAnnouncement = message
      setAnnouncement(message)
    } catch {
      setState('failed')
      let message = failedLabel
      if (message === lastAnnouncement) message += '\u00A0'
      lastAnnouncement = message
      setAnnouncement(message)
      onError?.()
    }
    timer.current = window.setTimeout(() => {
      setState('idle')
      setAnnouncement('')
      timer.current = null
    }, 2000)
  }

  const baseClass =
    variant === 'primary'
      ? 'button button--primary copy-button'
      : variant === 'secondary'
        ? 'button button--secondary copy-button'
        : 'button--icon'

  const reserve = label && label.length >= copiedLabel.length ? label : copiedLabel

  return (
    <span className={`inline-flex ${className}`}>
      <button
        type='button'
        className={`${baseClass} ${variant !== 'icon' ? 'w-full' : ''}`}
        data-reserve={variant !== 'icon' ? reserve : undefined}
        data-copied={state === 'copied' ? '' : undefined}
        data-failed={state === 'failed' ? '' : undefined}
        aria-label={ariaLabel}
        title={title ?? ariaLabel}
        onClick={handleCopy}
      >
        <span className='inline-flex items-center justify-center gap-[7px]'>
          {state === 'copied' ? (
            <Check size={15} aria-hidden='true' />
          ) : (
            (icon ?? <Copy size={15} aria-hidden='true' />)
          )}
          {variant !== 'icon' && (state === 'copied' ? copiedLabel : label)}
        </span>
      </button>
      <span className='sr-only' role='status' aria-live='polite'>
        {announcement}
      </span>
    </span>
  )
}
