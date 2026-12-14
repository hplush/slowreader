import { PGlite } from '@electric-sql/pglite'
import { ok } from 'node:assert/strict'
import { after, describe, test } from 'node:test'

import { PG_MAJOR } from '../db/index.ts'
import { closeDb } from './utils.ts'

after(closeDb)

describe('db', () => {
  test('pglite uses PostgreSQL version supported by the data folder', async () => {
    let pg = new PGlite()
    let result = await pg.query<{ server_version: string }>(
      'SHOW server_version'
    )
    await pg.close()
    ok(result.rows[0]!.server_version.startsWith(`${PG_MAJOR}.`))
  })
})
