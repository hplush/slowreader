import { openDb } from '@nanostores/sql'
import { wasmDriver } from '@nanostores/sql/wasm'
import { wasmWorker } from '@nanostores/sql/wasm-worker'
import {
  type BaseRoute,
  clock,
  getEnvironment,
  nightLock,
  type Network,
  type RequestMethod,
  type RouteName,
  setLayoutType,
  setNightTaskRandom,
  setRequestMethod,
  router,
  setupEnvironment,
  solveNightTask,
  stringifyPopups
} from '@slowreader/core'
import { getTestEnvironment } from '@slowreader/core/test'
import { atom, effect } from 'nanostores'

import { mobileMedia, tabletMedia } from '../stores/media-queries.ts'

document.getElementById('storybook-root')?.classList.add('main')

// Stories never sync, so Logux and busy tasks would block every reload
window.addEventListener('beforeunload', event => {
  event.stopImmediatePropagation()
})

// A story is the only tab. With Web Locks, a reducer re-created after
// `cleanDatabase()` still sees the old reducer’s leader lock, leaves next
// actions to it as to another tab’s leader, and the menu can stay empty.
Object.defineProperty(navigator, 'locks', { value: undefined })

// Dates like “yesterday” or “Apr 13” must not depend on the day and hour
// of the screenshot, so the time starts at the scene’s clock and ticks
let RealDate = Date
let timeShift = new RealDate(2026, 0, 1, 12).getTime() - RealDate.now()
class StoryDate extends RealDate {
  static override now(): number {
    return RealDate.now() + timeShift
  }

  constructor(...args: unknown[]) {
    // @ts-expect-error Date has too many constructor signatures
    super(...(args.length > 0 ? args : [StoryDate.now()]))
  }
}
globalThis.Date = StoryDate as DateConstructor

if (!('share' in navigator)) {
  Object.defineProperty(navigator, 'share', { value: async () => {} })
}

// Random task breaks screenshot comparison
setNightTaskRandom(() => 0.5)

export const baseRouter = atom<BaseRoute>({
  hash: '',
  params: {},
  route: 'signUp'
})

export const locale = atom('en')

export function lockAtNight(): void {
  nightLock.set({ enabled: true, from: 23, to: 7 })
  clock.set(new Date(2026, 0, 1, 23, 30))
}

/**
 * Route change resets the task, so the answer waits for the story’s page.
 */
export function answerNightTaskWrong(route: RouteName): void {
  if (router.get().route === route) {
    solveNightTask('0')
    return
  }
  let unbind = router.listen(current => {
    if (current.route !== route) return
    unbind()
    solveNightTask('0')
  })
}

export const persistentStore = {
  'slowreader:autoplayVideos': 'never',
  'slowreader:autoRefresh': 'never'
}

export function setNetworkType(value: Network): void {
  network.set(value)
}

export function setMediaCacheSize(size: number): void {
  mediaCacheSize = size
}

export function setPasskeySupport(support: boolean): void {
  getEnvironment().passkeySupport = support
}

let mediaCacheSize = 0

let network = atom<Network>({ online: true, saveData: false, type: 'free' })

effect([mobileMedia, tabletMedia], (mobile, tablet) => {
  if (mobile) {
    setLayoutType('mobile')
  } else if (tablet) {
    setLayoutType('tablet')
  } else {
    setLayoutType('desktop')
  }
})

let dbWaiting = new Set<string>()
let dbLastMessage = 0

type DbMessage = {
  id?: number
  rows?: [number, unknown][]
  sub?: number
  type?: string
}

function trackDatabase(port: MessagePort): void {
  let post = port.postMessage.bind(port)
  port.postMessage = (message: DbMessage) => {
    dbLastMessage = performance.now()
    if (message.id !== undefined) dbWaiting.add(`id${message.id}`)
    if (message.type === 'sql:subscribe') dbWaiting.add(`sub${message.sub}`)
    post(message)
  }
  port.addEventListener('message', ({ data }: MessageEvent<DbMessage>) => {
    dbLastMessage = performance.now()
    if (data.id !== undefined) dbWaiting.delete(`id${data.id}`)
    if (data.sub !== undefined) dbWaiting.delete(`sub${data.sub}`)
    if (data.type === 'sql:updated') {
      for (let [sub] of data.rows ?? []) dbWaiting.delete(`sub${sub}`)
    }
  })
}

