import { PostgresStore, TestServer } from '@logux/server'
import { PgTable } from 'drizzle-orm/pg-core'

import { downloadProvidersIfMissed, loadProviders } from './aaguids/utils.ts'
import { db, dbDriver } from './db/index.ts'
import * as tables from './db/schema.ts'
import { config } from './lib/config.ts'
import { resetLimits } from './lib/limits.ts'
import { deviceDays, eventCounts } from './lib/metrics.ts'
import type { ClientData } from './lib/types.ts'
import authModule from './modules/auth.ts'
import eventsModule from './modules/events.ts'
import healthModule from './modules/health.ts'
import passkeysModule from './modules/passkeys.ts'
import refreshModule from './modules/refresh.ts'
import serverInfoModule from './modules/server-info.ts'
import sessionsModule from './modules/sessions.ts'
import syncModule from './modules/sync.ts'
import usersModule from './modules/users.ts'

export { FakeAuthenticator } from './test/authenticator.ts'

// Test file must call it in `after()`: opened database keeps the process
// alive for 10 seconds after the last test
export { closeDb } from './db/index.ts'

export { config } from './lib/config.ts'

// Cleaning would wipe the development database
if (config.env !== 'test') {
  throw new Error('Run tests with NODE_ENV=test, for instance, by pnpm bnt')
}

await downloadProvidersIfMissed()
await loadProviders()

let store = new PostgresStore(dbDriver)
await store.init()

export async function cleanSessions(): Promise<void> {
  await db.delete(tables.sessions)
}

export async function cleanAllTables(): Promise<void> {
  resetLimits()
  eventCounts.clear()
  for (let account of Object.values(deviceDays)) {
    account.new = 0
    account.returning = 0
  }
  await Promise.all([
    store.clean(),
    ...Object.values(tables).map(async table => {
      if (table instanceof PgTable && table !== tables.users) {
        await db.delete(table)
      }
    })
  ])
  await db.delete(tables.users)
}

export async function getServerLogIds(): Promise<string[]> {
  let sql = `SELECT "id" FROM "logux_log" ORDER BY "added"`
  let rows =
    'unsafe' in dbDriver
      ? await dbDriver.unsafe(sql)
      : (await dbDriver.query<{ id: string }>(sql)).rows
  return rows.map(row => String(row.id))
}

class DisposableTestServer
  extends TestServer<object, ClientData>
  implements AsyncDisposable
{
  async [Symbol.asyncDispose](): Promise<void> {
    await this.destroy()
  }
}

export function emptyTestServer(): DisposableTestServer {
  return new DisposableTestServer()
}

export function buildTestServer(
  opts: ConstructorParameters<typeof TestServer>[0] = {}
): DisposableTestServer {
  let server = new DisposableTestServer({ store, ...opts })
  authModule(server)
  healthModule(server)
  usersModule(server)
  passkeysModule(server)
  refreshModule(server)
  serverInfoModule(server)
  sessionsModule(server)
  syncModule(server)
  eventsModule(server, 'T'.repeat(32))
  return server
}
