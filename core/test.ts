import { openDb } from '@nanostores/sql'
import { nodeDriver } from '@nanostores/sql/node'
import { delay } from 'nanodelay'
import { atom, computed } from 'nanostores'

import type { Credentials } from './auth.ts'
import type {
  CachedMedia,
  Environment,
  Network,
  PasskeySignal,
  TelegramObject,
  TelegramRequest
} from './environment.ts'
import { TelegramError } from './errors.ts'
import { type RequestMethod, setRequestMethod } from './request.ts'
import {
  type BaseRoute,
  type HistoryChange,
  type PopupRoute,
  type RouteName,
  type Routes,
  stringifyPopups
} from './router.ts'

export let testSession: string | undefined

/**
 * Passkey signals, which the app sent to the passkey provider.
 */
export let testSignals: PasskeySignal[] = []

/**
 * Fake browser history: every opened route, where replace changes the last one.
 */
export let testHistory: BaseRoute[] = []

/**
 * OAuth sign in pages of services, which the app opened.
 */
export let testOAuthPages: string[] = []

export interface TestTelegram {
  /**
   * Answers of fake TDLib by request’s `@type`. `error` object rejects
   * the request like real TDLib.
   */
  answers: Record<
    string,
    | ((request: TelegramRequest) => Promise<TelegramObject> | TelegramObject)
    | TelegramObject
  >

  /**
   * Fake TDLib has no connection with Telegram, like on the plane.
   */
  connecting: boolean

  /**
   * Database names of deleted TDLib instances.
   */
  destroyed: string[]

  /**
   * Content of files, which fake TDLib “downloaded”, by file ID.
   */
  files: Record<number, Blob>

  /**
   * Every request, which the app sent to TDLib of any account.
   */
  requests: TelegramRequest[]

  /**
   * Database names of running TDLib instances.
   */
  running: Set<string>
}

/**
 * Fake TDLib, Telegram’s own library, like request mock for HTTP.
 */
export let testTelegram: TestTelegram

let telegramListeners = new Map<string, Set<(update: TelegramObject) => void>>()

/**
 * Send an update from fake TDLib, like new step of the sign in.
 * Without database name all accounts get it.
 */
export function sendTelegramUpdate(
  update: TelegramObject,
  name?: string
): void {
  for (let [database, listeners] of telegramListeners) {
    if (name && name !== database) continue
    for (let listener of listeners) listener(update)
  }
}

/**
 * Fake TDLib creator. Tests add it to the environment, when they need
 * Telegram: `startClient({ telegramCreator: testTelegramCreator })`.
 */
export const testTelegramCreator: NonNullable<
  Environment['telegramCreator']
