import { File, Pause, RotateCw, Upload, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Locale } from '../shared/locale'
import type { UploadSession } from './api'
import { formatBytes, formatDuration, formatSpeed } from './format'
import { i18n } from './i18n'
import type { UploadProgress } from './upload'

export function UploadStage({
  locale,
  file,
  maxSize,
  retention,
  retentionOptions,
  pending,
  progress,
  uploading,
  paused,
  busy,
  canceling,
  dragging,
  onDraggingChange,
  onChooseClick,
  onDropFile,
  onClear,
  onRetentionChange,
  onUpload,
  onPause,
  onCancel,
}: {
  locale: Locale
  file: File | null
  maxSize: number
  retention: number
  retentionOptions: readonly (1 | 24 | 72)[]
  pending: UploadSession | null
  progress: UploadProgress | null
  uploading: boolean
  paused: boolean
  busy: boolean
  canceling: boolean
  dragging: boolean
  onDraggingChange: (value: boolean) => void
  onChooseClick: () => void
  onDropFile: (file: File | undefined) => void
  onClear: () => void
  onRetentionChange: (hours: number) => void
  onUpload: () => void
  onPause: () => void
  onCancel: () => void
}) {
  const { t } = useTranslation(undefined, { i18n, lng: locale })
  const percent =
    progress && progress.totalBytes > 0
      ? Math.min(100, Math.floor((progress.loadedBytes * 100) / progress.totalBytes))
      : 0
  const indeterminate = uploading && progress?.phase === 'completing'

  return (
    <section className='grid gap-4' aria-label={t('uploadAction')}>
      {!file ? (
        <div
          className={`drop-stage flex flex-col items-center justify-center gap-3 px-6 py-11 text-center ${
            dragging ? 'drop-stage--active' : ''
          }`}
          onDragOver={event => {
            event.preventDefault()
            if (!pending && !uploading) onDraggingChange(true)
          }}
          onDragLeave={() => onDraggingChange(false)}
          onDrop={event => {
            event.preventDefault()
            onDraggingChange(false)
            onDropFile(event.dataTransfer.files[0])
          }}
        >
          <span
            className='grid size-10 place-items-center rounded-[8px] border border-line bg-overlay text-muted shadow-control'
            aria-hidden='true'
          >
            <Upload size={18} />
          </span>
          <div className='grid gap-1'>
            <p className='text-[15px] font-medium text-fg'>{t('dropPrompt')}</p>
            <p className='mono text-[12px] text-muted'>
              {t('limitNote', { limit: formatBytes(maxSize, locale) })}
            </p>
          </div>
          <button
            type='button'
            className='button button--secondary mt-1'
            disabled={uploading || !!pending || busy}
            onClick={onChooseClick}
          >
            {t('chooseFile')}
          </button>
        </div>
      ) : (
        <div className='panel-enter grid gap-4 rounded-[10px] border border-line bg-overlay p-4 sm:p-5'>
          <div className='flex items-start justify-between gap-3'>
            <div className='flex min-w-0 items-start gap-2.5'>
              <span
                className='mt-0.5 grid size-8 shrink-0 place-items-center rounded-control border border-line bg-surface text-muted'
                aria-hidden='true'
              >
                <File size={16} />
              </span>
              <div className='min-w-0'>
                <p className='wrap-anywhere text-[14px] font-medium text-fg'>{file.name}</p>
                <p className='mono mt-0.5 text-[12px] text-muted'>
                  {formatBytes(file.size, locale)}
                </p>
              </div>
            </div>
            {!uploading && !pending && (
              <div className='flex shrink-0 items-center gap-1'>
                <button
                  type='button'
                  className='button button--secondary min-h-8 px-2.5 py-1 text-[13px]'
                  onClick={onChooseClick}
                >
                  {t('changeFile')}
                </button>
                <button
                  type='button'
                  className='button--icon'
                  aria-label={t('clearFile')}
                  title={t('clearFile')}
                  onClick={onClear}
                >
                  <X size={15} aria-hidden='true' />
                </button>
              </div>
            )}
          </div>

          <div className='flex flex-wrap items-center justify-between gap-2.5 border-t border-line pt-3.5'>
            <span id='retention-label' className='text-[13px] font-medium text-muted'>
              {t('retentionLabel')}
            </span>
            <div className='segmented' role='radiogroup' aria-labelledby='retention-label'>
              {retentionOptions.map(hours => (
                <button
                  key={hours}
                  type='button'
                  role='radio'
                  aria-checked={retention === hours}
                  className='segmented__item'
                  disabled={uploading || !!pending || busy}
                  onClick={() => onRetentionChange(hours)}
                >
                  {t(`retentionOption_${hours}` as const)}
                </button>
              ))}
            </div>
          </div>

          {(uploading || paused || progress) && (
            <div className='grid gap-2'>
              <div className='flex flex-wrap items-baseline justify-between gap-2 text-[12px] text-muted'>
                <span>
                  {paused
                    ? t('pausedStatus')
                    : progress?.phase === 'completing'
                      ? t('completingStatus')
                      : t('uploadingStatus')}
                  {progress && progress.totalParts > 1 && (
                    <span className='mono ml-2'>
                      {t('partsProgress', {
                        done: progress.completedParts,
                        total: progress.totalParts,
                      })}
                    </span>
                  )}
                </span>
                <span className='mono'>
                  {percent}%
                  {progress && progress.totalBytes > 0 && (
                    <>
                      {' · '}
                      {formatBytes(progress.loadedBytes, locale)} /{' '}
                      {formatBytes(progress.totalBytes, locale)}
                    </>
                  )}
                  {progress && progress.bytesPerSecond > 0 && (
                    <> · {formatSpeed(progress.bytesPerSecond, locale)}</>
                  )}
                  {progress?.etaMs !== null && progress?.etaMs !== undefined && (
                    <>
                      {' · '}
                      {t('etaRemaining', { time: formatDuration(progress.etaMs, locale) })}
                    </>
                  )}
                </span>
              </div>
              <progress
                className='progress-bar'
                aria-label={t('progressLabel')}
                max={100}
                value={indeterminate ? undefined : percent}
              />
            </div>
          )}

          <div className='flex flex-wrap items-center gap-2'>
            {uploading ? (
              <button type='button' className='button button--secondary flex-1' onClick={onPause}>
                <Pause size={15} aria-hidden='true' />
                {t('pauseAction')}
              </button>
            ) : (
              <button
                type='button'
                className='button button--primary flex-1'
                disabled={busy}
                onClick={onUpload}
              >
                {pending ? (
                  <RotateCw size={15} aria-hidden='true' />
                ) : (
                  <Upload size={15} aria-hidden='true' />
                )}
                {pending ? t('resumeAction') : paused ? t('retryAction') : t('uploadAction')}
              </button>
            )}
            {pending && !uploading && (
              <button
                type='button'
                className='button button--secondary button--danger'
                disabled={canceling}
                onClick={onCancel}
              >
                {t('cancelAction')}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
