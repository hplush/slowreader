// What apps around the web client have in common: they download feeds without
// the CORS limit and proxy, and play haptics.

import {
  createResponse,
  disableHaptics,
  fatal,
  fromBase64,
  type RequestMethod
} from '@slowreader/core'
import { atom } from 'nanostores'

import type {
  FromWrapper,
  HapticStep,
  ToWrapper,
  WrapperAnswer
} from './api.ts'

const HAPTICS = {
  close: [{ delay: 0, primitive: 'click', scale: 0.4 }],
  photo: [{ delay: 0, primitive: 'lowTick', scale: 0.4 }],
  reaction: [{ delay: 0, primitive: 'click', scale: 0.4 }],
  read: [{ delay: 0, primitive: 'click', scale: 1 }],
  refresh: [{ delay: 0, primitive: 'click', scale: 0.4 }],
  unread: [{ delay: 0, primitive: 'click', scale: 0.5 }]
} satisfies Record<string, HapticStep[]>

interface Connection {
  openLink(url: string, inApp: boolean): boolean
  post(message: ToWrapper): void
  wait(): Promise<void>
}

let connection: Connection | undefined
let answers = new Map<number, (answer: WrapperAnswer) => void>()
let lastId = 0

export function connectWrapper(next: Connection): void {
  connection = next
}

export function openLinkByWrapper(url: string, inApp: boolean): boolean {
  return connection?.openLink(url, inApp) ?? false
}

export function failWrapperRequests(error: string): void {
  for (let [id, answer] of answers) answer({ error, id, type: 'error' })
}

export function onWrapperMessage(
  message: FromWrapper,
  minBridge: number
): void {
  if (message.type === 'hello') {
    wrapperVersion.set(message.version)
    hasHaptics.set(
      Object.values(HAPTICS)
        .flat()
        .every(step => message.primitives.includes(step.primitive))
    )
    if (message.bridge < minBridge) fatal.set({ type: 'outdatedWrapper' })
  } else {
    answers.get(message.id)?.(message)
  }
}

export const wrapperRequest: RequestMethod = async (
  url,
  opts = {},
  direct = false
) => {
  if (direct) return fetch(url, opts)
  await connection?.wait()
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
      connection?.post({ id, type: 'abort' })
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
    connection?.post({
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
  connection?.post({ steps: HAPTICS[name], type: 'haptic' })
}
