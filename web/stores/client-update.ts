import {
  busy,
  client,
  forgetLocalData,
  hasCloud,
  saveData
} from '@slowreader/core'
import { atom } from 'nanostores'

import type { MediaCacheName, ToServiceWorker } from '../workers/sw.ts'

// `undefined` when no service worker controls the page
export const clientUpdate = atom<
  | 'available'
  | 'checking'
  | 'latest'
  | 'offline'
  | 'unchecked'
  | 'updating'
  | undefined
>()

let registration: ServiceWorkerRegistration | undefined

async function findWaitingWorker(
  worker: ServiceWorkerRegistration
): Promise<null | ServiceWorker> {
  await worker.update()
  let installing = worker.installing
  if (installing) {
    await new Promise(resolve => {
      installing.addEventListener('statechange', resolve, { once: true })
    })
  }
  return worker.waiting
}

export async function checkClientUpdate(): Promise<void> {
  if (!registration || !clientUpdate.get()) return
  clientUpdate.set('checking')
  try {
    let waiting = await findWaitingWorker(registration)
    clientUpdate.set(waiting ? 'available' : 'latest')
  } catch {
    clientUpdate.set(registration.waiting ? 'available' : 'offline')
  }
}

export function isReloadHarmful(): boolean {
  let task = busy.get()
  return (
    !!document.activeElement?.matches(':read-write') ||
    [...document.querySelectorAll<HTMLMediaElement>('audio, video')].some(
      i => !i.paused && !i.ended && !i.muted
    ) ||
    (task && !!task.blocking)
  )
}

function isReloadUnwanted(): boolean {
  let logux = client.get()
  return (
    !document.hidden ||
    isReloadHarmful() ||
    (hasCloud.get() && !!logux && logux.state !== 'synchronized')
  )
}

function updateHiddenTabs(): void {
  let tabs = new BroadcastChannel('slowreader:update')
  let refused = false
  tabs.addEventListener('message', (event: MessageEvent<'ask' | 'refuse'>) => {
    if (event.data === 'refuse') {
      refused = true
    } else if (isReloadUnwanted()) {
      tabs.postMessage('refuse')
    }
  })
  setInterval(
    async () => {
      if (saveData.get()) return
      await checkClientUpdate()
      if (clientUpdate.get() !== 'available' || isReloadUnwanted()) return
      refused = false
      tabs.postMessage('ask')
      setTimeout(() => {
        if (!refused && !isReloadUnwanted()) void updateClient()
      }, 1000)
    },
    15 * 60 * 1000
  )
}

async function startClientUpdates(): Promise<void> {
  updateHiddenTabs()
  if (saveData.get()) {
    clientUpdate.set(registration?.waiting ? 'available' : 'unchecked')
  } else {
    clientUpdate.set('checking')
    await checkClientUpdate()
  }
}

export async function registerServiceWorker(): Promise<void> {
  try {
    registration = await navigator.serviceWorker.register('/sw.js')
  } catch {
    return
  }
  // The first service worker takes the page without new version
  let controlled = !!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (controlled) {
      location.reload()
    } else {
      controlled = true
      void startClientUpdates()
    }
  })
  if (controlled) await startClientUpdates()
}

export async function unregisterServiceWorkers(): Promise<void> {
  try {
    let registrations = await navigator.serviceWorker.getRegistrations()
    await Promise.all(registrations.map(i => i.unregister()))
  } catch {}
}

/**
 * The last resort on the fatal page: the next start takes every app file
 * from the server, whatever was wrong with the service worker or its cache.
 */
export async function forgetLocalDataAndAppFiles(): Promise<void> {
  await unregisterServiceWorkers()
  try {
    let names = await caches.keys()
    await Promise.all(
      names
        .filter(i => i !== ('slowreader-media' satisfies MediaCacheName))
        .map(i => caches.delete(i))
    )
  } catch {}
  await forgetLocalData()
}

export async function updateClient(): Promise<void> {
  if (!registration?.waiting) await checkClientUpdate()
  let waiting = registration?.waiting
  if (waiting) {
    clientUpdate.set('updating')
    // Browser ignores the message while the old worker loads any image
    // and does not retry after it. Every tab reloads on `controllerchange`.
    let skipWaiting = (): void => {
      waiting.postMessage('skipWaiting' satisfies ToServiceWorker)
    }
    skipWaiting()
    setInterval(skipWaiting, 1000)
  } else {
    location.reload()
  }
}
