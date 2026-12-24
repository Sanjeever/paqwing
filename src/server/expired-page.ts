import { detectLocale } from '../shared/locale'

export function acceptsHtml(request: Request) {
  const accept = request.headers.get('Accept') ?? ''
  return accept.includes('text/html')
}

export function expiredDownloadResponse(request: Request) {
  const locale = detectLocale(request.headers.get('Cookie'), request.headers.get('Accept-Language'))
  const zh = locale === 'zh-CN'
  const title = zh ? '链接已失效 · PaqWing' : 'Link unavailable · PaqWing'
  const heading = zh ? '下载链接已过期或已撤销' : 'This download link is no longer available'
  const detail = zh
    ? '文件到期后会自动清除，也可能是发送者提前撤销了链接。'
    : 'Expired files are deleted automatically, or the sender may have revoked this link.'
  const action = zh ? '返回首页' : 'Back to PaqWing'

  const html = `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="robots" content="noindex">
<link rel="icon" type="image/svg+xml" href="/paqwing.svg">
<title>${title}</title>
<style>
:root{color-scheme:light dark;--bg:light-dark(#fff,#0f1114);--fg:light-dark(#141619,#f0f2f5);--muted:light-dark(#5c6370,#9aa2af);--line:light-dark(#e6e8ec,#282c34);--surface:light-dark(#f7f8fa,#171a1f);--accent:light-dark(#1d5e96,#88c0ff)}
*{box-sizing:border-box}
body{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--fg);font:14px/1.6 system-ui,-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;-webkit-font-smoothing:antialiased}
main{width:100%;max-width:400px;display:grid;gap:12px}
.code{margin:0;font:500 12px/1 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted)}
h1{margin:0;font-size:20px;font-weight:600;letter-spacing:-0.025em;line-height:1.3}
p{margin:0;color:var(--muted)}
a{margin-top:8px;justify-self:start;display:inline-flex;align-items:center;min-height:34px;padding:0 12px;border:1px solid var(--line);border-radius:6px;background:var(--surface);color:var(--fg);text-decoration:none;font-weight:500}
a:hover{border-color:var(--muted)}
a:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
</style>
</head>
<body>
<main>
<p class="code">404</p>
<h1>${heading}</h1>
<p>${detail}</p>
<a href="/">${action}</a>
</main>
</body>
</html>`

  return new Response(html, {
    status: 404,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
    },
  })
}
