import { Download, File, RefreshCw, RotateCw, Terminal, Trash2, UploadCloud } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Locale } from '../shared/locale'
import type { ListedTransfer, QuotaSummary } from './api'
import { curlCommand, formatBytes, formatDuration } from './format'
import { i18n } from './i18n'
import type { SessionReceipt } from './session-store'
import { CopyButton } from './ui'

interface RowItem {
  /** 传输内部标识。 */
  id: string
  /** 原始文件名。 */
  file_name: string
  /** 文件大小，单位字节。 */
  size_bytes: number
  /** 传输当前状态。 */
  state: 'ready' | 'uploading' | 'completing'
  /** 到期时间，ISO 字符串。 */
  expires_at: string
  /** 下载链接，就绪态存在。 */
  download_url?: string
  /** 匿名管理令牌，公开模式存在。 */
  upload_token?: string
  /** 已确认分片数。 */
  uploaded_parts?: number
  /** 总分片数。 */
  total_parts?: number
  /** 单片大小，单位字节。 */
  part_bytes?: number
}

export function TransferListPanel({
  locale,
  now,
  admin,
  transfers,
  sessionReceipts,
  quota,
  loading,
  busyId,
  onRefresh,
  onRevoke,
  onResume,
  onCopyError,
}: {
  locale: Locale
  now: number
  admin: boolean
  transfers: ListedTransfer[]
  sessionReceipts: SessionReceipt[]
  quota: QuotaSummary | null
  loading: boolean
  busyId: string | null
  onRefresh?: () => void
  onRevoke: (id: string, uploadToken?: string) => void
  onResume?: (item: ListedTransfer) => void
  onCopyError: () => void
}) {
  const { t } = useTranslation(undefined, { i18n, lng: locale })
  const rows: RowItem[] = admin
    ? transfers
    : sessionReceipts.map(item => ({
        ...item,
        state: 'ready',
      }))

  if (!admin && rows.length === 0) return null

  const ratio = quota ? Math.min(1, quota.used_bytes / quota.storage_bytes) : 0
  const fillClass =
    ratio >= 0.95
      ? 'quota-meter__fill quota-meter__fill--full'
      : ratio >= 0.8
        ? 'quota-meter__fill quota-meter__fill--warn'
        : 'quota-meter__fill'

  return (
    <section className='grid gap-3' aria-label={admin ? t('activeHeading') : t('sessionHeading')}>
      <div className='flex items-center justify-between gap-3'>
        <div className='flex items-baseline gap-2.5'>
          <h2>{admin ? t('activeHeading') : t('sessionHeading')}</h2>
          {admin && quota && (
            <span className='mono text-[12px] text-muted'>
              {t('quotaCount', { count: rows.length })}
            </span>
          )}
        </div>
        {admin && quota && (
          <div className='flex items-center gap-2'>
            <span className='mono text-[12px] text-muted'>
              {t('quotaSummary', {
                used: formatBytes(quota.used_bytes, locale),
                total: formatBytes(quota.storage_bytes, locale),
              })}
            </span>
            {onRefresh && (
              <button
                type='button'
                className='button--icon'
                aria-label={t('refreshTransfers')}
                title={t('refreshTransfers')}
                disabled={loading}
                onClick={onRefresh}
              >
                <RefreshCw
                  size={14}
                  className={loading ? 'motion-safe:animate-spin' : undefined}
                  aria-hidden='true'
                />
              </button>
            )}
          </div>
        )}
      </div>

      {admin && quota && (
        <div className='quota-meter' aria-hidden='true'>
          <div className={fillClass} style={{ transform: `scaleX(${ratio})` }} />
        </div>
      )}

      {rows.length === 0 ? (
        <p className='py-2 text-[13px] text-muted'>{t('emptyTransfers')}</p>
      ) : (
        <div className='border-b border-line'>
          {rows.map(row => {
            const remaining = Math.max(0, Date.parse(row.expires_at) - now)
            const isReady = row.state === 'ready' && !!row.download_url
            const isUploading = row.state === 'uploading'
            const statusText = isReady
              ? t('remainingTime', { time: formatDuration(remaining, locale) })
              : isUploading && row.total_parts
                ? t('stateUploading', {
                    done: row.uploaded_parts ?? 0,
                    total: row.total_parts,
                  })
                : t('stateCompleting')

            return (
              <div key={row.id} className='transfer-row panel-enter'>
                <div className='flex min-w-0 items-start gap-2.5'>
                  <span className='mt-0.5 shrink-0 text-muted' aria-hidden='true'>
                    {isReady ? <File size={15} /> : <UploadCloud size={15} />}
                  </span>
                  <div className='min-w-0'>
                    <p className='truncate text-[14px] font-medium text-fg' title={row.file_name}>
                      {row.file_name}
                    </p>
                    <p className='mono mt-0.5 flex flex-wrap items-center gap-x-3 text-[12px] text-muted'>
                      <span>{formatBytes(row.size_bytes, locale)}</span>
                      <span className={isUploading ? 'text-warning' : undefined}>{statusText}</span>
                    </p>
                  </div>
                </div>

                <div className='flex shrink-0 items-center gap-0.5'>
                  {isReady && row.download_url && (
                    <>
                      <CopyButton
                        text={row.download_url}
                        copiedLabel={t('copied')}
                        failedLabel={t('copyFailed')}
                        ariaLabel={`${t('copyLink')} · ${row.file_name}`}
                        title={t('copyLink')}
                        variant='icon'
                        onError={onCopyError}
                      />
                      <CopyButton
                        text={curlCommand(row.download_url, row.file_name)}
                        copiedLabel={t('copied')}
                        failedLabel={t('copyFailed')}
                        ariaLabel={`${t('copyCurl')} · ${row.file_name}`}
                        title={t('copyCurl')}
                        variant='icon'
                        icon={<Terminal size={15} aria-hidden='true' />}
                        onError={onCopyError}
                      />
                      <a
                        className='button--icon'
                        href={row.download_url}
                        aria-label={`${t('downloadAction')} · ${row.file_name}`}
                        title={t('downloadAction')}
                      >
                        <Download size={15} aria-hidden='true' />
                      </a>
                    </>
                  )}
                  {admin && isUploading && onResume && (
                    <button
                      type='button'
                      className='button--icon'
                      aria-label={`${t('resumeRowAction')} · ${row.file_name}`}
                      title={t('resumeRowAction')}
                      disabled={busyId === row.id}
                      onClick={() => onResume(row as ListedTransfer)}
                    >
                      <RotateCw size={15} aria-hidden='true' />
                    </button>
                  )}
                  <button
                    type='button'
                    className='button--icon button--danger'
                    aria-label={`${t('revokeAction')} · ${row.file_name}`}
                    title={t('revokeAction')}
                    disabled={busyId === row.id}
                    onClick={() => onRevoke(row.id, row.upload_token)}
                  >
                    <Trash2 size={15} aria-hidden='true' />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
