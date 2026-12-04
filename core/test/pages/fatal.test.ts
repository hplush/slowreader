import { loguxUndo, zeroClean } from '@logux/actions'
import { type Action, LoguxError } from '@logux/core'
import type { TestServer } from '@logux/server'
import { COMMON_ERRORS } from '@slowreader/api'
import {
  buildTestServer,
  cleanAllTables,
  closeDb
} from '@slowreader/server/test'
import { cleanStores, keepMount } from 'nanostores'
import { deepEqual, equal, match, notEqual } from 'node:assert/strict'
import { after, afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  client,
  currentPage,
  enableTestTime,
  fatal,
  feedsTable,
  forgetLocalData,
  generateCredentials,
  getClient,
  getEnvironment,
  lastReset,
  pages,
  resetDatabase,
  setupEnvironment,
  showCrash,
  signUpByPassword,
  userId
} from '../../index.ts'
import {
  cleanClient,
  startClient,
  expectWarning,
  getTestEnvironment,
  openPage,
  openRoute,
  setTestUser
} from '../utils.ts'

function emit(obj: any, event: string, ...args: any[]): void {
  obj.emitter.emit(event, ...args)
}

after(closeDb)

describe('fatal page', () => {
  describe('reason', () => {
    beforeEach(() => {
      startClient()
    })

    afterEach(async () => {
      await cleanClient()
    })

    test('shows not found on the unknown URL', () => {
      let page = openPage({ params: {}, route: 'fatal' })
      deepEqual(page.reason.get(), { type: 'notFound' })

      fatal.set({ error: 'Disk image is malformed', type: 'brokenDatabase' })
      deepEqual(page.reason.get(), {
        error: 'Disk image is malformed',
        type: 'brokenDatabase'
      })
    })

    test('opens the error design by the URL', () => {
      let page = openPage({ params: { reason: 'outdated' }, route: 'fatal' })
      deepEqual(page.reason.get(), { type: 'outdated' })

      openRoute({ params: { reason: 'brokenDatabase' }, route: 'fatal' })
      deepEqual(page.reason.get(), {
        error: 'Test page',
        type: 'brokenDatabase'
      })

      openRoute({ params: { reason: 'rejected' }, route: 'fatal' })
      deepEqual(page.reason.get(), { error: 'Test page', type: 'rejected' })

      openRoute({ params: { reason: 'noDb' }, route: 'fatal' })
      deepEqual(page.reason.get(), { error: 'Test page', type: 'noDb' })

      openRoute({ params: { reason: 'crash' }, route: 'fatal' })
      deepEqual(page.reason.get(), { error: 'Test page', type: 'crash' })

      // The unknown reason is the same broken URL as any other
      openRoute({ params: { reason: 'unknown' }, route: 'fatal' })
      deepEqual(page.reason.get(), { type: 'notFound' })
    })

    test('hides the menu on the errors, which other pages can not fix', () => {
      let page = openPage({ params: {}, route: 'fatal' })
      keepMount(page.hideMenu)
      equal(page.hideMenu.get(), false)

      openRoute({ params: { reason: 'noDb' }, route: 'fatal' })
      equal(page.hideMenu.get(), true)

      openRoute({ params: { reason: 'outdated' }, route: 'fatal' })
      equal(page.hideMenu.get(), true)

      openRoute({ params: {}, route: 'fatal' })
      equal(page.hideMenu.get(), false)

      fatal.set({ error: 'Disk image is malformed', type: 'brokenDatabase' })
      equal(page.hideMenu.get(), true)
    })
  })

  describe('crash', () => {
    let about = pages.about

    beforeEach(() => {
      startClient()
    })

    afterEach(async () => {
      pages.about = about
      await cleanClient()
    })

    test('opens when the page could not be created', () => {
      let first = new Error('No database')
      pages.about = () => {
        throw first
      }
      expectWarning(() => {
        openRoute({ params: {}, route: 'about' })
        keepMount(currentPage)
      }, [first])
      equal(currentPage.get().route, 'fatal')
      deepEqual(fatal.get(), { error: first.stack, type: 'crash' })
      match(first.stack!, /^Error: No database\n {4}at /)

      openRoute({ params: {}, route: 'about' })
      equal(currentPage.get().route, 'fatal')
      deepEqual(fatal.get(), { error: first.stack, type: 'crash' })
    })

    test('adds message to the stack without it', () => {
      let error = new Error('No database')
      error.stack = 'about@app.js:1:1'
      expectWarning(() => {
        showCrash(error)
      }, [error])
      deepEqual(fatal.get(), {
        error: 'Error: No database\nabout@app.js:1:1',
        type: 'crash'
      })
    })

    test('shows error without stack', () => {
      expectWarning(() => {
        showCrash('No database')
      }, ['No database'])
      deepEqual(fatal.get(), { error: 'No database', type: 'crash' })
    })
  })

  describe('broken database', () => {
    let restarts: number

    beforeEach(() => {
      restarts = 0
      startClient({
        restartApp() {
          restarts += 1
        }
      })
    })

    afterEach(async () => {
      lastReset.set(undefined)
      await cleanClient()
    })

    test('opens when the reset did not fix the database', async () => {
      openRoute({ params: {}, route: 'about' })

      await resetDatabase(
        'broken-db',
        new Error('Database disk image is malformed')
      )
      equal(restarts, 1)
      equal(fatal.get(), undefined)
      equal(currentPage.get().route, 'about')
      // The page shows the error, which broke the database, for the bug report
      equal(lastReset.get()!.error, 'Database disk image is malformed')
    })

    test('opens when the reset of the previous start did not help', async () => {
      lastReset.set({ at: new Date(), reason: 'broken-db' })
      let environment = getTestEnvironment()
      environment.persistentStore['slowreader:reset'] =
        getEnvironment().persistentStore['slowreader:reset']!
      // Forget the value in the memory, so the store will read the storage
      lastReset.set(undefined)
      cleanStores(lastReset)
      startClient({
        ...environment,
        restartApp() {
          restarts += 1
        }
      })
      openRoute({ params: {}, route: 'about' })

      await resetDatabase('broken-db', new Error('Disk image is malformed'))

      equal(restarts, 0)
      equal(currentPage.get().route, 'fatal')
      // The page shows the failure, which is happening now, not the previous try
      deepEqual(fatal.get(), {
        error: 'Disk image is malformed',
        type: 'brokenDatabase'
      })
      notEqual(lastReset.get()!.error, 'Disk image is malformed')
    })

    test('explains the reset without the error by the uncaught ones', async () => {
      let listener: (event: { reason: unknown }) => void
      lastReset.set({ at: new Date(), reason: 'server-request' })
      startClient({
        errorEvents: {
          addEventListener(event, cb) {
            if (event === 'unhandledrejection') listener = cb
          }
        },
        restartApp() {
          restarts += 1
        }
      })
      listener!({ reason: new Error('Worker is dead') })

      await resetDatabase('server-request')

      equal(restarts, 0)
      deepEqual(fatal.get(), {
        error: 'Error: Worker is dead',
        type: 'brokenDatabase'
      })
    })

    test('restarts the app even when the cleaning failed', async () => {
      let error = new Error('Broken database')
      let logux = getClient()
      let clean = logux.clean.bind(logux)
      // Only the reset must see the broken cleaning, not the test’s own
      logux.clean = () => {
        logux.clean = clean
        return Promise.reject(error)
      }

      await expectWarning(() => resetDatabase('broken-db'), [error])

      equal(restarts, 1)
      equal(fatal.get(), undefined)
    })

    test('does not reset the database, which the browser can not save', async () => {
      fatal.set({ error: undefined, type: 'noDb' })

      await resetDatabase('lost-database')

      equal(restarts, 0)
      equal(lastReset.get(), undefined)
    })

    test('forgets the local data without asking the database', async () => {
      await forgetLocalData()
      equal(userId.get(), undefined)
      equal(restarts, 1)
    })
  })

  describe('not deleted local data', () => {
    afterEach(async () => {
      await cleanClient()
    })

    test('stays on the error instead of the sign-in page', async () => {
      let restarts = 0
      startClient({
        cleanStorage() {
          return Promise.reject(new Error('Deleting files: Busy'))
        },
        restartApp() {
          restarts += 1
        }
      })

      await forgetLocalData()

      equal(restarts, 0)
      equal(userId.get(), undefined)
      deepEqual(fatal.get(), {
        error: 'Error: Deleting files: Busy',
        type: 'crash'
      })
    })
  })

  describe('rejected changes', () => {
    let restarts: number

    beforeEach(() => {
      restarts = 0
      startClient({
        restartApp() {
          restarts += 1
        }
      })
    })

    afterEach(async () => {
      lastReset.set(undefined)
      await cleanClient()
    })

    function undo(action: Action): Promise<unknown> {
      return getClient().log.add(
        loguxUndo({ action, id: '1 1000000000000000:1:1', reason: 'denied' })
      )
    }

    test('opens when the server refused the change', async () => {
      openRoute({ params: {}, route: 'about' })

      // These actions own no cell, so their undo keeps the device equal
      // to the cloud
      await undo(zeroClean({ ids: [] }))
      equal(fatal.get(), undefined)
      equal(currentPage.get().route, 'about')

      // Encryption decrypts the action inside the undo from the server
      await undo(feedsTable.changed({ fields: { title: 'A' }, id: 'feed' }))
      // The page shows the reason and the node ID for the bug report
      deepEqual(fatal.get(), {
        error: 'denied 1 1000000000000000:1:1',
        type: 'rejected'
      })
      equal(currentPage.get().route, 'fatal')
    })

    test('downloads the data from the cloud again', async () => {
      let page = openPage({ params: { reason: 'rejected' }, route: 'fatal' })

      await page.resetDatabase()

      equal(restarts, 1)
      equal(lastReset.get()!.reason, 'rejected-action')
    })
  })

  describe('outdated client', () => {
    let server: TestServer
    beforeEach(() => {
      server = buildTestServer()
      setupEnvironment({ ...getTestEnvironment(), server })
      enableTestTime()
    })

    afterEach(async () => {
      fatal.set(undefined)
      setTestUser(false)
      await server.destroy()
      await cleanAllTables()
    })

    test('opens on wrong-subprotocol error', async () => {
      await signUpByPassword(generateCredentials())
      openRoute({ params: {}, route: 'about' })

      let wrongSubprotocol = new LoguxError('wrong-subprotocol', {
        supported: 1,
        used: 2
      })
      await expectWarning(async () => {
        emit(client.get()!.node, 'error', wrongSubprotocol)
        await setTimeout(10)
      }, [wrongSubprotocol])

      equal(currentPage.get().route, 'fatal')
    })

    test('opens on OUTDATED_CLIENT HTTP response', async () => {
      openRoute({ params: {}, route: 'about' })

      // @ts-expect-error Hacky mocking for tests
      server.fetch = () => {
        return Promise.resolve({
          headers: new Headers(),
          ok: false,
          status: 400,
          text: () => Promise.resolve(COMMON_ERRORS.OUTDATED_CLIENT),
          url: 'example.com'
        })
      }

      let credentials = generateCredentials()
      let page = openPage({ params: {}, route: 'start' })
      page.userId.set(credentials.userId)
      page.password.set(credentials.password)
      try {
        await page.signInByPassword()
      } catch {}

      deepEqual(fatal.get(), { type: 'outdated' })
      equal(currentPage.get().route, 'fatal')
    })
  })
})
