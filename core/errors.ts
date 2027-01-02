import { LoguxUndoError } from '@logux/client'
import { atom, computed, type ReadableAtom } from 'nanostores'

import { getEnvironment, onEnvironment } from './environment.ts'
import { currentTime } from './lib/date.ts'
import { commonMessages } from './messages/index.ts'

export const fatalReasons = [
  'brokenDatabase',
  'crash',
  'lostWrapper',
  'noDb',
  'notFound',
  'outdated',
  'outdatedWrapper',
  'rejected'
] as const

export type Fatal =
  | { error: string | undefined; type: 'brokenDatabase' | 'noDb' }
  | { error: string; type: 'crash' | 'lostWrapper' | 'rejected' }
  | {
      type: Exclude<
        (typeof fatalReasons)[number],
        'brokenDatabase' | 'crash' | 'lostWrapper' | 'noDb' | 'rejected'
      >
    }

/**
 * Show error page instead of app.
 */
export const fatal = atom<Fatal | undefined>()

interface TrackedError {
  count: number
  short: string
  stack: string
  time: number
}

export const trackedErrors = atom<TrackedError[]>([])

function addCount(text: string, count: number): string {
  return count > 1 ? text.replace(/$/m, ` (×${count})`) : text
}

export const lastErrors = computed(trackedErrors, list => {
  if (list.length === 0) return undefined
  return list.map(i => addCount(i.stack, i.count)).join('\n\n')
})

export function warn(error: unknown): void {
  trackError(error)
  getEnvironment().warn(error)
}

/**
 * Show error page on unexpected error, which broke the UI. It keeps
 * the first reason, since the next errors could be caused by it.
 */
export function showCrash(error: unknown): void {
  let before = summarizeLastErrors()
  warn(error)
  if (!fatal.get()) {
    fatal.set({
      error: withStack(error) + (before ? `\n\nErrors before:\n${before}` : ''),
      type: 'crash'
    })
  }
}

function withStack(error: unknown): string {
  let text = String(error)
  if (!(error instanceof Error) || !error.stack) return text
  // Firefox and Safari do not put the message into the stack
  return error.stack.startsWith(text) ? error.stack : `${text}\n${error.stack}`
}

/**
 * Last errors to explain the fatal error with no reason of its own
 * or with a reason, which is only their result.
 */
export function summarizeLastErrors(): string | undefined {
  let list = trackedErrors.get()
  if (list.length === 0) return undefined
  return list
    .slice(-5)
    .map(i => addCount(i.short, i.count))
    .join('\n')
}

export function trackError(error: unknown): void {
  let time = currentTime()
  let stack = withStack(error)
  let count = 1
  let other = trackedErrors.get().filter(i => {
    if (i.time <= time - 10 * 60 * 1000) return false
    if (i.stack !== stack) return true
    count += i.count
    return false
  })
  other.push({ count, short: String(error), stack, time })
  trackedErrors.set(other)
}

export function getIssueURL(title: string, debug: string): string {
  let body =
    '```\n' + debug + '\n```\n\n> What was your step before the error?\n\n'
  return (
    'https://github.com/hplush/slowreader/issues/new?' +
    new URLSearchParams({ body, title }).toString()
  )
}

/**
 * Errors to render in client UI.
 *
 * Validation errors from server, failing server or network error.
 */
export class UserFacingError<Key extends string = string> extends Error {
  static is(thrown: unknown, code?: string): thrown is UserFacingError {
    return (
      thrown instanceof UserFacingError &&
      (code === undefined || thrown.code === code)
    )
  }

  code: string
  i18n: ReadableAtom<string>
  constructor(serverText: string)
  constructor(
    messages: ReadableAtom<Record<NoInfer<Key>, string>>,
    key: Key,
    opts?: ErrorOptions
  )
  constructor(
    source: ReadableAtom<Record<Key, string>> | string,
    key?: Key,
    opts?: ErrorOptions
  ) {
    let i18n =
      typeof source === 'string'
        ? atom(source)
        : computed(source, messages => messages[key!])
    super(i18n.get(), opts)
    this.name = 'UserFacingError'
    this.code = typeof source === 'string' ? source : key!
    this.i18n = i18n
  }
}

/**
 * Syntax error during parsing XML/JSON document.
 */
export class ParseError extends Error {
  input: string | undefined
  constructor(message: string, input?: string) {
    super(message)
    this.name = 'ParseError'
    this.input = input
  }
}

/**
 * `fetch()` hides the reason in `cause`: it always has `fetch failed` message.
 * Take the deepest reason to have `ECONNREFUSED` or `ENOTFOUND` in the logs.
 */
function getReason(error: Error): string {
  let reason = error.message
  let cause = error.cause
  while (cause instanceof Error) {
    reason = cause.message
    cause = cause.cause
  }
  return reason
}

/**
 * fetch() was not able to make a network request.
 */
export class NetworkError extends Error {
  static is(thrown: unknown): thrown is NetworkError {
    return thrown instanceof Error && thrown.name === 'NetworkError'
  }

  declare name: 'NetworkError'

  constructor(cause: Error) {
    super(getReason(cause), { cause })
    this.name = 'NetworkError'
  }
}

