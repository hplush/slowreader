// The database lives in the pool of the `opfs-sahpool` VFS, which is faster
// than `opfs` VFS in Firefox and works without the cross-origin isolation.
// Only one tab opens the database, workers of other tabs send their queries
// to it.

import { wasmWorker } from '@nanostores/sql/wasm-worker'
import type { SAHPoolUtil, Sqlite3Static } from '@sqlite.org/sqlite-wasm'

import {
  sendUncaughtErrors,
  type UncaughtMessage
} from '../lib/worker-errors.ts'

const DATABASE = 'slowreader.sqlite'

// The demo page can not write inside the pool without loading SQLite
const DEMO = 'demo.sqlite'

export type FromWorker =
  | { error: string; type: 'noDb' }
  | { error: unknown; type: 'crash' }
  | { type: 'demoImported' }
  | UncaughtMessage

function isBusyByClosingTab(error: DOMException): boolean {
  return (
    error.name === 'NoModificationAllowedError' ||
    error.name === 'InvalidStateError'
  )
}

function isStorageMissing(error: unknown): boolean {
  return (
    (error instanceof DOMException && !isBusyByClosingTab(error)) ||
    !globalThis.FileSystemFileHandle?.prototype.createSyncAccessHandle
  )
}

function send(message: FromWorker): void {
  postMessage(message)
}

function ignoreMissing(error: unknown): undefined {
  if (error instanceof DOMException && error.name === 'NotFoundError') {
    return undefined
  }
  throw error
}

async function importDemo(pool: SAHPoolUtil): Promise<void> {
  let root = await navigator.storage.getDirectory()
  let file = await root.getFileHandle(DEMO).catch(ignoreMissing)
  if (!file) return
  let reader = (await file.getFile()).stream().getReader()
  await pool.importDb(`/${DATABASE}`, async () => (await reader.read()).value)
  await root.removeEntry(DEMO)
}

// Migration old versions where we use OPFS VFS
// TODO: Remove when all user will migrate to new sahpool database
async function migrateOldOpfsIfNecessary(
  sqlite3: Sqlite3Static,
  pool: SAHPoolUtil
): Promise<void> {
  let root = await navigator.storage.getDirectory()
  let file = await root.getFileHandle(DATABASE).catch(ignoreMissing)
  if (!file) return
  if (!pool.getFileNames().includes(`/${DATABASE}`)) {
    if ('OpfsDb' in sqlite3.oo1) {
      let db = new sqlite3.oo1.OpfsDb(DATABASE, 'w')
      try {
        db.exec('SELECT COUNT(*) FROM sqlite_schema')
      } finally {
        db.close()
      }
    }
    let reader = (await file.getFile()).stream().getReader()
    await pool.importDb(`/${DATABASE}`, async () => (await reader.read()).value)
  }
  await root.removeEntry(`${DATABASE}-journal`).catch(ignoreMissing)
  await root.removeEntry(DATABASE)
}

// Not inlined, since SQLite types miss `forceReinitIfPreviouslyFailed`
let poolOptions = {
  // The driver opens the pool again, if the closed tab still holds the files.
  // Without it the next try gets the saved error of the first one.
  forceReinitIfPreviouslyFailed: true,
  // The pool keeps a file open for every slot: one for the database,
  // one for its journal, the rest for the temporary files of big queries
  initialCapacity: 6,
  // By default the failed opening deletes the pool with the database
  preserveOnInitFailure: true
}

sendUncaughtErrors()

wasmWorker(
  async sqlite3 => {
    let pool = await sqlite3.installOpfsSAHPoolVfs(poolOptions)
    await migrateOldOpfsIfNecessary(sqlite3, pool)
    if (self.name === 'demo') {
      await importDemo(pool)
      send({ type: 'demoImported' })
    }
    let db = new pool.OpfsSAHPoolDb(DATABASE)
    db.exec('PRAGMA locking_mode = EXCLUSIVE')
    return db
  },
  { shared: 'slowreader:database' }
).catch((error: unknown) => {
  if (isStorageMissing(error)) {
    send({ error: String(error), type: 'noDb' })
  } else {
    send({ error, type: 'crash' })
  }
})
