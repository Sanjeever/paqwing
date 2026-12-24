import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'

function freshDatabase(beforeMigration?: (db: DatabaseSync, file: string) => void) {
  const db = new DatabaseSync(':memory:')
  onTestFinished(() => db.close())
  const migrations = readdirSync('migrations')
    .filter(file => file.endsWith('.sql'))
    .sort()
  for (const file of migrations) {
    beforeMigration?.(db, file)
    db.exec('begin;' + readFileSync('migrations/' + file, 'utf8') + '\n;commit;')
  }
  return db
}

it('creates the rolling baseline schema and required indexes on a fresh database', () => {
  const db = freshDatabase()
  const tables = db
    .prepare("select name from sqlite_master where type='table' order by name")
    .all() as Array<{ name: string }>
  expect(tables.map(row => row.name)).toEqual(['parts', 'public_admissions', 'transfers'])

  const indexes = db
    .prepare(
      "select name from sqlite_master where type='index' and name not like 'sqlite_%' order by name"
    )
    .all() as Array<{ name: string }>
  expect(indexes.map(row => row.name)).toEqual([
    'parts_transfer_number',
    'public_admissions_day',
    'transfers_created',
    'transfers_expiration',
    'transfers_share_token_unique',
  ])
})

it('enforces unique share tokens and unique part numbers per transfer', () => {
  const db = freshDatabase()
  db.exec(`
    insert into transfers (id, file_name, size_bytes, state, share_token, retention_hours, created_at, expires_at)
      values ('t1', 'archive.zip', 1024, 'ready', 'token-a', 24, 1000, 2000);
  `)
  expect(() =>
    db.exec(`
      insert into transfers (id, file_name, size_bytes, state, share_token, retention_hours, created_at, expires_at)
        values ('t2', 'other.zip', 512, 'ready', 'token-a', 24, 1001, 2001);
    `)
  ).toThrow(/unique/i)

  db.exec(`
    insert into parts (transfer_id, part_number, etag, lease_until)
      values ('t1', 1, '"etag-1"', 5000);
  `)
  expect(() =>
    db.exec(`
      insert into parts (transfer_id, part_number, etag, lease_until)
        values ('t1', 1, '"etag-2"', 6000);
    `)
  ).toThrow(/unique/i)
})

it('supports newest-first active transfer queries and expiration sweeps', () => {
  const db = freshDatabase()
  db.exec(`
    insert into transfers (id, file_name, size_bytes, state, share_token, retention_hours, created_at, expires_at)
      values
        ('old', 'old.bin', 100, 'ready', 'token-old', 1, 1000, 1500),
        ('mid', 'mid.bin', 200, 'uploading', 'token-mid', 24, 2000, 5000),
        ('new', 'new.bin', 300, 'ready', 'token-new', 72, 3000, 9000);
    insert into public_admissions (transfer_id, day, size_bytes)
      values ('old', '2026-12-24', 100);
  `)

  const active = db
    .prepare(
      "select id from transfers where state in ('ready', 'uploading', 'completing') and expires_at > ? order by created_at desc"
    )
    .all(2000) as Array<{ id: string }>
  expect(active.map(row => row.id)).toEqual(['new', 'mid'])

  const expired = db
    .prepare('select id from transfers where expires_at <= ? order by expires_at limit 12')
    .all(2000) as Array<{ id: string }>
  expect(expired.map(row => row.id)).toEqual(['old'])
})