export async function detectNetworkError<Result>(
  cb: () => Promise<Result>
): Promise<Awaited<Result>> {
  try {
    return await cb()
  } catch (e) {
    if (
      (e instanceof Error && e.name === 'TimeoutError') ||
      e instanceof TypeError
    ) {
      throw new NetworkError(e)
    } else {
      throw e
    }
  }
}

/**
 * Internal errors for non-200 HTTP response.
 */
export class HTTPStatusError extends Error {
  static is(
    thrown: unknown,
    statuses?: number[] | RegExp
  ): thrown is HTTPStatusError {
    if (
      !(thrown instanceof Error) ||
      thrown.name !== 'HTTPStatusError' ||
      !('status' in thrown) ||
      typeof thrown.status !== 'number'
    ) {
      return false
    }
    let status = thrown.status
    if (!statuses) {
      return true
    } else if (Array.isArray(statuses)) {
      return statuses.includes(status)
    } else {
      return statuses.test(String(status))
    }
  }

  headers: Headers
  response: string
  status: number
  url: string
  constructor(status: number, url: string, response: string, headers: Headers) {
    super(`${status} ${url}`)
    this.status = status
    this.url = url
    this.response = response
    this.headers = headers
    this.name = 'HTTPStatusError'
  }
}

/**
 * `error` object from TDLib, Telegram’s own library.
 */
export class TelegramError extends Error {
  static is(thrown: unknown): thrown is TelegramError {
    return thrown instanceof Error && thrown.name === 'TelegramError'
  }

  code: number
  constructor(code: number, message: string) {
    super(message)
    this.code = code
    this.name = 'TelegramError'
  }
}

/**
 * Object was not found, so UI renders 404 popup or page.
 */
export class NotFoundError extends Error {
  static is(thrown: unknown): thrown is NotFoundError {
    return thrown instanceof Error && thrown.name === 'NotFoundError'
  }

  constructor(options?: ErrorOptions) {
    super('Not found', options)
    this.name = 'NotFoundError'
  }
}

export function isNoDomainError(error: unknown): boolean {
  return HTTPStatusError.is(error)
    ? error.status === 400 && error.response.includes('ENOTFOUND')
    : error instanceof Error && error.message.includes('ENOTFOUND')
}

type PopularErrors = 202 | 400 | 401 | 403 | 404 | 451

export function errorToMessage(error: unknown): ReadableAtom<string> {
  if (UserFacingError.is(error) && error.message) return error.i18n
  return computed(commonMessages, messages => {
    if (!(error instanceof Error)) {
      return String(error)
    } else if (isNoDomainError(error)) {
      return messages.domainError
    } else if (HTTPStatusError.is(error)) {
      if (
        error.response.length > 2 &&
        error.response.length < 100 &&
        !error.response.includes('<html') &&
        !error.response.startsWith('{')
      ) {
        return error.response.replace(/^\w/, letter => letter.toUpperCase())
      } else if (error.status >= 500 && error.status <= 599) {
        return messages.error5xx
      } else {
        let key = `error${error.status as PopularErrors}` as const
        if (key in messages) {
          return messages[key]
        } else {
          return messages.errorOther({ status: error.status })
        }
      }
    } else if (error instanceof ParseError) {
      return messages.parseError
    } else if (NetworkError.is(error)) {
      return messages.networkError
    } else if (error.name === 'QuotaExceededError') {
      return messages.quotaError
    } else {
      return error.message || messages.unknownError
    }
  })
}

/**
 * Network or other server failed, so the app can’t fix it.
 */
export function isRemoteError(error: unknown): boolean {
  return (
    NetworkError.is(error) ||
    HTTPStatusError.is(error) ||
    TelegramError.is(error) ||
    error instanceof ParseError ||
    (error instanceof Error && error.name === 'AbortError')
  )
}

/**
 * Throw it from user’s action instead of silent `return` on the state, which
 * is possible only because of a bug. It opens the crash page.
 */
export class UnexpectedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UnexpectedError'
  }
}

/* node:coverage disable */
export function isNotFoundError(
  error: unknown
): error is LoguxUndoError | NotFoundError {
  return NotFoundError.is(error) || LoguxUndoError.is(error, 'notFound')
}
/* node:coverage enable */

/**
 * Other errors could be from background tasks, like lost network. They should
 * not stop the reading, or close the app again after every reload.
 */
function trackUncaught(error: unknown): void {
  if (error instanceof UnexpectedError) {
    showCrash(error)
  } else {
    trackError(error)
  }
}

onEnvironment(({ baseRouter, errorEvents }) => {
  trackedErrors.set([])
  errorEvents.addEventListener('error', event => {
    if (event.message?.startsWith('ResizeObserver loop')) {
      // Layout is correct, browser only moved notifications to the next frame
      event.preventDefault?.()
    } else {
      trackUncaught(event.error ?? event.message)
    }
  })
  errorEvents.addEventListener('unhandledrejection', event => {
    trackUncaught(event.reason)
    if (isNotFoundError(event.reason)) {
      fatal.set({ type: 'notFound' })
    }

    // The not found error was about the previous page
    let unbindRouter = baseRouter.listen(() => {
      if (fatal.get()?.type === 'notFound') fatal.set(undefined)
      unbindRouter()
    })
  })
})
