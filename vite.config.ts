import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const databaseId = process.env.PAQWING_D1_ID
const authMode = process.env.PAQWING_AUTH_MODE || 'key'

export default defineConfig({
  plugins: [
    cloudflare({
      config: databaseId
        ? current => {
            const database = current.d1_databases.find(binding => binding.binding === 'DB')
            if (!database) throw new Error('PaqWing requires its DB binding.')
            database.database_id = databaseId
            current.vars.PAQWING_AUTH_MODE = authMode
            if (authMode === 'key') current.secrets = { required: ['PAQWING_API_KEY'] }
          }
        : undefined,
      viteEnvironment: { name: 'ssr' },
      persistState: { path: '.wrangler/paqwing' },
    }),
    tanstackStart(),
    react(),
    tailwindcss(),
  ],
})
