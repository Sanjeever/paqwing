import { defineConfig } from '@playwright/test'
import { randomBytes, randomUUID } from 'node:crypto'

const fixtureKey = (process.env.PAQWING_TEST_KEY ??= randomBytes(32).toString('base64url'))
const directory = `.tmp/e2e-${randomUUID()}`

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
    trace: 'retain-on-failure',
  },
  webServer: [
    { port: 8894, mode: 'key', key: fixtureKey },
    { port: 8895, mode: 'public', key: 'disabled' },
  ].map(({ port, mode, key }) => {
    const state = `${directory}/${mode}`
    return {
      command: `pnpm exec wrangler d1 migrations apply DB --config wrangler.jsonc --local --persist-to ${state} && pnpm exec wrangler dev --config dist/server/wrangler.json --local --ip 127.0.0.1 --port ${port} --persist-to ${state} --var PAQWING_AUTH_MODE:${mode} --var PAQWING_API_KEY:${key}`,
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
