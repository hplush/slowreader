import { PGlite } from '@electric-sql/pglite'
import { defineRelations } from 'drizzle-orm'
import type { MigrationConfig } from 'drizzle-orm/migrator'
import type { PgAsyncDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import { drizzle as pgliteDrizzle } from 'drizzle-orm/pglite'
import { migrate as pgliteMigrate } from 'drizzle-orm/pglite/migrator'
import { drizzle as postgresDrizzle } from 'drizzle-orm/postgres-js'
import { migrate as postgresMigrate } from 'drizzle-orm/postgres-js/migrator'
import { existsSync } from 'node:fs'
import { access, constants, mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import postgres from 'postgres'

import { config } from '../lib/config.ts'
import { convertPg18, inPgMigration } from './pg18.ts'
import * as schema from './schema.ts'
export * from './schema.ts'

export const PG_MAJOR = '19' // Change only with a converter for self-hosted

const MIGRATE_CONFIG: MigrationConfig = {
  migrationsFolder: join(import.meta.dirname, 'migrations')
}

let relations = defineRelations(schema)

if (config.db.startsWith('file://')) {
  let path = config.db.slice('file://'.length)
  await mkdir(path, { recursive: true })
  await access(path, constants.R_OK | constants.W_OK)
  let versionFile = join(path, 'PG_VERSION')
  let major = existsSync(versionFile)
    ? (await readFile(versionFile, 'utf8')).trim()
    : PG_MAJOR
  if (major === '18' || inPgMigration(path)) {
    await convertPg18(path)
  } else if (major !== PG_MAJOR) {
    throw new Error(
      `Database in ${path} is PostgreSQL ${major}, ` +
        `but this Slow Reader version works only with PostgreSQL ${PG_MAJOR}`
    )
  }
}

// Managed databases use own self-signed certificate, so its hostname
// does not matter: only the server with this certificate’s key can connect
let tls = config.dbCa
  ? { ssl: { ca: config.dbCa, checkServerIdentity: () => undefined } }
  : {}

// postgres.js ignores libpq’s `?host=/run/postgresql` for Unix socket
// and sends unknown query parameters to the database as settings
function connectPostgres(options: { max?: number } = {}): postgres.Sql {
  let url = new URL(config.db)
  let socket = url.searchParams.get('host') ?? undefined
  url.searchParams.delete('host')
  return postgres(url.href, { ...tls, ...options, host: socket })
}

export const dbDriver =
  config.db.startsWith('memory://') || config.db.startsWith('file://')
    ? new PGlite(config.db, { debug: config.debug ? 5 : undefined })
    : connectPostgres()

export const db: PgAsyncDatabase<PgQueryResultHKT, typeof relations> =
  dbDriver instanceof PGlite
    ? pgliteDrizzle({ client: dbDriver, relations })
    : postgresDrizzle({ client: dbDriver, relations })

export function closeDb(): Promise<void> {
  return dbDriver instanceof PGlite ? dbDriver.close() : dbDriver.end()
}

if (dbDriver instanceof PGlite) {
  await pgliteMigrate(pgliteDrizzle({ client: dbDriver }), MIGRATE_CONFIG)
} else {
  let migrator = connectPostgres({ max: 1 })
  await postgresMigrate(postgresDrizzle({ client: migrator }), MIGRATE_CONFIG)
  await migrator.end()
}
