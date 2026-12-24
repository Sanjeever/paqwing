import { createRootRoute, HeadContent, Outlet, Scripts } from '@tanstack/react-router'
import styles from '../style.css?url'

const preferences =
  "try{const p=localStorage;document.documentElement.dataset.theme=p.getItem('paqwing.theme')||'system';document.documentElement.lang=p.getItem('paqwing.language')||(navigator.language.startsWith('zh')?'zh-CN':'en')}catch{}"

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'PaqWing' },
    ],
    links: [
      { rel: 'stylesheet', href: styles },
      { rel: 'icon', type: 'image/png', href: '/paqwing.png' },
    ],
  }),
  component: function RootDocument() {
    return (
      <html lang='en' suppressHydrationWarning>
        <head>
          <script dangerouslySetInnerHTML={{ __html: preferences }} />
          <HeadContent />
        </head>
        <body>
          <Outlet />
          <Scripts />
        </body>
      </html>
    )
  },
})
