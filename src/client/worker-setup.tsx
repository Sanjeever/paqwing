import { useState } from 'react'
import type { FormEvent } from 'react'
import { Eye, EyeOff, KeyRound, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Locale } from '../shared/locale'
import { generateApiKey } from './format'
import { i18n } from './i18n'
import { CopyButton, Logo } from './ui'

export function WorkerSetup({
  locale,
  onCheck,
}: {
  locale: Locale
  onCheck: (generatedKey: string) => Promise<boolean>
}) {
  const { t } = useTranslation(undefined, { i18n, lng: locale })
  const [generated, setGenerated] = useState('')
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (!generated) {
      setGenerated(generateApiKey())
      return
    }
    setBusy(true)
    try {
      const ready = await onCheck(generated)
      if (!ready) setError(t('setupStillMissing'))
    } catch {
      setError(t('errors.network_error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className='panel-enter mx-auto flex w-full max-w-[440px] flex-col gap-4'
      onSubmit={handleSubmit}
    >
      <div className='flex flex-col items-center gap-3 text-center'>
        <Logo />
        <h1>{t('setupHeading')}</h1>
      </div>

      <p className='text-[14px] leading-relaxed text-muted'>{t('setupGuide')}</p>

      <div className='grid gap-1.5'>
        <label htmlFor='setup-api-key' className='mono text-[12px] font-medium text-fg'>
          {t('setupKeyLabel')}
        </label>
        {generated && (
          <div className='flex items-center gap-2'>
            <div className='relative flex-1'>
              <input
                id='setup-api-key'
                className='mono pr-10 text-[13px]'
                type={visible ? 'text' : 'password'}
                readOnly
                autoComplete='off'
                value={generated}
                onFocus={event => event.currentTarget.select()}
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
            </div>
            <CopyButton
              text={generated}
              label={t('copyAction')}
              copiedLabel={t('copied')}
              failedLabel={t('copyFailed')}
              variant='secondary'
            />
          </div>
        )}
      </div>

      <p className='text-[13px] text-muted'>{t('setupHint')}</p>

      {error && (
        <p role='alert' className='text-[13px] text-alert'>
          {error}
        </p>
      )}

      <button className='button button--primary mt-1' disabled={busy}>
        {generated ? (
          <RefreshCw
            size={15}
            className={busy ? 'motion-safe:animate-spin' : undefined}
            aria-hidden='true'
          />
        ) : (
          <KeyRound size={15} aria-hidden='true' />
        )}
        {generated ? t('setupCheck') : t('setupGenerate')}
      </button>
    </form>
  )
}
