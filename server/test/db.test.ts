import { PGlite } from '@electric-sql/pglite'
import { equal } from 'node:assert/strict'
import { after, describe, test } from 'node:test'

import { PG_MAJOR } from '../db/index.ts'
import { closeDb } from './utils.ts'

after(closeDb)

describe('db', () => {
  test('reminds to write a database converter for new PostgreSQL', async () => {
    let pg = new PGlite()
    let result = await pg.query<{ server_version: string }>(
      'SHOW server_version'
    )
    await pg.close()
    let major = result.rows[0]!.server_version.split('.')[0]
    equal(
      major,
      PG_MAJOR,
      `pglite moved to PostgreSQL ${major}, which can’t open self-hosted ` +
        `databases of PostgreSQL ${PG_MAJOR}. Write a converter like ` +
        'server/db/pg18.ts from Git history before changing PG_MAJOR'
    )
  })
})