/**
 * Resolves when the database answered every query and stores stopped
 * sending new ones, so the screenshot will not catch half-loaded data.
 */
export async function databaseIdle(): Promise<void> {
  while (dbWaiting.size > 0 || performance.now() - dbLastMessage < 30) {
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}

let scene: Promise<void> | undefined

export function startScene(filling: Promise<void>): void {
  scene = filling
}

export function resetScene(): void {
  scene = undefined
}

export async function sceneReady(): Promise<void> {
  if (scene) await scene
  await databaseIdle()
}

let testEnvironment = getTestEnvironment()

setupEnvironment({
  ...testEnvironment,
  baseRouter,
  databaseCreator() {
    // SQLite deletes the config after the start
    Object.assign(globalThis, { sqlite3ApiConfig: { warn() {} } })
    let { port1, port2 } = new MessageChannel()
    trackDatabase(port1)
    void wasmWorker(sqlite3 => new sqlite3.oo1.DB(':memory:'), { port: port2 })
    return openDb(wasmDriver(port1))
  },
  dumpDatabase() {
    return Promise.resolve(new Blob(['SQLite format 3\0']))
  },
  errorEvents: window,
  getSession() {
    return undefined
  },
  locale,
  mediaCache: {
    ...testEnvironment.mediaCache,
    size() {
      return Promise.resolve(mediaCacheSize)
    }
  },
  onNetwork(listener) {
    return network.subscribe(listener)
  },
  openRoute(page) {
    baseRouter.set({ ...page, hash: stringifyPopups(page.popups) })
  },
  passkeySupport: true,
  persistentEvents: {
    addEventListener() {},
    removeEventListener() {}
  },
  persistentStore,
  restartApp() {
    console.log('App restarted')
  },
  saveSession() {},
  server: 'NO_SERVER',
  warn(e) {
    let warnings = document.getElementById('warnings')
    if (!warnings) {
      warnings = document.createElement('ul')
      warnings.id = 'warnings'
      document.getElementById('storybook-root')!.append(warnings)
    }
    let item = document.createElement('li')
    let message = e instanceof Error ? e.message : String(e)
    item.textContent = `Warning: ${message}`
    warnings.append(item)
  }
})

document.body.addEventListener('click', event => {
  let link = (event.target as Element).closest('a')
  if (
    link &&
    link.target !== '_blank' &&
    link.origin === location.origin &&
    link.rel !== 'external' &&
    link.target !== '_self'
  ) {
    event.preventDefault()
  }
})

export type PreparedResponse =
  | {
      body?: string
      contentType?: string
      status?: number
    }
  | { loading: true }

let preparedResponses: Record<string, PreparedResponse> = {}

let mockedRequest: RequestMethod = url => {
  let prepared = preparedResponses[url]
  if (prepared === undefined) prepared = preparedResponses['*']

  if (prepared === undefined) {
    return Promise.reject(new Error(`No mocked response for ${url}`))
  } else if ('loading' in prepared) {
    return new Promise(() => {})
  } else {
    let response = new Response(prepared.body ?? '', {
      headers: { 'Content-Type': prepared.contentType ?? 'text/plain' },
      status: prepared.status ?? 200
    })
    Object.defineProperty(response, 'url', { value: url })
    return Promise.resolve(response)
  }
}

export function prepareResponses(
  responses: [string, PreparedResponse | string][]
): void {
  preparedResponses = {}
  for (let [url, response] of responses) {
    if (typeof response === 'string') {
      preparedResponses[url] = {
        body: response,
        contentType: 'text/html',
        status: 200
      }
    } else {
      preparedResponses[url] = response
    }
  }
}

setRequestMethod(mockedRequest)

let originalFetch = window.fetch
window.fetch = (input, init) => {
  let url = input instanceof Request ? input.url : String(input)
  if (url.includes('NO_SERVER')) {
    return new Promise(() => {})
  }
  return originalFetch(input, init)
}

// Storybook has no permissions for the real clipboard
Object.defineProperty(navigator, 'clipboard', {
  configurable: true,
  value: { writeText: () => Promise.resolve() }
})
