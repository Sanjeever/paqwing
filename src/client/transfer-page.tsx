import { useCallback, useEffect, useRef, useState } from 'react'
import { Languages, LogOut, Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import {
  DEFAULT_RETENTION_HOURS,
  MAX_FILE_BYTES,
  PART_BYTES,
  PUBLIC_DEFAULT_RETENTION_HOURS,
  PUBLIC_FILE_BYTES,
  PUBLIC_RETENTION_HOURS,
  RETENTION_HOURS,
} from '../shared/limits'
import { LOCALE_COOKIE } from '../shared/locale'
import type { Locale } from '../shared/locale'
import { access, api, ApiError, credential, transferList } from './api'
import type { Access, ListedTransfer, QuotaSummary, Receipt, UploadSession } from './api'
import { formatBytes } from './format'
import { errorKey, i18n, normalizeLocale } from './i18n'
import { ReceiptPanel } from './receipt-panel'
import {
  clearPendingUpload,
  loadPendingUpload,
  loadSessionReceipts,
  savePendingUpload,
  saveSessionReceipts,
} from './session-store'
import type { SessionReceipt } from './session-store'
import { TransferListPanel } from './transfer-list'
import { applyTheme, Logo, Startup, ThemePicker } from './ui'
import type { ThemeMode } from './ui'
import { UnlockView } from './unlock-view'
import { sendFile } from './upload'
import type { UploadProgress } from './upload'
import { UploadStage } from './upload-stage'
import { WorkerSetup } from './worker-setup'

const build = import.meta.env.PAQWING_BUILD

function persistLocaleCookie(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`
}

export function TransferPage() {
  const [locale, setLocale] = useState<Locale>('en')
  const [theme, setTheme] = useState<ThemeMode>('system')
  const [accessState, setAccess] = useState<Access | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [retention, setRetention] = useState<number>(DEFAULT_RETENTION_HOURS)
  const [pending, setPending] = useState<UploadSession | null>(null)
  const [result, setResult] = useState<{ receipt: Receipt; fileName: string } | null>(null)
  const [progress, setProgress] = useState<UploadProgress | null>(null)
  const [uploading, setUploading] = useState(false)
  const [paused, setPaused] = useState(false)
  const [busy, setBusy] = useState(false)
  const [busyRowId, setBusyRowId] = useState<string | null>(null)
  const [draggingStage, setDraggingStage] = useState(false)
  const [draggingWindow, setDraggingWindow] = useState(false)
  const [transfers, setTransfers] = useState<ListedTransfer[]>([])
  const [quota, setQuota] = useState<QuotaSummary | null>(null)
  const [listLoading, setListLoading] = useState(false)
  const [sessionReceipts, setSessionReceipts] = useState<SessionReceipt[]>([])
  const [error, setError] = useState<{ code: string; message?: string } | null>(null)
  const [statusMessage, setStatusMessage] = useState('')
  const [now, setNow] = useState(() => Date.now())

  const fileInput = useRef<HTMLInputElement>(null)
  const resumeTarget = useRef<ListedTransfer | null>(null)
  const running = useRef<AbortController>(null)
  const dragDepth = useRef(0)

  const { t } = useTranslation(undefined, { i18n, lng: locale })
  const guest = accessState?.auth_mode === 'public' && !accessState.signed_in
  const locked = accessState?.auth_mode === 'key' && !accessState.signed_in
  const maxSize = guest ? PUBLIC_FILE_BYTES : MAX_FILE_BYTES
  const retentionOptions = guest ? PUBLIC_RETENTION_HOURS : RETENTION_HOURS

  const reportError = useCallback((problem: unknown) => {
    const code = problem instanceof ApiError ? problem.code : 'network_error'
    setError({ code })
    if (code === 'unauthorized') {
      setAccess(previous =>
        previous?.auth_mode === 'key' ? { ...previous, signed_in: false } : previous
      )
      setTransfers([])
      setQuota(null)
    }
  }, [])

  const fetchTransfers = useCallback(async () => {
    setListLoading(true)
    try {
      const data = await api('/transfers', transferList)
      setTransfers(data.transfers)
      setQuota(data.quota)
    } catch (problem) {
      if (problem instanceof ApiError && problem.code === 'unauthorized') reportError(problem)
    } finally {
      setListLoading(false)
    }
  }, [reportError])

  useEffect(() => {
    const initialLocale = normalizeLocale(document.documentElement.lang)
    setLocale(initialLocale)
    persistLocaleCookie(initialLocale)

    const initialTheme = document.documentElement.dataset.theme
    if (initialTheme === 'light' || initialTheme === 'dark') setTheme(initialTheme)
    setSessionReceipts(loadSessionReceipts())

    const onStorage = (event: StorageEvent) => {
      if (event.key === 'paqwing.theme') {
        const next: ThemeMode =
          event.newValue === 'light' || event.newValue === 'dark' ? event.newValue : 'system'
        setTheme(next)
        applyTheme(next)
      } else if (event.key === 'paqwing.language' && event.newValue) {
        const next = normalizeLocale(event.newValue)
        setLocale(next)
        document.documentElement.lang = next
        persistLocaleCookie(next)
      }
    }
    window.addEventListener('storage', onStorage)

    const controller = new AbortController()
    api('/auth', access, { signal: controller.signal })
      .then(state => {
        if (state.auth_mode === 'public' && !state.signed_in) {
          setRetention(PUBLIC_DEFAULT_RETENTION_HOURS)
        }
        setAccess(state)
        if (state.signed_in) void fetchTransfers()
      })
      .catch(problem => {
        if (!controller.signal.aborted) reportError(problem)
      })

    return () => {
      window.removeEventListener('storage', onStorage)
      controller.abort()
      running.current?.abort()
    }
  }, [fetchTransfers, reportError])

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(interval)
  }, [])

  const selectFile = useCallback(
    (chosen: File | undefined) => {
      if (!chosen || pending || running.current) return
      setError(null)
      setStatusMessage('')
      if (chosen.size > maxSize) {
        setError({ code: 'file_too_large' })
        return
      }
      const saved = loadPendingUpload()
      if (saved && saved.file_name === chosen.name && saved.size_bytes === chosen.size) {
        setPending({
          id: saved.id,
          part_bytes: saved.part_bytes,
          upload_expires_at: saved.upload_expires_at,
          upload_token: saved.upload_token,
        })
      }
      setFile(chosen)
      setResult(null)
      setProgress(null)
      setPaused(false)
    },
    [maxSize, pending]
  )

  useEffect(() => {
    if (!accessState || locked || accessState.needs_key) return

    const hasFiles = (event: DragEvent) =>
      Array.from(event.dataTransfer?.types ?? []).includes('Files')

    const onDragEnter = (event: DragEvent) => {
      if (!hasFiles(event) || pending || running.current) return
      event.preventDefault()
      dragDepth.current += 1
      setDraggingWindow(true)
    }

    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = pending || running.current ? 'none' : 'copy'
      }
    }

    const onDragLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return
      dragDepth.current = Math.max(0, dragDepth.current - 1)
      if (dragDepth.current === 0) setDraggingWindow(false)
    }

    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      dragDepth.current = 0
      setDraggingWindow(false)
      setDraggingStage(false)
      selectFile(event.dataTransfer?.files[0])
    }

    const onPaste = (event: ClipboardEvent) => {
      if (pending || running.current) return
      const target = event.target
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return
      }
      const pasted = event.clipboardData?.files[0]
      if (!pasted) return
      event.preventDefault()
      selectFile(pasted)
    }

    window.addEventListener('dragenter', onDragEnter)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('dragenter', onDragEnter)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
      window.removeEventListener('paste', onPaste)
    }
  }, [accessState, locked, pending, selectFile])

  function toggleLocale() {
    const next: Locale = locale === 'en' ? 'zh-CN' : 'en'
    setLocale(next)
    document.documentElement.lang = next
    persistLocaleCookie(next)
    try {
      localStorage.setItem('paqwing.language', next)
    } catch {
      /* 浏览器禁用持久存储时仍可切换。 */
    }
  }

  function changeTheme(next: ThemeMode) {
    setTheme(next)
    applyTheme(next)
    try {
      if (next === 'system') localStorage.removeItem('paqwing.theme')
      else localStorage.setItem('paqwing.theme', next)
    } catch {
      /* 浏览器禁用持久存储时仍可切换。 */
    }
  }

  async function unlockWithKey(apiKey: string) {
    setBusy(true)
    setError(null)
    try {
      await api('/auth', z.object({ signed_in: z.literal(true) }), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: apiKey }),
      })
      setAccess(previous =>
        previous ? { ...previous, signed_in: true, needs_key: false } : previous
      )
      setRetention(DEFAULT_RETENTION_HOURS)
      await fetchTransfers()
    } catch (problem) {
      reportError(problem)
    } finally {
      setBusy(false)
    }
  }

  async function checkSetup(generatedKey: string) {
    const state = await api('/auth', access)
    setAccess(state)
    if (state.needs_key) return false
    if (state.auth_mode === 'public') {
      setRetention(PUBLIC_DEFAULT_RETENTION_HOURS)
      return true
    }
    if (!state.signed_in && generatedKey) {
      try {
        await unlockWithKey(generatedKey)
      } catch {
        /* 用户可能配置了不同密钥，保留解锁表单即可。 */
      }
    }
    return true
  }

  function clearStage() {
    setFile(null)
    setPending(null)
    setResult(null)
    setProgress(null)
    setPaused(false)
    setError(null)
    setStatusMessage('')
    clearPendingUpload()
  }

  async function signOut() {
    setBusy(true)
    setError(null)
    try {
      await api('/auth', z.null(), { method: 'DELETE' })
      setAccess(previous => (previous ? { ...previous, signed_in: false } : previous))
      setTransfers([])
      setQuota(null)
      clearStage()
    } catch (problem) {
      reportError(problem)
    } finally {
      setBusy(false)
    }
  }

  async function runUpload(targetFile: File, existingSession: UploadSession | null) {
    if (running.current || busy) return
    const controller = new AbortController()
    running.current = controller
    setUploading(true)
    setPaused(false)
    setError(null)
    setStatusMessage('')

    let activeSession = existingSession
    try {
      const completed = await sendFile(
        targetFile,
        retention,
        existingSession,
        controller.signal,
        setProgress,
        created => {
          activeSession = created
          setPending(created)
          savePendingUpload({
            id: created.id,
            file_name: targetFile.name,
            size_bytes: targetFile.size,
            part_bytes: created.part_bytes,
            upload_expires_at: created.upload_expires_at,
            upload_token: created.upload_token,
          })
        }
      )
      const receiptWithToken: Receipt = {
        ...completed,
        upload_token: completed.upload_token ?? activeSession?.upload_token,
      }
      clearPendingUpload()
      setPending(null)
      setResult({ receipt: receiptWithToken, fileName: targetFile.name })
      setNow(Date.now())

      if (accessState?.signed_in) {
        void fetchTransfers()
      } else {
        const entry: SessionReceipt = {
          id: receiptWithToken.id,
          file_name: targetFile.name,
          size_bytes: receiptWithToken.size_bytes,
          download_url: receiptWithToken.download_url,
          expires_at: receiptWithToken.expires_at,
          upload_token: receiptWithToken.upload_token,
        }
        setSessionReceipts(previous => {
          const next = [entry, ...previous.filter(item => item.id !== entry.id)]
          saveSessionReceipts(next)
          return next
        })
      }
    } catch (problem) {
      if (controller.signal.aborted) {
        setPaused(true)
      } else {
        reportError(problem)
      }
      if (accessState?.signed_in) void fetchTransfers()
    } finally {
      running.current = null
      setUploading(false)
    }
  }

  async function revokeTransfer(id: string, uploadToken?: string, isCurrent = false) {
    if (busy || busyRowId) return
    setBusyRowId(id)
    setError(null)
    try {
      await api(`/transfers/${id}`, z.null(), {
        method: 'DELETE',
        headers: credential(uploadToken),
      })
      if (isCurrent || result?.receipt.id === id || pending?.id === id) {
        clearStage()
        if (result?.receipt.id === id || isCurrent) setStatusMessage(t('revokedStatus'))
      }
      setSessionReceipts(previous => {
        const next = previous.filter(item => item.id !== id)
        saveSessionReceipts(next)
        return next
      })
      if (accessState?.signed_in) await fetchTransfers()
    } catch (problem) {
      if (problem instanceof ApiError && problem.code === 'not_found') {
        if (isCurrent || result?.receipt.id === id || pending?.id === id) clearStage()
        setSessionReceipts(previous => {
          const next = previous.filter(item => item.id !== id)
          saveSessionReceipts(next)
          return next
        })
        if (accessState?.signed_in) void fetchTransfers()
      }
      reportError(problem)
    } finally {
      setBusyRowId(null)
    }
  }

  function requestResumeRow(item: ListedTransfer) {
    if (uploading || busy) return
    resumeTarget.current = item
    setError(null)
    fileInput.current?.click()
  }

  function handleFileInputChange(picked: File | undefined) {
    const target = resumeTarget.current
    resumeTarget.current = null
    if (!target) {
      selectFile(picked)
      return
    }
    if (!picked) return
    if (picked.name !== target.file_name || picked.size !== target.size_bytes) {
      setError({
        code: 'resume_mismatch',
        message: t('resumeMismatch', {
          name: target.file_name,
          size: formatBytes(target.size_bytes, locale),
        }),
      })
      return
    }
    const existing: UploadSession = {
      id: target.id,
      part_bytes: target.part_bytes ?? PART_BYTES,
      upload_expires_at: target.expires_at,
    }
    setFile(picked)
    setPending(existing)
    setResult(null)
    setProgress(null)
    void runUpload(picked, existing)
  }

  const errorText = error
    ? (error.message ?? t(errorKey(error.code), { limit: formatBytes(maxSize, locale) }))
    : ''

  if (!accessState && !error) {
    return <Startup locale={locale} />
  }

  const headerControls = (
    <div className='flex items-center gap-1'>
      <button
        type='button'
        className='button--icon'
        aria-label={t('switchLanguage')}
        title={t('switchLanguage')}
        onClick={toggleLocale}
      >
        <Languages size={16} aria-hidden='true' />
      </button>
      <ThemePicker locale={locale} theme={theme} onChange={changeTheme} />
      {accessState?.signed_in && (
        <button
          type='button'
          className='button--icon'
          aria-label={t('signOut')}
          title={t('signOut')}
          disabled={busy || uploading}
          onClick={signOut}
        >
          <LogOut size={16} aria-hidden='true' />
        </button>
      )}
    </div>
  )

  if (accessState?.needs_key || locked) {
    return (
      <div className='relative grid min-h-svh grid-rows-[1fr_auto] px-5 py-16'>
        <div className='absolute top-4 right-5 flex items-center gap-1'>{headerControls}</div>
        <main className='grid place-items-center'>
          {accessState?.needs_key ? (
            <WorkerSetup locale={locale} onCheck={checkSetup} />
          ) : (
            <UnlockView locale={locale} busy={busy} error={errorText} onUnlock={unlockWithKey} />
          )}
        </main>
        <footer className='flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pt-8'>
          <a className='hover:text-fg' href='/llms.txt'>
            {t('agentGuide')}
          </a>
          <a className='hover:text-fg' href='/openapi.json'>
            {t('openApi')}
          </a>
          {build && (
            <code className='mono text-[12px] text-muted' title={build.time}>
              {build.commit.slice(0, 8)}
            </code>
          )}
        </footer>
      </div>
    )
  }

  return (
    <div className='mx-auto flex min-h-svh w-full max-w-[700px] flex-col px-5 sm:px-8'>
      {draggingWindow && (
        <div className='drop-overlay fade-enter' aria-hidden='true'>
          <div className='drop-overlay__frame'>
            <Upload size={22} className='text-accent' />
            <p className='text-[15px] font-medium text-fg'>{t('dropOverlayTitle')}</p>
            <p className='mono text-[12px] text-muted'>
              {t('dropOverlayHint', { limit: formatBytes(maxSize, locale) })}
            </p>
          </div>
        </div>
      )}

      <header className='flex items-center justify-between gap-4 border-b border-line py-4'>
        <Logo badge={guest ? t('publicMode') : undefined} />
        {headerControls}
      </header>

      <main className='flex flex-1 flex-col gap-8 py-8 sm:py-10'>
        <input
          ref={fileInput}
          type='file'
          hidden
          onChange={event => {
            handleFileInputChange(event.target.files?.[0])
            event.target.value = ''
          }}
        />

        {!accessState && error && (
          <p role='alert' className='text-[14px] text-alert'>
            {errorText}
          </p>
        )}

        {accessState && !result && (
          <UploadStage
            locale={locale}
            file={file}
            maxSize={maxSize}
            retention={retention}
            retentionOptions={retentionOptions}
            pending={pending}
            progress={progress}
            uploading={uploading}
            paused={paused}
            busy={busy}
            canceling={busyRowId === pending?.id}
            dragging={draggingStage}
            onDraggingChange={setDraggingStage}
            onChooseClick={() => {
              resumeTarget.current = null
              fileInput.current?.click()
            }}
            onDropFile={selectFile}
            onClear={clearStage}
            onRetentionChange={setRetention}
            onUpload={() => {
              if (file) void runUpload(file, pending)
            }}
            onPause={() => running.current?.abort()}
            onCancel={() => {
              if (pending) void revokeTransfer(pending.id, pending.upload_token, true)
            }}
          />
        )}

        {accessState && result && (
          <ReceiptPanel
            locale={locale}
            now={now}
            receipt={result.receipt}
            fileName={result.fileName}
            busy={busy}
            revoking={busyRowId === result.receipt.id}
            onAnother={clearStage}
            onRevoke={() =>
              void revokeTransfer(result.receipt.id, result.receipt.upload_token, true)
            }
            onCopyError={() => setError({ code: 'copy_failed' })}
          />
        )}

        {statusMessage && (
          <p className='fade-enter text-[13px] text-muted' role='status'>
            {statusMessage}
          </p>
        )}

        {error && accessState && (
          <p className='fade-enter text-[13px] text-alert' role='alert'>
            {errorText}
          </p>
        )}

        {accessState && (
          <TransferListPanel
            locale={locale}
            now={now}
            admin={accessState.signed_in}
            transfers={transfers}
            sessionReceipts={sessionReceipts}
            quota={quota}
            loading={listLoading}
            busyId={busyRowId}
            onRefresh={accessState.signed_in ? () => void fetchTransfers() : undefined}
            onRevoke={(id, token) => void revokeTransfer(id, token)}
            onResume={accessState.signed_in ? requestResumeRow : undefined}
            onCopyError={() => setError({ code: 'copy_failed' })}
          />
        )}
      </main>

      <footer className='flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line py-5'>
        <div className='flex flex-wrap items-center gap-x-4 gap-y-1'>
          <a className='hover:text-fg' href='/llms.txt'>
            {t('agentGuide')}
          </a>
          <a className='hover:text-fg' href='/openapi.json'>
            {t('openApi')}
          </a>
        </div>
        {build && (
          <code className='mono text-[12px] text-muted' title={build.time}>
            PaqWing {build.commit.slice(0, 8)}
          </code>
        )}
      </footer>
    </div>
  )
}
