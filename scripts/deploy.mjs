import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: { initial: { type: 'boolean' }, 'dry-run': { type: 'boolean' } },
})
const { PAQWING_API_KEY: suppliedKey, ...env } = process.env
const databaseId = env.PAQWING_D1_ID ?? ''
const authMode = env.PAQWING_AUTH_MODE ?? 'key'
const config = 'dist/server/wrangler.json'
const keyFile = '.wrangler/production-secrets.json'
const pnpm = env.npm_execpath

if (!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(databaseId)) {
  throw new Error('Set PAQWING_D1_ID to the production D1 database UUID.')
}
if (authMode !== 'key' && authMode !== 'public')
  throw new Error('PAQWING_AUTH_MODE must be key or public.')
if (!pnpm) throw new Error('Run this script using pnpm deploy or pnpm deploy:init.')

function command(args) {
  const executable = pnpm.endsWith('.exe') ? pnpm : process.execPath
  const parameters = executable === pnpm ? args : [pnpm, ...args]
  const result = spawnSync(executable, parameters, { env, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

function initialSecret() {
  mkdirSync('.wrangler', { recursive: true })
  try {
    const key = suppliedKey ?? randomBytes(32).toString('base64url')
    if (!/^[\w-]{32,256}$/.test(key))
      throw new Error('PAQWING_API_KEY must contain 32–256 URL-safe characters.')
    writeFileSync(keyFile, JSON.stringify({ PAQWING_API_KEY: key }) + '\n', {
      flag: 'wx',
      mode: 0o600,
    })
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    const saved = JSON.parse(readFileSync(keyFile, 'utf8')).PAQWING_API_KEY
    if (typeof saved !== 'string' || !/^[\w-]{32,256}$/.test(saved))
      throw new Error('The saved production key is invalid.')
    if (suppliedKey && suppliedKey !== saved)
      throw new Error('The supplied key differs from the saved deployment key.')
  }
  console.log(`The initial production key is stored in ${keyFile}.`)
  return ['--secrets-file', keyFile]
}

command(['build'])
const deploy = ['exec', 'wrangler', 'deploy', '--config', config]
if (values['dry-run']) command([...deploy, '--dry-run'])
else {
  const secret = values.initial && authMode === 'key' ? initialSecret() : []
  command(['exec', 'wrangler', 'd1', 'migrations', 'apply', 'DB', '--config', config, '--remote'])
  command([...deploy, ...secret])
}
