// The database lives in the pool of the `opfs-sahpool` VFS, which is faster
// than `opfs` VFS in Firefox and works without the cross-origin isolation.
// Only one tab opens the database, workers of other tabs send their queries
// to it.

import { wasmWorker } from '@nanostores/sql/wasm-worker'
import type { SAHPoolUtil } from '@sqlite.org/sqlite-wasm'

import { ignoreMissing, isBusyByClosingTab } from '../lib/opfs.ts'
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

function isStorageMissing(error: unknown): boolean {
  return (
    (error instanceof DOMException && !isBusyByClosingTab(error)) ||
    !globalThis.FileSystemFileHandle?.prototype.createSyncAccessHandle
  )
}

function send(message: FromWorker): void {
  postMessage(message)
}

async function importDemo(pool: SAHPoolUtil): Promise<void> {
  let root = await navigator.storage.getDirectory()
  let file = await root.getFileHandle(DEMO).catch(ignoreMissing)
  if (!file) return
  let reader = (await file.getFile()).stream().getReader()
  await pool.importDb(`/${DATABASE}`, async () => (await reader.read()).value)
  await root.removeEntry(DEMO)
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

// We use `opfs-sahpool`, but COOP/COEP headers make SQLite also start `opfs`
// and `opfs-wl` VFS in 2 extra workers. Disable them.
Object.assign(globalThis, {
  sqlite3ApiConfig: { disable: { vfs: { 'opfs': true, 'opfs-wl': true } } }
})

wasmWorker(
  async sqlite3 => {
    let pool = await sqlite3.installOpfsSAHPoolVfs(poolOptions)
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
