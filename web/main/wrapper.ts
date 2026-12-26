// Android app around the web client: it downloads feeds without the CORS limit
// and proxy, and opens links in the default browser.

import {
  createResponse,
  disableHaptics,
  fatal,
  fromBase64,
  type RequestMethod,
  wrapperFailure,
  type WrapperFailureDetails,
  wrapperState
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
  refresh: [{ delay: 0, primitive: 'click', scale: 0.4 }],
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

function getSeconds(start: number): number {
  return Math.round((Date.now() - start) / 1000)
}

function report(details: WrapperFailureDetails): void {
  wrapperFailure.set({
    ...details,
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
  let start = Date.now()
  waiting = new Promise(resolve => {
    // The second try, because after the phone’s sleep the first timeout
    // could end before the page gets the answer
    let timeout = setTimeout(() => {
      post({ type: 'ping' })
      timeout = setTimeout(() => {
        report({
          connected: wrapperState.get() === 'connected',
          online: navigator.onLine,
          opened,
          pageSeconds: getSeconds(performance.timeOrigin),
          type: 'lost'
        })
        fatal.set({ error: describeLoss(), type: 'lostWrapper' })
      }, 5000)
    }, 5000)
    finishWaiting = () => {
      clearTimeout(timeout)
      waiting = undefined
      if (fatal.get()?.type === 'lostWrapper') {
        report({ type: 'found', waitSeconds: getSeconds(start) })
        fatal.set(undefined)
      }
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

let opened =
  location.search === '?reopen'
    ? 'reopen'
    : (
        performance.getEntriesByType(
          'navigation'
        ) as PerformanceNavigationTiming[]
      )[0]!.type

function saveLastUrl(): void {
  localStorage.setItem(LAST_URL, location.href.slice(location.origin.length))
}

export function detectWrapper(): void {
  if (!androidPackage) return
  if (opened === 'reopen') {
    pathRouter.open(localStorage.getItem(LAST_URL) ?? getURL('home'), true)
  }
  saveLastUrl()
  navigation.addEventListener('currententrychange', saveLastUrl)
  wrapperState.set('connecting')
  window.addEventListener('message', onConnect)
  void waitAnswer()
}

export const wrapperRequest: RequestMethod = async (
  url,
  opts = {},
  direct = false
) => {
  if (direct) return fetch(url, opts)
  await waitWrapper()
  let { signal } = opts
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    let id = ++lastId
    let head: Extract<WrapperAnswer, { type: 'head' }>
    let chunks: Uint8Array<ArrayBuffer>[] = []
    let timeout: ReturnType<typeof setTimeout>

    function finish(): void {
      answers.delete(id)
      clearTimeout(timeout)
      signal?.removeEventListener('abort', onAbort)
    }

    function cancel(reason: Error): void {
      finish()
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
        restartTimeout()
      } else if (answer.type === 'chunk') {
        chunks.push(fromBase64(answer.base64))
        restartTimeout()
      } else if (answer.type === 'end') {
        finish()
        Promise.resolve()
          .then(() => createResponse(new Blob(chunks), head))
          .then(resolve, reject)
      } else {
        finish()
        // The same error as fetch() has, so core will repeat the request
        reject(new TypeError(`${answer.error} ${url}`))
      }
    })
    signal?.addEventListener('abort', onAbort)
    restartTimeout()
    post({
      id,
      request: {
        headers: [
          ...new Headers(opts.headers),
          ['User-Agent', navigator.userAgent]
        ],
        method: opts.method ?? 'GET',
        type: 'fetch',
        url
      },
      type: 'fetch'
    })
  })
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
