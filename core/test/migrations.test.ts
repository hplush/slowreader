import type { TestServer } from '@logux/server'
import { SUBPROTOCOL } from '@slowreader/api'
import { buildTestServer, cleanAllTables } from '@slowreader/server/test'
import { deepEqual, equal } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  addFeed,
  changeFeed,
  client,
  COACH_FEED,
  downloadingCloudData,
  GENERAL_CATEGORY,
  generateCredentials,
  getClient,
  loadFeed,
  RELEASES_FEED,
  setupEnvironment,
  signUpByPassword,
  stateMigratedTo,
  syncedSettingsLoading,
  testFeed,
  userId,
  waitLoading
} from '../index.ts'
import { actionMigrations, stateMigrations } from '../migrations.ts'
import { getTables } from '../schema.ts'
import { getTestEnvironment, openRoute } from '../test.ts'
import {
  cleanClient,
  openPage,
  persistentDatabase,
  setTestUser,
  startClient,
  waitUntil
} from './utils.ts'

describe('migrations', () => {
  test('converts posts from subprotocol 0', () => {
    let media = [{ type: 'image', url: 'https://example.com/a.png' }]
    deepEqual(
      actionMigrations[1]!(
        {
          fields: { media: JSON.stringify(media), read: 1, title: 'A' },
          id: 'post',
          type: 'posts/created'
        },
        {}
      ),
      {
        fields: { media, read: true, title: 'A' },
        id: 'post',
        type: 'posts/created'
      }
    )
    deepEqual(
      actionMigrations[1]!(
        { fields: { read: 0 }, ids: ['a', 'b'], type: 'posts/changed' },
        {}
      ),
      { fields: { read: false }, ids: ['a', 'b'], type: 'posts/changed' }
    )
    deepEqual(
      actionMigrations[1]!(
        {
          records: [{ id: 'a', media: JSON.stringify(media), read: 0 }],
          type: 'posts/created'
        },
        {}
      ),
      { records: [{ id: 'a', media, read: false }], type: 'posts/created' }
    )
  })

  test('adds sortedAt to posts from subprotocol 1', () => {
    deepEqual(
      actionMigrations[2]!(
        { fields: { publishedAt: 10 }, id: 'post', type: 'posts/created' },
        {}
      ),
      {
        fields: { publishedAt: 10, sortedAt: 10 },
        id: 'post',
        type: 'posts/created'
      }
    )
    deepEqual(
      actionMigrations[2]!(
        {
          records: [{ id: 'a', publishedAt: 10 }, { id: 'b' }],
          type: 'posts/created'
        },
        {}
      ),
      {
        records: [{ id: 'a', publishedAt: 10, sortedAt: 10 }, { id: 'b' }],
        type: 'posts/created'
      }
    )
    let changed = {
      fields: { publishedAt: 10 },
      ids: ['a'],
      type: 'posts/changed'
    }
    equal(actionMigrations[2]!(changed, {}), changed)
  })

  test('converts read flag of posts from subprotocol 2', () => {
    deepEqual(
      actionMigrations[3]!(
        {
          fields: { read: true, title: 'A' },
          id: 'post',
          type: 'posts/created'
        },
        {}
      ),
      { fields: { read: 1, title: 'A' }, id: 'post', type: 'posts/created' }
    )
    deepEqual(
      actionMigrations[3]!(
        { fields: { read: false }, ids: ['a', 'b'], type: 'posts/changed' },
        {}
      ),
      { fields: { read: 0 }, ids: ['a', 'b'], type: 'posts/changed' }
    )
    deepEqual(
      actionMigrations[3]!(
        {
          records: [
            { id: 'a', read: true },
            { id: 'b', title: 'B' }
          ],
          type: 'posts/created'
        },
        {}
      ),
      {
        records: [
          { id: 'a', read: 1 },
          { id: 'b', title: 'B' }
        ],
        type: 'posts/created'
      }
    )
  })

  test('keeps other actions', () => {
    let feed = { fields: { read: 1 }, id: 'feed', type: 'feeds/changed' }
    equal(actionMigrations[1]!(feed, {}), feed)
    let deleted = { id: 'post', type: 'posts/deleted' }
    equal(actionMigrations[1]!(deleted, {}), deleted)
    let follow = { fields: { read: true }, id: 'feed', type: 'feeds/changed' }
    equal(actionMigrations[3]!(follow, {}), follow)
  })

  describe('of state', () => {
    afterEach(async () => {
      await cleanClient()
    })

    async function saveMigratedTo(version: number): Promise<void> {
      stateMigratedTo.set(version)
      await waitUntil(async () => {
        let rows = await getTables().settings.load``
        return rows[0]?.stateMigratedTo === version
      })
    }

    async function restart(): Promise<void> {
      let user = userId.get()
      userId.set(undefined)
      userId.set(user)
      await waitLoading(syncedSettingsLoading)
      await setTimeout(50)
    }

    test('creates coach feed for the old user', async () => {
      startClient({ databaseCreator: persistentDatabase() })
      await waitLoading(syncedSettingsLoading)
      await addFeed(testFeed())
      await setTimeout(50)
      equal(await loadFeed(COACH_FEED), undefined)

      await saveMigratedTo(3)
      await restart()
      await waitUntil(async () => !!(await loadFeed(COACH_FEED)))
      equal((await loadFeed(COACH_FEED))?.categoryId, GENERAL_CATEGORY)
      equal(stateMigratedTo.get(), SUBPROTOCOL)

      await changeFeed(COACH_FEED, { title: 'My coach' })
      await restart()
      equal((await loadFeed(COACH_FEED))?.title, 'My coach')
    })

    test('changes loader of the releases feed', async () => {
      startClient()
      await stateMigrations[5]!()
      let id = await addFeed(testFeed({ loader: 'atom', url: RELEASES_FEED }))
      let other = await addFeed(testFeed({ loader: 'atom' }))
      await stateMigrations[5]!()
      equal((await loadFeed(id))?.loader, 'releases')
      equal((await loadFeed(other))?.loader, 'atom')
    })
  })

  describe('of state on sign in', () => {
    let server: TestServer | undefined

    beforeEach(() => {
      server = buildTestServer()
      setupEnvironment({
        ...getTestEnvironment(),
        databaseCreator: persistentDatabase(),
        server
      })
      openRoute({ params: {}, route: 'home' })
    })

    afterEach(async () => {
      client.get()?.destroy()
      await server?.destroy()
      server = undefined
      await setTimeout(300)
      await cleanClient()
      setTestUser(false)
      await cleanAllTables()
    })

    async function synced(): Promise<void> {
      let logux = getClient()
      await waitUntil(() => logux.connected)
      await logux.waitFor('synchronized')
    }

    async function signInAgain(): Promise<void> {
      let page = openPage({ params: {}, route: 'storage' })
      await page.resetDatabase()
      let user = userId.get()!
      userId.set(undefined)
      await waitUntil(() => !client.get())
      await setTimeout(300)
      userId.set(user)
      await waitUntil(() => !!client.get())
      await waitUntil(() => !downloadingCloudData.get())
      await synced()
      await setTimeout(100)
    }

    test('migrates the account without the marker after download', async () => {
      await signUpByPassword(generateCredentials())
      await synced()
      await addFeed(testFeed())
      await synced()
      await signInAgain()
      await waitUntil(async () => !!(await loadFeed(COACH_FEED)))
      equal(stateMigratedTo.get(), SUBPROTOCOL)
    })

    test('keeps the migrated account', async () => {
      await signUpByPassword(generateCredentials())
      await synced()
      await addFeed(testFeed())
      await waitLoading(syncedSettingsLoading)
      stateMigratedTo.set(SUBPROTOCOL)
      await waitUntil(async () => {
        let [row] = await getTables().settings.load`WHERE "id" = 'user'`
        return row?.stateMigratedTo === SUBPROTOCOL
      })
      await synced()
      await signInAgain()
      equal(await loadFeed(COACH_FEED), undefined)
    })
  })
})