> = ({ name }) => {
  let listeners = new Set<(update: TelegramObject) => void>()
  telegramListeners.set(name, listeners)
  return {
    close() {
      testTelegram.running.delete(name)
      return Promise.resolve()
    },
    destroy() {
      testTelegram.running.delete(name)
      testTelegram.destroyed.push(name)
      return Promise.resolve()
    },
    onUpdate(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    readFile(fileId, offset, count) {
      let file = testTelegram.files[fileId]
      return file
        ? Promise.resolve(file.slice(offset, offset + count))
        : Promise.reject(new Error(`No Telegram file ${fileId}`))
    },
    async send(request) {
      if (!testTelegram.running.has(name)) {
        for (let listener of listeners) {
          listener({
            '@type': 'updateConnectionState',
            'state': {
              '@type': testTelegram.connecting
                ? 'connectionStateConnecting'
                : 'connectionStateReady'
            }
          })
        }
      }
      testTelegram.running.add(name)
      testTelegram.requests.push(request)
      let answer = testTelegram.answers[request['@type']]
      if (!answer) {
        throw new Error(`No Telegram answer for ${request['@type']}`)
      }
      // Real TDLib never answers in the same tick
      await Promise.resolve()
      let object = await (typeof answer === 'function'
        ? answer(request)
        : answer)
      if (object['@type'] === 'error') {
        throw new TelegramError(Number(object.code), String(object.message))
      }
      return object
    }
  }
}

let testRoute = atom<BaseRoute | undefined>()

// The same listeners order as the web client with its computed router
let testRouter = computed(testRoute, route => route)

function toBaseRoute(route: {
  hash?: string
  params: object
  popups?: readonly PopupRoute[]
  route: RouteName
}): BaseRoute {
  let params: Record<string, string> = {}
  for (let [key, value] of Object.entries(route.params)) {
    if (typeof value === 'number') {
      params[key] = `${value}`
    } else if (typeof value === 'string') {
      params[key] = value
    }
  }
  return {
    hash: route.hash ?? stringifyPopups(route.popups ?? []),
    params,
    route: route.route
  } as BaseRoute
}

let testVisible = atom(true)

let testExitListeners = new Set<() => void>()

let testNetwork = atom<Network>({
  online: true,
  saveData: undefined,
  type: undefined
})

/**
 * Change network, like on enabling Save Data in the system or on moving
 * from Wi-Fi to cellular. The device is online, if `online` is not set.
 */
export function setTestNetwork(network: Partial<Network>): void {
  testNetwork.set({
    online: true,
    saveData: undefined,
    type: undefined,
    ...network
  })
}

/**
 * Show or hide the app, like on switching to another browser tab.
 */
export function setTestVisibility(visible: boolean): void {
  testVisible.set(visible)
}

let testClipboard: string | undefined

/**
 * Copy text to the clipboard. `undefined` denies access to it.
 */
export function setTestClipboard(text: string | undefined): void {
  testClipboard = text
}

/**
 * Close the app, like on closing the browser tab.
 */
export function exitTestApp(): void {
  for (let listener of testExitListeners) listener()
}

let warningTracking: undefined | unknown[]

export function setWarningTracking(tracking: undefined | unknown[]): void {
  warningTracking = tracking
}

export type TestRoute<Name extends RouteName = RouteName> = Name extends string
  ? {
      /**
       * Raw URL hash, like OAuth callback. It replaces `popups`.
       */
      hash?: string
      params: { [Param in keyof Routes[Name]]?: number | string }
      popups?: readonly PopupRoute[]
      route: Name
    }
  : never

/**
 * Opens the URL like user does by link, Back button, or in the address bar.
 */
export function openRoute(
  route: TestRoute | undefined,
  history: HistoryChange = 'push'
): void {
  let base = route && toBaseRoute(route)
  if (base) {
    if (history !== 'push') testHistory.pop()
    let previous = testHistory.at(-1)
    if (
      history !== 'back' ||
      JSON.stringify(previous) !== JSON.stringify(base)
    ) {
      testHistory.push(base)
    }
  }
  testRoute.set(base)
}

export function getTestEnvironment(): Environment {
  testVisible.set(true)
  setTestNetwork({})
  testExitListeners.clear()
  testSession = undefined
  testClipboard = undefined
  testSignals = []
  testHistory = []
  testOAuthPages = []
  testTelegram = {
    answers: {
      loadActiveStories: {
        '@type': 'error',
        'code': 404,
        'message': 'Not Found'
      }
    },
    connecting: false,
    destroyed: [],
    files: {},
    requests: [],
    running: new Set()
  }
  telegramListeners.clear()
  let persistentStore: Record<string, string> = {
    'slowreader:autoRefresh': 'never'
  }
  let savedKey: CryptoKey | undefined
  let media = new Map<string, { blob: Blob } & CachedMedia>()

  return {
    baseRouter: testRouter,
    cleanStorage() {
      for (let key in persistentStore) {
        delete persistentStore[key]
      }
      savedKey = undefined
      return Promise.resolve()
    },
    clipboard: {
      read() {
        return Promise.resolve(testClipboard)
      },
      readable: atom(true)
    },
    createPasskey() {
      return Promise.resolve(undefined)
    },
    databaseCreator() {
      return openDb(nodeDriver(':memory:'))
    },
    errorEvents: { addEventListener() {} },
    getPasskey() {
      return Promise.resolve(undefined)
    },
    getSession() {
      return testSession
    },
    loadEncryptionKey() {
      return Promise.resolve(savedKey)
    },
    locale: atom('en'),
    mediaCache: {
      clear() {
        media.clear()
        return Promise.resolve()
      },
      delete(urls) {
        for (let url of urls) media.delete(url)
        return Promise.resolve()
      },
      get(url) {
        return Promise.resolve(media.get(url)?.blob)
      },
      has(url) {
        return Promise.resolve(media.has(url))
      },
      keys() {
        return Promise.resolve([...media.keys()])
      },
      async put(url, response) {
        let blob = await response.blob()
        media.set(url, { blob, bytes: blob.size })
        return { bytes: blob.size }
      },
      size() {
        let total = 0
        for (let cached of media.values()) total += cached.bytes
        return Promise.resolve(total)
      }
    },
    oauthRedirect: 'http://127.0.0.1:2553/settings/accounts',
    onExit(listener) {
      testExitListeners.add(listener)
      return () => {
        testExitListeners.delete(listener)
      }
    },
    onNetwork(listener) {
      return testNetwork.subscribe(listener)
    },
    onVisibilityChange(listener) {
      return testVisible.subscribe(listener)
    },
    openOAuthPage(url) {
      testOAuthPages.push(url)
      return new Promise(() => {})
    },
    openRoute,
    passkeySupport: false,
    persistentEvents: { addEventListener() {}, removeEventListener() {} },
    persistentStore,
    restartApp() {},
    saveEncryptionKey(key) {
      savedKey = key
      return Promise.resolve()
    },
    saveFile() {},
    savePassword() {
      return Promise.resolve()
    },
    saveSession(session) {
      testSession = session
    },
    server: '127.0.0.1:2554',
    signalPasskeys(signal) {
      testSignals.push(signal)
    },
    translationLoader() {
      return Promise.resolve({})
    },
    async updateClient() {},
    warn(e) {
      if (warningTracking) {
        warningTracking.push(e)
      } else {
        throw e
      }
    }
  }
}

/**
 * Useful for visual tests and cases where need reproducible result.
 */
export function testCredentials(): Credentials {
  return {
    encryptionKey: new Uint8Array(32).fill(7),
    password:
      'PDn2M6eYaGPcG5eBC231rdJ8xJB34EryNVzP1xSjadrHbViwxHNeJ4CSEa5T18YhFT',
    userId: '2750177048377147'
  }
}

export interface RequestWaiter {
  (status: number, body?: null | string, contentType?: string): Promise<void>
  aborted?: true
}

export interface RequestMock {
  andFail(): void
  andRespond(
    status: number,
    body?: null | string,
    contentType?: string,
    headers?: Record<string, string>
  ): void
  andWait(): RequestWaiter
  sent(): RequestInit
}

interface RequestExpect {
  contentType: string
  error: boolean
  headers: Record<string, string>
  opts: RequestInit | undefined
  response: null | string
  status: number
  url: string
  wait: Promise<void>
  waiter: RequestWaiter | undefined
}

let requestExpects: RequestExpect[] = []

export class MockRequestError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MockRequestError'
  }
}

