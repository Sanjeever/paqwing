import { CheckCircle2, Download, Terminal, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Locale } from '../shared/locale'
import type { Receipt } from './api'
import { curlCommand, formatBytes, formatDuration } from './format'
import { i18n } from './i18n'
import { CopyButton } from './ui'

export function ReceiptPanel({
  locale,
  now,
  receipt,
  fileName,
  busy,
  revoking,
  onAnother,
  onRevoke,
  onCopyError,
}: {
  locale: Locale
  now: number
  receipt: Receipt
  fileName: string
  busy: boolean
  revoking: boolean
  onAnother: () => void
  onRevoke: () => void
  onCopyError: () => void
}) {
  const { t } = useTranslation(undefined, { i18n, lng: locale })
  const remaining = Math.max(0, Date.parse(receipt.expires_at) - now)

  return (
    <section
      className='panel-enter grid gap-4 rounded-[10px] border border-line bg-overlay p-4 sm:p-5'
      aria-label={t('readyHeading')}
    >
      <div className='flex flex-wrap items-start justify-between gap-2'>
        <div className='flex items-start gap-2.5'>
          <CheckCircle2 size={18} className='mt-0.5 shrink-0 text-success' aria-hidden='true' />
          <div className='min-w-0'>
            <h1 className='text-[16px] font-semibold'>{t('readyHeading')}</h1>
            <p className='mono mt-0.5 wrap-anywhere text-[12px] text-muted'>
              {fileName} · {formatBytes(receipt.size_bytes, locale)}
            </p>
          </div>
        </div>
        <p className='mono text-[12px] text-muted'>
          {t('expiresLabel', {
            time: new Intl.DateTimeFormat(locale, {
              dateStyle: 'medium',
              timeStyle: 'short',
            }).format(new Date(receipt.expires_at)),
          })}
          {' · '}
          {t('remainingTime', { time: formatDuration(remaining, locale) })}
        </p>
      </div>

      <label className='grid gap-1.5 text-[12px] font-medium text-muted'>
        {t('linkLabel')}
        <input
          className='mono text-[13px]'
          readOnly
          value={receipt.download_url}
          onFocus={event => event.currentTarget.select()}
        />
      </label>

      <div className='flex flex-wrap items-center gap-2'>
        <CopyButton
          className='w-full sm:w-auto sm:min-w-[132px] sm:flex-1'
          text={receipt.download_url}
          label={t('copyLink')}
          copiedLabel={t('copied')}
          failedLabel={t('copyFailed')}
          variant='primary'
          onError={onCopyError}
        />
        <CopyButton
          className='flex-1 sm:flex-initial'
          text={curlCommand(receipt.download_url, fileName)}
          label={t('copyCurl')}
          copiedLabel={t('copied')}
          failedLabel={t('copyFailed')}
          variant='secondary'
          icon={<Terminal size={15} aria-hidden='true' />}
          onError={onCopyError}
        />
        <a className='button button--secondary flex-1 sm:flex-initial' href={receipt.download_url}>
          <Download size={15} aria-hidden='true' />
          {t('downloadAction')}
        </a>
      </div>

      <div className='flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-[13px]'>
        <button
          type='button'
          className='font-medium text-fg hover:text-accent'
          disabled={busy}
          onClick={onAnother}
        >
          {t('anotherAction')}
        </button>
        <button
          type='button'
          className='button--danger -mr-2 inline-flex items-center gap-1.5 rounded-control px-2 py-1 text-[13px] font-medium'
          disabled={revoking}
          onClick={onRevoke}
        >
          <Trash2 size={14} aria-hidden='true' />
          {t('revokeAction')}
        </button>
      </div>
    </section>
  )
}
