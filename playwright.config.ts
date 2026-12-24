import { defineConfig } from '@playwright/test'
import { randomBytes, randomUUID } from 'node:crypto'

const fixtureKey = (process.env.PAQWING_TEST_KEY ??= randomBytes(32).toString('base64url'))
const directory = `.tmp/e2e-${randomUUID()}`

const servers = [
  { port: 8894, mode: 'key', key: fixtureKey, name: 'key' },
  { port: 8895, mode: 'public', key: 'disabled', name: 'public' },
  { port: 8896, mode: 'key', key: '', name: 'setup' },
]

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  outputDir: '.tmp/playwright-results',
  timeout: 45_000,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:8894',
    channel: process.env.PLAYWRIGHT_CHANNEL,
    locale: 'en-US',
    viewport: { width: 1280, height: 820 },
    trace: 'retain-on-failure',
  },
  webServer: servers.map(({ port, mode, key, name }) => {
    const state = `${directory}/${name}`
    const vars = [`--var PAQWING_AUTH_MODE:${mode}`, key ? `--var PAQWING_API_KEY:${key}` : '']
      .filter(Boolean)
      .join(' ')
    return {
      command: `pnpm exec wrangler d1 migrations apply DB --config wrangler.jsonc --local --persist-to ${state} && pnpm exec wrangler dev --config dist/server/wrangler.json --local --ip 127.0.0.1 --port ${port} --persist-to ${state} ${vars}`,
      url: `http://127.0.0.1:${port}/api/v1/auth`,
      timeout: 90_000,
      env: {
        WRANGLER_SEND_METRICS: 'false',
        WRANGLER_HIDE_BANNER: 'true',
        X_LOCAL_EXPLORER: 'true',
      },
    }
  }),
})
