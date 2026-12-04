import { type Database, openDb } from '@nanostores/sql'
import { type WasmDriver, wasmDriver } from '@nanostores/sql/wasm'
import {
  fatal,
  getEnvironment,
  showCrash,
  trackError,
  userId
} from '@slowreader/core'

import { deleteFiles } from '../lib/opfs.ts'
import type { FromWorker } from '../workers/db-worker.ts'
import { storage, storageError } from './check-storage.ts'
import { deleteTelegramDatabases } from './telegram.ts'

let worker: undefined | Worker
let current: undefined | WasmDriver

/**
 * Sign-out sets `slowreader:wipe` mark, other tabs reload by it to free
 * the files, and this tab deletes them under the database lock. The mark
 * is removed last, so a start after a closed tab finishes the work.
 */
export async function deleteLocalData(): Promise<void> {
  worker?.terminate()
  worker = undefined
  current = undefined
  let signal = AbortSignal.timeout(10_000)
  let step = 'Waiting for another tab'
  try {
    await Promise.race([
      navigator.locks.request('slowreader:database', { signal }, async () => {
        // Another tab deleted everything, and the new account can be here
        if (!storage['slowreader:wipe']) return
        step = 'Deleting files'
        await deleteFiles(signal)
        step = 'Deleting Telegram databases'
        await deleteTelegramDatabases()
        delete storage['slowreader:wipe']
      }),
      new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => {
          reject(new Error('Time limit', { cause: signal.reason }))
        })
      })
    ])
  } catch (e) {
    throw new Error(`${step}: ${String(e)}`, { cause: e })
  }
}

if (!storageError && storage['slowreader:wipe']) {
  try {
    await deleteLocalData()
  } catch (e) {
    fatal.set({ error: String(e), type: 'crash' })
  }
}

// The reload closes the database of this tab for the deletion in another one.
// The tab, which gave up the deletion, reloads after another tab finished it.
window.addEventListener('storage', event => {
  if (
    event.key === 'slowreader:wipe' &&
    (event.newValue || fatal.get()?.type === 'crash')
  ) {
    getEnvironment().restartApp()
  }
})

// Old code of a frozen tab or a rolled back deploy reads it to open the pool.
// Added on 2026-12-04, delete when that code is not used anymore.
// TODO: Remove when all user will migrate to new sahpool database
storage['slowreader:vfs'] = 'sahpool'

// Without it the browser can delete data on low disk space.
// Firefox shows a prompt, so we ask only when there is an account.
userId.subscribe(user => {
  if (user) void navigator.storage.persist()
})

export function createDatabase(): Database {
  worker = new Worker(new URL('../workers/db-worker.ts', import.meta.url), {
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
