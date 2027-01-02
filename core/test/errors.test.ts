import { LoguxUndoError } from '@logux/client'
import { deepEqual, equal } from 'node:assert/strict'
import { afterEach, describe, test } from 'node:test'

import {
  errorToMessage,
  fatal,
  getIssueURL,
  HTTPStatusError,
  lastErrors,
  NetworkError,
  NotFoundError,
  showCrash,
  summarizeLastErrors,
  TelegramError,
  trackError,
  UnexpectedError,
  UserFacingError,
  warn
} from '../errors.ts'
import { currentTime, setCurrentTime } from '../lib/date.ts'
import { commonMessages } from '../messages/index.ts'
import { reportDatabaseError } from '../schema.ts'
import {
  cleanClient,
  expectWarning,
  openRoute,
  setTestTranslation,
  startClient
} from './utils.ts'

describe('errors', () => {
  afterEach(async () => {
    await cleanClient()
  })

  function listenErrors(): Record<
    'error' | 'unhandledrejection',
    (event: {
      error?: unknown
      message?: string
      preventDefault?: () => void
      reason?: unknown
    }) => void
  > {
    let listeners = {} as ReturnType<typeof listenErrors>
    startClient({
      errorEvents: {
        addEventListener(event, cb) {
          listeners[event] = cb
        }
      }
    })
    return listeners
  }

  test('opens fatal page only on listed errors', () => {
    let listener = listenErrors().unhandledrejection

    openRoute({
      params: { open: 'unknown' },
      route: 'categories'
    })
    equal(fatal.get(), undefined)

    listener({
      reason: new LoguxUndoError({
        action: { channel: 'feeds/unknown', type: 'logux/subscribe' },
        id: '1 1:0:0 0',
        reason: 'notFound',
        type: 'logux/undo'
      })
    })
    deepEqual(fatal.get(), { type: 'notFound' })

    openRoute({
      params: { open: 'another' },
      route: 'categories'
    })
    equal(fatal.get(), undefined)

    listener({
      reason: new NotFoundError()
    })
    deepEqual(fatal.get(), { type: 'notFound' })

    for (let event of ['error', 'unhandledrejection'] as const) {
      fatal.set(undefined)
      let listeners = listenErrors()
      let offline = new NetworkError(new Error('offline'))
      listeners[event]({ error: offline, reason: offline })
      equal(fatal.get(), undefined)

      let error = new UnexpectedError('Post has no source')
      expectWarning(() => {
        listeners[event]({ error, reason: error })
      }, [error])
      equal(fatal.get()?.type, 'crash')
    }

    for (let [message, type] of [
      ['SQLITE_BUSY: database is locked', undefined],
      ['SQLITE_FULL: database or disk is full', 'crash']
    ]) {
      fatal.set(undefined)
      let error = new Error(message)
      expectWarning(() => {
        reportDatabaseError(error)
      }, [error])
      equal(fatal.get()?.type, type)
    }
  })

  test('checks HTTP error status', () => {
    let error = new HTTPStatusError(502, 'https://a.com/', '', new Headers())
    equal(HTTPStatusError.is(error), true)
    equal(HTTPStatusError.is(error, [404, 502]), true)
    equal(HTTPStatusError.is(error, [404]), false)
    equal(HTTPStatusError.is(error, /^5\d\d$/), true)
    equal(HTTPStatusError.is(error, /^4\d\d$/), false)
    equal(HTTPStatusError.is(new Error('502')), false)
  })

  test('converts HTTP errors to messages', async t => {
    startClient()
    function message(status: number, response: string): string {
      return errorToMessage(
        new HTTPStatusError(status, 'https://a.com/', response, new Headers())
      ).get()
    }
    equal(message(400, 'bad feed id'), 'Bad feed id')
    equal(message(400, '<html>'), commonMessages.get().error400)
    equal(
      message(400, 'getaddrinfo ENOTFOUND a.com\n'),
      commonMessages.get().domainError
    )
    equal(
      errorToMessage(new Error('ENOTFOUND')).get(),
      commonMessages.get().domainError
    )
    equal(
      errorToMessage(
        new HTTPStatusError(404, 'https://a.com/ENOTFOUND', '', new Headers())
      ).get(),
      commonMessages.get().error404
    )
    equal(
      message(401, '{"error":"Unauthorized: token not supplied"}'),
      commonMessages.get().error401
    )
    equal(message(202, ''), commonMessages.get().error202)
    equal(message(404, ''), commonMessages.get().error404)
    equal(message(503, 'x'), commonMessages.get().error5xx)
    equal(message(418, 'x'), 'Feed server error: 418')

    let known = new UserFacingError(commonMessages, 'parseError')
    let network = errorToMessage(new NetworkError(new Error('x')))
    let server = new UserFacingError('Server text')
    equal(known.code, 'parseError')
    equal(server.code, 'Server text')
    equal(errorToMessage(known).get(), commonMessages.get().parseError)
    await setTestTranslation(t, {
      common: { networkError: 'Нет сети', parseError: 'Не файл' }
    })
    equal(errorToMessage(known).get(), 'Не файл')
    equal(network.get(), 'Нет сети')
    equal(errorToMessage(server).get(), 'Server text')
  })

  test('never shows empty error', () => {
    startClient()
    for (let error of [
      new Error(),
      new UserFacingError(''),
      new TelegramError(500, '')
    ]) {
      equal(errorToMessage(error).get(), commonMessages.get().unknownError)
    }
    equal(errorToMessage(new Error('Custom')).get(), 'Custom')
  })

  test('converts full disk error to message', () => {
    startClient()
    equal(
      errorToMessage(new DOMException('', 'QuotaExceededError')).get(),
      commonMessages.get().quotaError
    )
  })

  test('keeps last unhandled errors for the fatal page', () => {
    let listeners = listenErrors()
    let hidden = 0
    listeners.error({
      message: 'ResizeObserver loop completed with undelivered notifications.',
      preventDefault() {
        hidden += 1
      }
    })
    equal(hidden, 1)
    equal(summarizeLastErrors(), undefined)

    listeners.error({ error: new Error('OPFS not available'), message: '' })
    listeners.error({ message: 'Script error.' })
    listeners.unhandledrejection({ reason: 'Worker is dead' })
    equal(
      summarizeLastErrors(),
      'Error: OPFS not available\nScript error.\nWorker is dead'
    )

    for (let i = 1; i <= 5; i++) {
      listeners.unhandledrejection({ reason: new Error(`Error ${i}`) })
    }
    equal(
      summarizeLastErrors(),
      'Error: Error 1\nError: Error 2\nError: Error 3\nError: Error 4\n' +
        'Error: Error 5'
    )

    listenErrors()
    equal(summarizeLastErrors(), undefined)
  })

  test('keeps warnings with stacks for the user to copy', t => {
    t.after(() => {
      setCurrentTime(Date.now())
    })
    listenErrors().unhandledrejection({ reason: 'Worker is dead' })
    equal(lastErrors.get(), 'Worker is dead')

    let error = new Error('Broken feed')
    error.stack = 'Error: Broken feed\n    at refresh (refresh.ts:1:1)'
    expectWarning(() => {
      warn(error)
    }, [error])
    equal(
      lastErrors.get(),
      'Worker is dead\n\nError: Broken feed\n    at refresh (refresh.ts:1:1)'
    )
    equal(summarizeLastErrors(), 'Worker is dead\nError: Broken feed')

    setCurrentTime(currentTime() + 6 * 60 * 1000)
    trackError(error)
    equal(
      lastErrors.get(),
      'Worker is dead\n\n' +
        'Error: Broken feed (×2)\n    at refresh (refresh.ts:1:1)'
    )
    equal(summarizeLastErrors(), 'Worker is dead\nError: Broken feed (×2)')

    setCurrentTime(currentTime() + 6 * 60 * 1000)
    for (let i = 1; i <= 30; i++) trackError(`Error ${i}`)
    equal(lastErrors.get()?.split('\n\n').length, 31)
    equal(lastErrors.get()?.startsWith('Error: Broken feed (×2)\n'), true)

    listenErrors()
    equal(lastErrors.get(), undefined)
  })

  test('adds unhandled errors to the crash, which they could cause', () => {
    listenErrors().error({ message: 'Uncaught Error: No vfs argument' })
    trackError(new DOMException('Denied', 'SecurityError'))
    expectWarning(() => {
      showCrash('OpfsDb is not a constructor')
    }, ['OpfsDb is not a constructor'])
    deepEqual(fatal.get(), {
      error:
        'OpfsDb is not a constructor\n\n' +
        'Errors before:\nUncaught Error: No vfs argument\n' +
        'SecurityError: Denied',
      type: 'crash'
    })
  })
})

test('builds GitHub issue URL with debug info', () => {
  let url = new URL(getIssueURL('The app crashed', 'Error: test'))
  equal(
    url.origin + url.pathname,
    'https://github.com/hplush/slowreader/issues/new'
  )
  equal(url.searchParams.get('title'), 'The app crashed')
  equal(
    url.searchParams.get('body'),
    '```\nError: test\n```\n\n> What was your step before the error?\n\n'
  )
})
