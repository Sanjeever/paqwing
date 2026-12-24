import { createRootRoute, HeadContent, Outlet, Scripts } from '@tanstack/react-router'
import styles from '../style.css?url'

const preferences =
  "try{const p=localStorage,t=p.getItem('paqwing.theme')||'system';document.documentElement.dataset.theme=t;let m=document.querySelector('meta[name=\"color-scheme\"]');if(!m){m=document.createElement('meta');m.name='color-scheme';document.head.appendChild(m)}m.content=t==='light'||t==='dark'?t:'light dark';const c=document.cookie.match(/(?:^|;\\s*)paqwing_lang=(zh-CN|en)/)?.[1],l=p.getItem('paqwing.language')||c||(navigator.language.startsWith('zh')?'zh-CN':'en');document.documentElement.lang=l==='zh-CN'?'zh-CN':'en'}catch{}"

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'PaqWing' },
    ],
    links: [
      { rel: 'stylesheet', href: styles },
      { rel: 'icon', type: 'image/svg+xml', href: '/paqwing.svg' },
    ],
  }),
  component: function RootDocument() {
    return (
      <html lang='en' suppressHydrationWarning>
        <head>
          <HeadContent />
          <script dangerouslySetInnerHTML={{ __html: preferences }} />
        </head>
        <body>
          <Outlet />
          <Scripts />
        </body>
      </html>
    )
  },
})
