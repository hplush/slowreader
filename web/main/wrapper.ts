// Android app around the web client: it downloads feeds without the CORS limit
// and proxy, and opens links in the default browser.

import {
  createResponse,
  disableHaptics,
  experimentChoices,
  fatal,
  fromBase64,
  type RequestMethod,
  wrapperFailure,
  wrapperState,
  wrapperTrace
} from '@slowreader/core'
import { atom } from 'nanostores'

import {
  BRIDGE,
  type FromWrapper,
  type HapticStep,
  MIN_BRIDGE,
  type ToWrapper,
  type WrapperAnswer
} from '../../android/api.ts'
import { getURL, pathRouter } from '../stores/url-router.ts'

const LAST_URL = 'slowreader:wrapper-url'

const HAPTICS = {
  close: [{ delay: 0, primitive: 'click', scale: 0.4 }],
  photo: [{ delay: 0, primitive: 'lowTick', scale: 0.4 }],
  reaction: [{ delay: 0, primitive: 'click', scale: 0.4 }],
  read: [{ delay: 0, primitive: 'click', scale: 1 }],
  unread: [{ delay: 0, primitive: 'click', scale: 0.5 }]
} satisfies Record<string, HapticStep[]>

let port: MessagePort | undefined
let answers = new Map<number, (answer: WrapperAnswer) => void>()
let lastId = 0

let waiting: Promise<void> | undefined
let finishWaiting: (() => void) | undefined
let lastStop: string | undefined

function post(message: ToWrapper): void {
  port?.postMessage(JSON.stringify(message))
}

function report(
  failure: { reason: string; type: 'restarted' } | { type: 'lost' }
): void {
  wrapperFailure.set({
    ...failure,
    time: new Date().toISOString(),
    visible: document.visibilityState === 'visible'
  })
}

function describeLoss(): string {
  let lines = [
    wrapperState.get() === 'connected'
      ? 'Android app stopped answering'
      : 'Android app never connected',
    `Time: ${new Date().toISOString()}`,
    `Page: ${document.visibilityState}`
  ]
  if (lastStop) lines.push(`Last stop: ${lastStop}`)
  return lines.join('\n')
}

function waitAnswer(): Promise<void> {
  waiting = new Promise(resolve => {
    // The second try, because after the phone’s sleep the first timeout
    // could end before the page gets the answer
    let timeout = setTimeout(() => {
      post({ type: 'ping' })
      timeout = setTimeout(() => {
        report({ type: 'lost' })
        fatal.set({ error: describeLoss(), type: 'lostWrapper' })
      }, 5000)
    }, 5000)
    finishWaiting = () => {
      clearTimeout(timeout)
      waiting = undefined
      if (fatal.get()?.type === 'lostWrapper') fatal.set(undefined)
      resolve()
    }
  })
  return waiting
}

// Android can stop the wrapper in background and browser does not tell about it
function waitWrapper(): Promise<void> {
  if (waiting) return waiting
  post({ type: 'ping' })
  return waitAnswer()
}

function onMessage(message: FromWrapper): void {
  if (message.type === 'hello') {
    for (let [id, answer] of answers) {
      answer({ error: 'Slow Reader app was restarted', id, type: 'error' })
    }
    finishWaiting?.()
    wrapperState.set('connected')
    wrapperVersion.set(message.version)
    hasHaptics.set(
      Object.values(HAPTICS)
        .flat()
        .every(step => message.primitives.includes(step.primitive))
    )
    if (message.bridge < MIN_BRIDGE) fatal.set({ type: 'outdatedWrapper' })
  } else if (message.type === 'pong') {
    finishWaiting?.()
  } else if (message.type === 'stopped') {
    lastStop = message.reason
    report({ reason: message.reason, type: 'restarted' })
  } else {
    answers.get(message.id)?.(message)
  }
}

function onConnect(event: MessageEvent): void {
  let site = `android-app://${location.hostname}`
  if (event.origin !== site && !event.origin.startsWith(`${site}/`)) return
  port = event.ports[0]!
  port.addEventListener('message', (e: MessageEvent<string>) => {
    onMessage(JSON.parse(e.data) as FromWrapper)
  })
  port.start()
  post({ bridge: BRIDGE, type: 'hello' })
}

function findPackage(): string | undefined {
  try {
    let name = document.referrer.match(
      /^android-app:\/\/(app\.slowreader(?:\.(?:beta|debug))?)\//
    )?.[1]
    // Sign-in on another site replaces the referrer
    if (name) sessionStorage.setItem('slowreader:wrapper', name)
    return sessionStorage.getItem('slowreader:wrapper') ?? undefined
  } catch {
    // Blocked storage has own error page
    return undefined
  }
}

let androidPackage = findPackage()

function saveLastUrl(): void {
  localStorage.setItem(LAST_URL, location.href.slice(location.origin.length))
}

export function detectWrapper(): void {
  if (!androidPackage) return
  if (location.search === '?reopen') {
    pathRouter.open(localStorage.getItem(LAST_URL) ?? getURL('home'), true)
  }
  saveLastUrl()
  navigation.addEventListener('currententrychange', saveLastUrl)
  wrapperState.set('connecting')
  window.addEventListener('message', onConnect)
  void waitAnswer()
}

let running = new Map<number, string>()
let siteDone = new Map<string, number>()

