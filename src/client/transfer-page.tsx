import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { z } from 'zod'
import {
  DEFAULT_RETENTION_HOURS,
  GIB,
  MAX_FILE_BYTES,
  MIB,
  PUBLIC_DEFAULT_RETENTION_HOURS,
  PUBLIC_FILE_BYTES,
  PUBLIC_RETENTION_HOURS,
  RETENTION_HOURS,
} from '../shared/limits'
import { access, api, ApiError, credential } from './api'
import type { Access, Receipt, UploadSession } from './api'
import { copy, errorText } from './copy'
import type { Language } from './copy'
import { sendFile } from './upload'

type Theme = 'system' | 'light' | 'dark'

function formatSize(size: number, locale: Language) {
  const [value, unit] =
    size >= GIB
      ? [size / GIB, 'GiB']
      : size >= MIB
        ? [size / MIB, 'MiB']
        : size >= 1024
          ? [size / 1024, 'KiB']
          : [size, 'B']
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value)} ${unit}`
}

export function TransferPage() {
  const [language, setLanguage] = useState<Language>('en')
  const [theme, setTheme] = useState<Theme>('system')
  const [accessState, setAccess] = useState<Access | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [retention, setRetention] = useState<number>(DEFAULT_RETENTION_HOURS)
  const [pending, setPending] = useState<UploadSession | null>(null)
  const [result, setResult] = useState<Receipt | null>(null)
  const [dragging, setDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [paused, setPaused] = useState(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState<'copied' | 'revoked' | ''>('')
  const input = useRef<HTMLInputElement>(null)
  const running = useRef<AbortController>(null)
  const text = copy[language]
  const guest = accessState?.auth_mode === 'public' && !accessState.signed_in
  const maxSize = guest ? PUBLIC_FILE_BYTES : MAX_FILE_BYTES
  const retentionOptions = guest ? PUBLIC_RETENTION_HOURS : RETENTION_HOURS
  const locked = accessState?.auth_mode === 'key' && !accessState.signed_in

  function report(problem: unknown) {
    const code = problem instanceof ApiError ? problem.code : 'network_error'
    setError(code)
    if (code === 'unauthorized')
      setAccess(previous =>
        previous?.auth_mode === 'key' ? { ...previous, signed_in: false } : previous
      )
  }

  useEffect(() => {
    const root = document.documentElement
    setLanguage(root.lang === 'zh-CN' ? 'zh-CN' : 'en')
    const initialTheme = root.dataset.theme
    if (initialTheme === 'dark' || initialTheme === 'light') setTheme(initialTheme)
    const controller = new AbortController()
    api('/auth', access, { signal: controller.signal })
      .then(state => {
        if (state.auth_mode === 'public' && !state.signed_in)
          setRetention(PUBLIC_DEFAULT_RETENTION_HOURS)
        setAccess(state)
      })
      .catch(problem => {
        if (!controller.signal.aborted)
          setError(problem instanceof ApiError ? problem.code : 'network_error')
      })
    return () => {
      controller.abort()
      running.current?.abort()
    }
  }, [])

  function preference(key: 'language' | 'theme', value: string) {
    if (key === 'language') {
      const selected = value === 'zh-CN' ? 'zh-CN' : 'en'
      setLanguage(selected)
      document.documentElement.lang = selected
    } else {
      const selected = value === 'light' || value === 'dark' ? value : 'system'
      setTheme(selected)
      document.documentElement.dataset.theme = selected
    }
    try {
      localStorage.setItem('paqwing.' + key, value)
    } catch {
      /* 浏览器禁用持久存储时仍可切换。 */
    }
  }

  function choose(chosen: File | undefined) {
    if (!chosen || pending || running.current) return
    setError('')
    setNotice('')
    if (chosen.size > maxSize) {
      setError('file_too_large')
      return
    }
    setFile(chosen)
    setProgress(0)
    setPaused(false)
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const apiKey = new FormData(form).get('api_key')
    setBusy(true)
    setError('')
    try {
      await api('/auth', z.object({ signed_in: z.literal(true) }), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: apiKey }),
      })
      setAccess(previous => (previous ? { ...previous, signed_in: true } : previous))
      form.reset()
    } catch (problem) {
      report(problem)
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    setBusy(true)
    setError('')
    try {
      await api('/auth', z.null(), { method: 'DELETE' })
      setAccess(previous => (previous ? { ...previous, signed_in: false } : previous))
    } catch (problem) {
      report(problem)
    } finally {
      setBusy(false)
    }
  }

  async function start() {
    if (!file || running.current || busy) return
    const controller = new AbortController()
    running.current = controller
    setUploading(true)
    setPaused(false)
    setError('')
    setNotice('')
    try {
      setResult(
        await sendFile(file, retention, pending, controller.signal, setProgress, setPending)
      )
    } catch (problem) {
      if (controller.signal.aborted) setPaused(true)
      else report(problem)
    } finally {
      running.current = null
      setUploading(false)
    }
  }

  function clear() {
    setFile(null)
    setPending(null)
    setResult(null)
    setProgress(0)
    setPaused(false)
    setNotice('')
    setError('')
  }

  async function remove() {
    const transfer = result ?? pending
    if (!transfer || busy) return
    setBusy(true)
    setError('')
    try {
      await api(`/transfers/${transfer.id}`, z.null(), {
        method: 'DELETE',
        headers: credential(result?.upload_token ?? pending?.upload_token),
      })
      clear()
      if (result) setNotice('revoked')
    } catch (problem) {
      if (problem instanceof ApiError && problem.code === 'not_found') clear()
      report(problem)
    } finally {
      setBusy(false)
    }
  }

  async function copyLink(link: string) {
    try {
      await navigator.clipboard.writeText(link)
      setNotice('copied')
      setError('')
    } catch {
      setError('copy_failed')
    }
  }

  const percentage =
    file && file.size > 0 ? Math.min(100, Math.floor((progress * 100) / file.size)) : 0

  return (
    <div className='mx-auto flex min-h-svh w-full max-w-[76rem] flex-col px-5 sm:px-10'>
      <header className='flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-6 sm:py-8'>
        <div className='flex items-center gap-3 text-[1.1rem] font-semibold tracking-tight'>
          <span className='brand-mark' aria-hidden='true'>
            ↗
          </span>
          PaqWing
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <select
            aria-label={text.language}
            value={language}
            onChange={event => preference('language', event.target.value)}
          >
            <option value='en'>English</option>
            <option value='zh-CN'>简体中文</option>
          </select>
          <select
            aria-label={text.theme}
            value={theme}
            onChange={event => preference('theme', event.target.value)}
          >
            <option value='system'>{text.system}</option>
            <option value='light'>{text.light}</option>
            <option value='dark'>{text.dark}</option>
          </select>
        </div>
      </header>

      <main className='mx-auto flex w-full max-w-[33rem] flex-1 flex-col justify-center py-8 sm:py-14'>
        <h1 className='text-[clamp(2rem,6vw,3.5rem)] leading-tight font-semibold tracking-[-0.055em]'>
          {text.title}
        </h1>
        <p className='muted mt-2 mb-7 text-base sm:mb-8'>{text.description}</p>

        <section
          className='transfer-card grid gap-5 p-5 sm:gap-6 sm:p-7'
          aria-busy={busy || uploading}
        >
          {!accessState && !error && (
            <p role='status' className='muted'>
              {text.connecting}
            </p>
          )}
          {locked && !accessState.needs_key && (
            <form className='grid gap-4' onSubmit={signIn}>
              <div>
                <h2 className='font-semibold'>{text.unlock}</h2>
                <p className='muted mt-1 text-sm'>{text.enterKey}</p>
              </div>
              <label className='grid gap-2 text-sm'>
                {text.apiKey}
                <input
                  name='api_key'
                  type='password'
                  required
                  minLength={32}
                  maxLength={256}
                  autoComplete='current-password'
                />
              </label>
              <button className='button button--primary' disabled={busy}>
                {text.unlock}
              </button>
            </form>
          )}
          {accessState?.needs_key && (
            <p role='alert' className='error-message'>
              {text.errors.key_required}
            </p>
          )}
          {accessState && !locked && !result && (
            <>
              <div
                className={`drop-zone grid min-w-0 justify-items-center gap-3 p-6 text-center ${dragging ? 'drop-zone--active' : ''}`}
                onDragOver={event => {
                  event.preventDefault()
                  if (!pending && !uploading) setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={event => {
                  event.preventDefault()
                  setDragging(false)
                  choose(event.dataTransfer.files[0])
                }}
              >
                <span className='drop-zone__mark' aria-hidden='true'>
                  ↑
                </span>
                <p className='max-w-full [overflow-wrap:anywhere] font-semibold'>
                  {file?.name ?? text.drop}
                </p>
                <p className='muted text-sm'>
                  {file
                    ? formatSize(file.size, language)
                    : `${text.limit} ${formatSize(maxSize, language)}`}
                </p>
                <input
                  ref={input}
                  type='file'
                  hidden
                  onChange={event => {
                    choose(event.target.files?.[0])
                    event.target.value = ''
                  }}
                />
                <button
                  className='button button--quiet'
                  type='button'
                  disabled={uploading || !!pending || busy}
                  onClick={() => input.current?.click()}
                >
                  {file ? text.change : text.select}
                </button>
              </div>
              <label className='flex flex-wrap items-center justify-between gap-2 text-sm font-medium'>
                {text.retention}
                <select
                  value={retention}
                  disabled={uploading || !!pending || busy}
                  onChange={event => setRetention(Number(event.target.value))}
                >
                  {retentionOptions.map((hours, index) => (
                    <option key={hours} value={hours}>
                      {text.hours[index]}
                    </option>
                  ))}
                </select>
              </label>
              {(uploading || paused || progress > 0) && (
                <div className='grid gap-2'>
                  <div className='muted flex justify-between text-sm'>
                    <span>{paused ? text.paused : uploading ? text.uploading : text.progress}</span>
                    <span>{percentage}%</span>
                  </div>
                  <progress
                    className='w-full'
                    aria-label={text.progress}
                    max={100}
                    value={percentage}
                  />
                </div>
              )}
              <div className='flex flex-wrap gap-2'>
                {uploading ? (
                  <button
                    className='button button--quiet flex-1'
                    type='button'
                    onClick={() => running.current?.abort()}
                  >
                    {text.pause}
                  </button>
                ) : (
                  <button
                    className='button button--primary flex-1'
                    type='button'
                    disabled={!file || busy}
                    onClick={start}
                  >
                    {pending ? text.resume : paused ? text.retry : text.upload}
                  </button>
                )}
                {pending && !uploading && (
                  <button
                    className='button button--quiet'
                    type='button'
                    onClick={remove}
                    disabled={busy}
                  >
                    {text.cancel}
                  </button>
                )}
              </div>
            </>
          )}
          {result && (
            <div className='grid gap-4'>
              <div>
                <h2 className='text-xl font-semibold'>{text.ready}</h2>
                <p className='muted mt-1 text-sm'>
                  {text.expires}{' '}
                  <time dateTime={result.expires_at}>
                    {new Intl.DateTimeFormat(language, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }).format(new Date(result.expires_at))}
                  </time>
                </p>
              </div>
              <label className='grid gap-2 text-sm'>
                {text.link}
                <input
                  readOnly
                  value={result.download_url}
                  onFocus={event => event.currentTarget.select()}
                />
              </label>
              <div className='flex flex-wrap gap-2'>
                <button
                  className='button button--primary flex-1'
                  type='button'
                  onClick={() => copyLink(result.download_url)}
                >
                  {notice === 'copied' ? text.copied : text.copy}
                </button>
                <a className='button button--quiet' href={result.download_url}>
                  {text.open}
                </a>
              </div>
              <div className='flex flex-wrap justify-between gap-3 text-sm'>
                <button className='text-action' type='button' disabled={busy} onClick={clear}>
                  {text.another}
                </button>
                <button
                  className='text-action text-action--danger'
                  type='button'
                  disabled={busy || locked}
                  onClick={remove}
                >
                  {text.revoke}
                </button>
              </div>
            </div>
          )}
          {notice && (
            <p className='muted text-sm' role='status'>
              {text[notice]}
            </p>
          )}
          {error && (
            <p role='alert' className='error-message text-sm'>
              {errorText(language, error)}
            </p>
          )}
        </section>
        {accessState?.signed_in && (
          <button
            type='button'
            className='text-action muted mt-4 self-end text-sm'
            disabled={busy || uploading}
            onClick={signOut}
          >
            {text.signOut}
          </button>
        )}
      </main>

      <footer className='muted flex flex-wrap justify-center gap-x-5 gap-y-2 py-7 text-sm'>
        <a href='/llms.txt'>{text.agent}</a>
        <a href='/openapi.json'>{text.spec}</a>
      </footer>
    </div>
  )
}
