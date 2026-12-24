import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { parseEnv } from 'node:util'

const reset = process.argv.includes('--reset')
const ifMissing = process.argv.includes('--if-missing')

if (reset || ifMissing) {
  if (process.env.PAQWING_STATE_DIR) {
    throw new Error(
      'For custom storage, run pnpm exec wrangler d1 migrations apply DB --local --persist-to <directory> and pnpm dev.'
    )
  }
  if (reset) {
    await rm('.wrangler/paqwing', { recursive: true, force: true })
    process.exit(0)
  }
  if (existsSync('.dev.vars')) {
    const env = parseEnv(await readFile('.dev.vars', 'utf8'))
    if (env.PAQWING_AUTH_MODE !== 'public' && !env.PAQWING_API_KEY) {
      throw new Error(
        'Restore PAQWING_API_KEY in .dev.vars or set PAQWING_AUTH_MODE=public before starting.'
      )
    }
    console.log('Using existing .dev.vars.')
    process.exit(0)
  }
}

try {
  const key = randomBytes(32).toString('base64url')
  await writeFile('.dev.vars', `PAQWING_API_KEY=${key}\n`, { flag: 'wx', mode: 0o600 })
  console.log('Created a local PAQWING_API_KEY in .dev.vars.')
} catch (error) {
  if (error.code !== 'EEXIST') throw error
}
