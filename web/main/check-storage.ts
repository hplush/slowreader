// Private windows and blocked cookies take the storage away. The app checks it
// before the start, because SQLite waits for OPFS for seconds before failing.

import type { PersistentStore } from '@nanostores/persistent'
import { fatal } from '@slowreader/core'

function getLocalStorage(): Storage | undefined {
  try {
    // Firefox throws on blocked cookies and returns null on disabled storage
    return localStorage ?? undefined
  } catch {
    return undefined
  }
}

async function findStorageError(): Promise<string | undefined> {
  if (!getLocalStorage()) return 'No localStorage'
  try {
    await navigator.storage.getDirectory()
    return undefined
  } catch (e) {
    return String(e)
  }
}

export const storage: PersistentStore = getLocalStorage() ?? {}

export const storageError = await findStorageError()

if (storageError) fatal.set({ error: storageError, type: 'noDb' })
