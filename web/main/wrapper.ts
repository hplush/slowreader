// Android app around the web client: it downloads feeds without the CORS limit
// and proxy, and opens links in the default browser.

import {
  createResponse,
  disableHaptics,
  fatal,
  fromBase64,
  type ReadHaptic,
  readHaptic,
  type RequestMethod,
  wrapperFailure,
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

const HAPTICS = {
  close: [{ delay: 0, primitive: 'click', scale: 0.4 }],
  photo: [{ delay: 0, primitive: 'lowTick', scale: 0.4 }],
  reaction: [{ delay: 0, primitive: 'click', scale: 0.4 }],
  read: [{ delay: 0, primitive: 'tick', scale: 0.6 }],
  unread: [{ delay: 0, primitive: 'lowTick', scale: 0.6 }]
} satisfies Record<string, HapticStep[]>

const READ_EXPERIMENTS: Record<
  ReadHaptic,
  Record<'read' | 'unread', HapticStep[]>
> = {
  hapticClick: {
    read: [{ delay: 0, primitive: 'click', scale: 1 }],
    unread: [{ delay: 0, primitive: 'click', scale: 0.5 }]
  },
  hapticDouble: {
    read: [
      { delay: 0, primitive: 'click', scale: 0.5 },
      { delay: 80, primitive: 'click', scale: 1 }
    ],
    unread: [
      { delay: 0, primitive: 'click', scale: 0.7 },
      { delay: 80, primitive: 'click', scale: 0.35 }
    ]
  },
  hapticSoftClick: {
    read: [{ delay: 0, primitive: 'click', scale: 0.7 }],
    unread: [{ delay: 0, primitive: 'click', scale: 0.35 }]
  },
  hapticStamp: {
    read: [
      { delay: 0, primitive: 'click', scale: 0.7 },
      { delay: 0, primitive: 'thud', scale: 0.5 }
    ],
    unread: [
      { delay: 0, primitive: 'quickRise', scale: 0.5 },
      { delay: 0, primitive: 'click', scale: 0.35 }
    ]
  }
}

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

export function detectWrapper(): void {
  if (!androidPackage) return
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
        resolve(createResponse(new Blob(chunks), head))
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
        headers: [...new Headers(opts.headers)],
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
  let experiment = readHaptic.get()
  let haptics = {
    ...HAPTICS,
    ...(experiment ? READ_EXPERIMENTS[experiment] : {})
  }
  post({ steps: haptics[name], type: 'haptic' })
}

function getIntent(path: string): string {
  return `intent://${path}#Intent;scheme=slowreader;package=${androidPackage};end`
}

export function toWrapperIntent(url: string): string {
  return getIntent(`open?url=${encodeURIComponent(url)}`)
}

export const changeServerUrl = getIntent('server')

export const serverDomain = atom(location.host)
