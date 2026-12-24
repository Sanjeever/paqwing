import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const commit = process.env.WORKERS_CI_COMMIT_SHA

export default defineConfig({
  define: {
    'import.meta.env.PAQWING_BUILD': JSON.stringify(
      commit ? { commit, time: new Date().toISOString() } : null
    ),
  },
  plugins: [
    cloudflare({
      viteEnvironment: { name: 'ssr' },
      persistState: {
        path: process.env.PAQWING_STATE_DIR || '.wrangler/paqwing',
      },
    }),
    tanstackStart(),
    react(),
    tailwindcss(),
  ],
})