let fetchMock: RequestMethod = async (url, opts = {}) => {
  let expect = requestExpects.shift()
  if (!expect) {
    throw new MockRequestError(
      `Unexpected request ${url} ${JSON.stringify(opts)}`
    )
  } else if (expect.url !== url) {
    throw new MockRequestError(
      `Expected request ${expect.url} instead of ${url}`
    )
  }
  expect.opts = opts
  if (expect.error) {
    await delay(10)
    // Real `fetch()` throws `TypeError` on network problems
    throw new TypeError('Network Error')
  } else {
    let { promise, reject } = Promise.withResolvers()
    function abortCallback(): void {
      if (expect?.waiter) expect.waiter.aborted = true
      reject(new DOMException('', 'AbortError'))
    }

    opts.signal?.addEventListener('abort', abortCallback)
    if (opts.signal?.aborted) abortCallback()
    await Promise.race([expect.wait, promise])
    opts.signal?.removeEventListener('abort', abortCallback)

    let response = new Response(expect.response, {
      headers: { 'Content-Type': expect.contentType, ...expect.headers },
      status: expect.status
    })
    Object.defineProperty(response, 'url', { value: url })
    return response
  }
}

/**
 * Enable request mocking for tests to be used in `beforeEach()`.
 *
 * Use `checkAndRemoveRequestMock()` in `afterEach()`.
 */
export function mockRequest(): void {
  requestExpects = []
  setRequestMethod(fetchMock)
}

/**
 * Requests must come in the order of `expectRequest()` calls.
 */
export function expectRequest(url: string): RequestMock {
  let expect: RequestExpect = {
    contentType: 'text/html',
    error: false,
    headers: {},
    opts: undefined,
    response: '',
    status: 200,
    url,
    wait: Promise.resolve(),
    waiter: undefined
  }
  requestExpects.push(expect)
  return {
    /**
     * Generate network error on request
     */
    andFail() {
      expect.error = true
    },
    andRespond(status, body = '', contentType = 'text/html', headers = {}) {
      expect.contentType = contentType
      expect.headers = headers
      expect.status = status
      expect.response = body
    },
    /**
     * Returns a function that allows defining response later to test latency
     */
    andWait() {
      let { promise, resolve } = Promise.withResolvers<void>()
      expect.wait = promise
      expect.waiter = (status, body = '', contentType = 'text/html') => {
        expect.contentType = contentType
        expect.status = status
        expect.response = body
        resolve()
        return delay(10)
      }
      return expect.waiter
    },
    /**
     * Options of the sent request to check its body and headers
     */
    sent() {
      if (!expect.opts) throw new Error(`${url} was not requested`)
      return expect.opts
    }
  }
}

/**
 * Fail test if there is expected request which was not sent during test
 */
export function checkAndRemoveRequestMock(): void {
  setRequestMethod(fetch)
  if (requestExpects.length > 0) {
    throw new Error(
      'Test didn’t send requests: ' + requestExpects.map(i => i.url).join(', ')
    )
  }
}
