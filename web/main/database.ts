import { type Database, openDb } from '@nanostores/sql'
import { type WasmDriver, wasmDriver } from '@nanostores/sql/wasm'
import { fatal, showCrash, trackError, userId } from '@slowreader/core'

import { storage, storageError } from './check-storage.ts'
import type { FromWorker } from './db-worker.ts'
import { deleteTelegramDatabases } from './telegram.ts'

// The opened database holds its files, so they are deleted on the next start
if (!storageError && storage['slowreader:wipe']) {
  // The tab with the database holds this lock, so the files are deleted after
  // other tabs closed the database and before the next sign-in opens it
  await navigator.locks.request('slowreader:database', async () => {
    let root = await navigator.storage.getDirectory()
    for await (let name of root.keys()) {
      await root.removeEntry(name, { recursive: true }).catch(() => {})
    }
  })
  await deleteTelegramDatabases()
  delete storage['slowreader:wipe']
}

// Old code of a frozen tab or a rolled back deploy reads it to open the pool.
// Added on 2026-12-04, delete when that code is not used anymore.
// TODO: Remove when all user will migrate to new sahpool database
storage['slowreader:vfs'] = 'sahpool'

let current: undefined | WasmDriver

// Without it the browser can delete data on low disk space.
// Firefox shows a prompt, so we ask only when there is an account.
userId.subscribe(user => {
  if (user) void navigator.storage.persist()
})

export function createDatabase(): Database {
  let worker = new Worker(new URL('./db-worker.ts', import.meta.url), {
    // Signal for the worker to import the file of the demo page
    name: storage['slowreader:importDemo'] ? 'demo' : '',
    type: 'module'
  })
  worker.addEventListener('message', ({ data }: MessageEvent<FromWorker>) => {
    if (data.type === 'noDb') {
      fatal.set({ error: data.error, type: 'noDb' })
    } else if (data.type === 'crash') {
      showCrash(data.error)
    } else if (data.type === 'demoImported') {
      delete storage['slowreader:importDemo']
    } else {
      trackError(data.error)
    }
  })
  current = wasmDriver(worker)
  return openDb(current)
}

/**
 * Database file as the browser keeps it, to attach it to a bug report.
 */
export async function dumpDatabase(): Promise<Blob> {
  if (!current) throw new Error('No database to dump')
  return new Blob([new Uint8Array(await current.export())], {
    type: 'application/x-sqlite3'
  })
}
