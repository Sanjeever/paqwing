import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'

const path = new URL('../.dev.vars', import.meta.url)
try {
  const key = randomBytes(32).toString('base64url')
  writeFileSync(path, `PAQWING_API_KEY=${key}\n`, { flag: 'wx', mode: 0o600 })
  console.log('Created a local API key in .dev.vars.')
} catch (error) {
  if (error.code !== 'EEXIST') throw error
}
