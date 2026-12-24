import { useState } from 'react'
import type { FormEvent } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Locale } from '../shared/locale'
import { i18n } from './i18n'
import { Logo } from './ui'

export function UnlockView({
  locale,
  busy,
  error,
  onUnlock,
}: {
  locale: Locale
  busy: boolean
  error: string
  onUnlock: (apiKey: string) => Promise<void>
}) {
  const { t } = useTranslation(undefined, { i18n, lng: locale })
  const [visible, setVisible] = useState(false)
  const [value, setValue] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!value.trim() || busy) return
    await onUnlock(value.trim())
  }

  return (
    <form
      className='panel-enter mx-auto flex w-full max-w-[360px] flex-col gap-4'
      onSubmit={handleSubmit}
    >
      <div className='flex flex-col items-center gap-3 text-center'>
        <Logo />
        <h1>{t('unlockHeading')}</h1>
        <p className='text-[13px] text-muted'>{t('unlockHint')}</p>
      </div>

      <label className='grid gap-1.5 text-[13px] font-medium'>
        {t('apiKeyLabel')}
        <span className='relative block'>
          <input
            name='api_key'
            className='mono pr-10 text-[13px]'
            type={visible ? 'text' : 'password'}
            required
            minLength={32}
            maxLength={256}
            autoComplete='current-password'
            value={value}
            onChange={event => setValue(event.target.value)}
          />
          <button
            type='button'
            className='button--icon absolute top-1/2 right-1 -translate-y-1/2'
            aria-label={visible ? t('hideKey') : t('showKey')}
            title={visible ? t('hideKey') : t('showKey')}
            onClick={() => setVisible(current => !current)}
          >
            {visible ? (
              <EyeOff size={15} aria-hidden='true' />
            ) : (
              <Eye size={15} aria-hidden='true' />
            )}
          </button>
        </span>
      </label>

      {error && (
        <p role='alert' className='text-[13px] text-alert'>
          {error}
        </p>
      )}

      <button className='button button--primary mt-1' disabled={busy}>
        {busy ? t('unlocking') : t('unlockAction')}
      </button>
    </form>
  )
}