function traceRequest(
  id: number,
  url: string
): {
  chunk(size: number): void
  finish(result: string): void
  head(): void
} {
  let start = Date.now()
  let site = new URL(url).hostname.split('.').slice(-2).join('.')
  let bytes = 0
  let browser: string | undefined
  let head: number | undefined
  let pong: number | undefined
  running.set(id, site)

  function save(result: string): void {
    wrapperTrace.set({
      active: running.size,
      browser,
      bytes,
      head,
      ms: Date.now() - start,
      network: navigator.connection?.type,
      oneByOne: experimentChoices.get().oneByOne ?? false,
      pong,
      result,
      siteActive: [...running.values()].filter(i => i === site).length,
      siteDone: siteDone.get(site) ?? 0,
      time: new Date(start).toISOString(),
      url,
      visible: document.visibilityState === 'visible'
    })
  }

  async function probe(): Promise<void> {
    let asked = Date.now()
    await Promise.all([
      waitWrapper().then(() => {
        pong = Date.now() - asked
      }),
      fetch(url.replace(/^http:/, 'https:'), {
        cache: 'no-store',
        credentials: 'omit',
        mode: 'no-cors',
        signal: AbortSignal.timeout(15000)
      }).then(
        () => {
          browser = `loaded in ${Date.now() - asked} ms`
        },
        (e: unknown) => {
          browser = `${String(e)} in ${Date.now() - asked} ms`
        }
      )
    ])
    if (running.has(id)) save('still waiting')
  }

  let slow = setTimeout(() => {
    if (experimentChoices.get().requests) void probe()
  }, 10000)

  return {
    chunk(size) {
      bytes += size
    },
    finish(result) {
      clearTimeout(slow)
      if (result !== 'done' || Date.now() - start > 10000) save(result)
      running.delete(id)
      if (result === 'done') siteDone.set(site, (siteDone.get(site) ?? 0) + 1)
    },
    head() {
      head = Date.now() - start
    }
  }
}

async function download(
  url: string,
  opts: RequestInit = {}
): Promise<Response> {
  await waitWrapper()
  let { signal } = opts
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    let id = ++lastId
    let head: Extract<WrapperAnswer, { type: 'head' }>
    let chunks: Uint8Array<ArrayBuffer>[] = []
    let timeout: ReturnType<typeof setTimeout>
    let trace = traceRequest(id, url)

    function finish(result: string): void {
      trace.finish(result)
      answers.delete(id)
      clearTimeout(timeout)
      signal?.removeEventListener('abort', onAbort)
    }

    function cancel(reason: Error): void {
      finish(String(reason))
      post({ id, type: 'abort' })
      reject(reason)
    }

    function onAbort(): void {
      cancel(signal!.reason as Error)
    }

    function restartTimeout(): void {
      clearTimeout(timeout)
      timeout = setTimeout(() => {
        cancel(new DOMException(`No answer from ${url}`, 'TimeoutError'))
      }, 35000)
    }

    answers.set(id, answer => {
      if (answer.type === 'head') {
        head = answer
        trace.head()
        restartTimeout()
      } else if (answer.type === 'chunk') {
        let bytes = fromBase64(answer.base64)
        chunks.push(bytes)
        trace.chunk(bytes.length)
        restartTimeout()
      } else if (answer.type === 'end') {
        finish('done')
        Promise.resolve()
          .then(() => createResponse(new Blob(chunks), head))
          .then(resolve, reject)
      } else {
        finish(answer.error)
        // The same error as fetch() has, so core will repeat the request
        reject(new TypeError(`${answer.error} ${url}`))
      }
    })
    signal?.addEventListener('abort', onAbort)
    restartTimeout()
    post({
      id,
      request: {
        headers: [...new Headers(opts.headers)],
        method: opts.method ?? 'GET',
        type: 'fetch',
        url
      },
      type: 'fetch'
    })
  })
}

let lastDownload = Promise.resolve()
let silentUntil = 0

function downloadOneByOne(url: string, opts?: RequestInit): Promise<Response> {
  let result = lastDownload.then(() => {
    if (Date.now() < silentUntil) {
      throw new TypeError(`LiveJournal did not answer a minute ago ${url}`)
    }
    return download(url, opts)
  })
  lastDownload = result.then(
    () => new Promise<void>(resolve => setTimeout(resolve, 1000)),
    (e: unknown) => {
      if (/No answer|TIMED_OUT/.test(String(e))) {
        silentUntil = Date.now() + 60000
      }
    }
  )
  return result
}

export const wrapperRequest: RequestMethod = (
  url,
  opts = {},
  direct = false
) => {
  if (direct) return fetch(url, opts)
  if (
    experimentChoices.get().oneByOne &&
    new URL(url).hostname.endsWith('.livejournal.com')
  ) {
    return downloadOneByOne(url, opts)
  }
  return download(url, opts)
}

export const wrapperVersion = atom<string | undefined>()

export const hasHaptics = atom(false)

export function playHaptic(name: keyof typeof HAPTICS): void {
  if (!hasHaptics.get() || disableHaptics.get()) return
  post({ steps: HAPTICS[name], type: 'haptic' })
}

function getIntent(path: string): string {
  return `intent://${path}#Intent;scheme=slowreader;package=${androidPackage};end`
}

export function toWrapperIntent(url: string): string {
  return getIntent(`open?url=${encodeURIComponent(url)}`)
}

export const changeServerUrl = getIntent('server')

export const reopenUrl = getIntent('reopen')

/**
 * Accounts page uses it to open the sign-in page of the service in this tab.
 * Without the message the wrapper would close that page, when user returns
 * from a password manager by the home screen.
 */
export function leaveToAnotherSite(url: string): void {
  post({ type: 'leave' })
  location.assign(url)
}

export const serverDomain = atom(location.host)
