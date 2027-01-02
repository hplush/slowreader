import type { ShadowAction } from '@logux/actions'
import { type ClientMeta, encryptActions } from '@logux/client'
import type { Action } from '@logux/core'
import { TestClient, type TestServer } from '@logux/server'
import { openDb } from '@nanostores/sql'
import { nodeDriver } from '@nanostores/sql/node'
import { dbReset, RETENTION, signIn } from '@slowreader/api'
import {
  buildTestServer,
  cleanAllTables,
  closeDb,
  getServerLogIds
} from '@slowreader/server/test'
import { spyOn } from 'nanospy'
import { deepEqual, equal, notEqual, ok } from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  addFeed,
  addPost,
  busy,
  deletePost,
  changeFeed,
  changePost,
  client,
  commonMessages,
  downloadingCloudData,
  type Credentials,
  deleteFeed,
  generateCredentials,
  getClient,
  getEnvironment,
  getPostId,
  getTables,
  lastReset,
  loadFeeds,
  loadPost,
  loadPosts,
  receivingProgress,
  reportDatabaseError,
  setupEnvironment,
  signUpByPassword,
  syncStatus,
  uploadingLocalData,
  testFeed,
  testPost,
  startLocalUser,
  userId,
  onlyNewPosts
} from '../index.ts'
import { splitPassword, toEncryptionKey } from '../lib/keys.ts'
import { getTestEnvironment, openRoute } from '../test.ts'
import {
  cleanClient,
  expectWarning,
  openPage,
  setTestUser,
  skipStateMigrations,
  waitUntil
} from './utils.ts'

/**
 * Time to let the client finish writing the actions, which the server sent
 * before the disconnect. Closing the database in the middle of the write
 * throws in the SQLite driver.
 */
const SETTLE = 300

async function logEntries(): Promise<[Action, ClientMeta][]> {
  let entries: [Action, ClientMeta][] = []
  await getClient().log.each({ order: 'added' }, (action, meta) => {
    // Passkeys and sessions lists could be still subscribing
    if (action.type !== 'logux/subscribe') entries.unshift([action, meta])
  })
  return entries
}

async function logTypes(): Promise<string[]> {
  return (await logEntries()).map(entry => entry[0].type)
}

async function waitAllShadowed(): Promise<void> {
  let logux = getClient()
  await waitUntil(() => logux.connected)
  await logux.waitFor('synchronized')
  await waitUntil(async () => {
    let entries = await logEntries()
    return entries.every(entry => entry[0].type === 'shadow')
  })
}

after(closeDb)

describe('log', () => {
  let server: TestServer | undefined
  let other: TestClient | undefined
  let dir: string
  let storage: Record<string, string>
  let restoreStateMigrations: () => void

  beforeEach(() => {
    restoreStateMigrations = skipStateMigrations()
    server = buildTestServer()
    dir = mkdtempSync(join(tmpdir(), 'slowreader-'))
    let environment = getTestEnvironment()
    storage = environment.persistentStore
    // Real time: tombstones are expired by `meta.time`.
    // File database: the client is restarted in the migration tests.
    setupEnvironment({
      ...environment,
      databaseCreator: () => openDb(nodeDriver(join(dir, 'app.sqlite'))),
      server
    })
    openRoute({ params: {}, route: 'home' })
  })

  afterEach(async () => {
    // The client is stopped first: actions of the server must not reach it
    // after the database was closed
    client.get()?.destroy()
    await other?.disconnect()
    other = undefined
    await server?.destroy()
    server = undefined
    await setTimeout(SETTLE)
    await cleanClient()
    setTestUser(false)
    await cleanAllTables()
    rmSync(dir, { force: true, recursive: true })
    restoreStateMigrations()
  })

  async function restartClient(between?: () => Promise<void>): Promise<void> {
    let user = userId.get()!
    getClient().node.connection.disconnect()
    await setTimeout(SETTLE)
    userId.set(undefined)
    await waitUntil(() => !client.get())
    await setTimeout(SETTLE)
    if (between) await between()
    userId.set(user)
    await waitUntil(() => !!client.get())
    await waitAllShadowed()
  }

  async function connectOtherDevice(
    credentials: Credentials
  ): Promise<TestClient> {
    let response = await signIn(
      {
        password: { authKey: splitPassword(credentials.password).authKey },
        userId: credentials.userId
      },
      { fetch: server!.fetch }
    )
    let { session } = await response.json()
    let device = new TestClient(server!, credentials.userId, { token: session })
    encryptActions(device, await toEncryptionKey(credentials.encryptionKey))
    device.log.on('preadd', (action, meta) => {
      if (action.type !== 'logux/processed') {
        meta.reasons.push('test')
        meta.sync = true
      }
    })
    await device.connect()
    other = device
    return device
  }

  async function signUpCloudUser(): Promise<Credentials> {
    let credentials = generateCredentials()
    await signUpByPassword(credentials)
    await waitAllShadowed()
    return credentials
  }

  // `restartApp()` does nothing in tests, so the client is restarted by hand
  async function redownload(): Promise<void> {
    let page = openPage({ params: {}, route: 'storage' })
    await page.resetDatabase()
    let user = userId.get()!
    userId.set(undefined)
    await waitUntil(() => !client.get())
    await setTimeout(SETTLE)
    userId.set(user)
    await waitUntil(() => !!client.get())
    await waitUntil(() => !downloadingCloudData.get())
  }

  test('keeps the log empty in the local mode', async () => {
    setTestUser()

    let feedId = await addFeed(testFeed({ title: 'A' }))
    await changeFeed(feedId, { title: 'B' })
    await deleteFeed(feedId)

    deepEqual(await logTypes(), [])
  })

  test('replaces confirmed actions with shadows', async () => {
    await signUpCloudUser()

    let feedId = await addFeed(testFeed({ title: 'A' }))
    await waitAllShadowed()

    let entries = await logEntries()
    equal(entries.length, 1)
    let [action, meta] = entries[0]!
    equal(action.type, 'shadow')
    equal(meta.sync, undefined)
    equal(meta.indexes!.includes(`feeds/${feedId}`), true)
    equal(meta.reasons.includes(`feeds/${feedId}`), true)
    equal(meta.reasons.includes(`feeds/${feedId}/title`), true)
    deepEqual(await getServerLogIds(), [(action as ShadowAction).id])
  })

  test('moves the cell to the last writer and keeps the create', async () => {
    await signUpCloudUser()

    let feedId = await addFeed(testFeed({ title: 'A' }))
    await waitAllShadowed()
    await changeFeed(feedId, { title: 'B' })
    await waitAllShadowed()

    let entries = await logEntries()
    equal(entries.length, 2)
    // The create keeps the row alive for the new devices, even when every
    // its cell was overwritten
    equal(entries[0]![1].reasons.includes(`feeds/${feedId}`), true)
    equal(entries[0]![1].reasons.includes(`feeds/${feedId}/title`), false)
    deepEqual(entries[1]![1].reasons, [`feeds/${feedId}/title`])
    equal((await getServerLogIds()).length, 2)
  })

  test('cleans the server from the actions without cells', async () => {
    await signUpCloudUser()

    let feedId = await addFeed(testFeed({ title: 'A' }))
    await waitAllShadowed()
    let created = await getServerLogIds()

    await deleteFeed(feedId)
    await waitAllShadowed()
    await waitUntil(async () => (await getServerLogIds()).length === 1)

    let stored = await getServerLogIds()
    notEqual(stored[0], created[0])

    let entries = await logEntries()
    equal(entries.length, 1)
    equal(entries[0]![0].type, 'shadow')
    deepEqual(entries[0]![1].reasons, ['tombstone'])
  })

  test('keeps no tombstone for usages', async () => {
    await signUpCloudUser()

    let id = await getTables().usages.create({
      from: 1,
      to: 2,
      type: 'slow'
    })
    await waitAllShadowed()
    await getTables().usages.delete(id)
    await waitAllShadowed()
    await waitUntil(async () => (await getServerLogIds()).length === 0)
    await waitUntil(async () => (await logEntries()).length === 0)
  })

  test('keeps no tombstone for views, reactions, and samples', async () => {
    await signUpCloudUser()

    let view = await getTables().views.create({
      day: 1,
      days: [],
      feedId: 'feed'
    })
    let reaction = await getTables().reactions.create({
      at: 1,
      feedId: 'feed',
      type: 'like'
    })
    let sample = await getTables().samples.create({ post: { title: 'A' } })
    await waitAllShadowed()
    await getTables().views.delete(view)
    await getTables().reactions.delete(reaction)
    await getTables().samples.delete(sample)
    await waitAllShadowed()
    await waitUntil(async () => (await getServerLogIds()).length === 0)
    await waitUntil(async () => (await logEntries()).length === 0)
  })

  test('restores the tables from themselves on the schema change', async () => {
    await signUpCloudUser()

    let feedId = await addFeed(testFeed({ title: 'A' }))
    await changeFeed(feedId, { title: 'B' })
    await waitAllShadowed()
    let before = await loadFeeds()

    // Any change in the tables schema re-creates the database. The schema
    // is compared with the hash inside the database, not with the storage
    storage['logux:reducer:slowreader:menu'] = '0'
    await restartClient(async () => {
      let db = openDb(nodeDriver(join(dir, 'app.sqlite')))
      let [stored] = await db.select<{ value: string }>`
        SELECT "value" FROM "logux_crdt" WHERE "key" = 'schema'
      `
      let schema = JSON.parse(stored!.value) as {
        tables: Record<string, { columns: Record<string, object> }>
      }
      schema.tables.feeds!.columns.removed = { type: 'TEXT' }
      await db.exec`
        UPDATE "logux_crdt" SET "value" = ${JSON.stringify(schema)}
        WHERE "key" = 'schema'
      `
      await db.close()
    })
    await waitUntil(async () => (await loadFeeds()).length === 1)

    deepEqual(await loadFeeds(), before)
    let entries = await logEntries()
    deepEqual(
      entries.map(entry => entry[0].type),
      ['shadow', 'shadow']
    )
    let reasons = entries.map(entry => entry[1].reasons)
    equal(
      reasons.some(list => list.includes(`feeds/${feedId}/title`)),
      true
    )
    equal(
      reasons.some(list => list.includes(`feeds/${feedId}`)),
      true
    )

    // The server could get `0/clean` after the restore, so the log is checked
    // when the client finished with the re-sent actions
    await setTimeout(SETTLE)
    await waitAllShadowed()
    equal((await getServerLogIds()).length, 2)
  })

  test('cleans the action, which lost every cell', async () => {
    await signUpCloudUser()

    let feedId = await addFeed(testFeed({ title: 'A' }))
    await waitAllShadowed()
    await changeFeed(feedId, { title: 'B' })
    let lost = (await logEntries()).find(entry => {
      return entry[0].type === 'feeds/changed'
    })!
    await changeFeed(feedId, { title: 'C' })
    await waitAllShadowed()

    let entries = await logEntries()
    equal(entries.length, 2)
    equal(
      entries.some(entry => entry[1].id === lost[1].id),
      false
    )
    await waitUntil(async () => {
      return !(await getServerLogIds()).includes(lost[1].id)
    })
  })

  test('supports batch actions', async () => {
    await signUpCloudUser()

    let feedIds = await addFeed([testFeed({ title: 'A' }), testFeed()])
    await changeFeed(feedIds, { reading: 'slow' })
    await waitAllShadowed()

    let entries = await logEntries()
    equal(entries.length, 2)
    let reasons = entries.map(entry => entry[1].reasons)
    for (let feedId of feedIds) {
      equal(
        reasons.some(list => list.includes(`feeds/${feedId}`)),
        true
      )
      equal(
        reasons.some(list => list.includes(`feeds/${feedId}/reading`)),
        true
      )
    }

    await deleteFeed(feedIds[0]!)
    await deleteFeed(feedIds[1]!)
    await waitAllShadowed()
    deepEqual(
      (await logEntries()).map(entry => entry[1].reasons),
      [['tombstone'], ['tombstone']]
    )
  })

  test('adds the post with the same ID again', async () => {
    await signUpCloudUser()

    let feedId = await addFeed(testFeed())
    let post = testPost({ feedId, id: 'x', originId: 'x' })
    await addPost({ ...post, title: '1' })
    await Promise.all([
      addPost({ ...post, title: '2' }),
      addPost({ ...post, title: '3' })
    ])
    await addPost([
      { ...post, title: '4' },
      { ...post, title: '5' }
    ])
    await changePost(['x', 'x'], { reading: 'slow' })
    await waitAllShadowed()
    deepEqual(
      (await loadPosts()).map(i => [i.id, i.reading]),
      [['x', 'slow']]
    )

    await deletePost(['x', 'x'])
    await waitAllShadowed()
    deepEqual(await loadPosts(), [])
  })

  test('ignores actions of unknown tables and verbs', async () => {
    await signUpCloudUser()

    await getClient().log.add(
      { type: 'feeds/refreshed' },
      { reasons: ['test'] }
    )
    await getClient().log.add({ type: 'other/created' }, { reasons: ['test'] })

    deepEqual(
      (await logEntries()).map(entry => entry[1].sync),
      [undefined, undefined]
    )
    await getClient().log.removeReason('test')
    equal((await getServerLogIds()).length, 0)
  })

  test('re-downloads the data on the user request', async () => {
    await signUpCloudUser()
    await addFeed(testFeed({ title: 'A' }))
    await waitAllShadowed()
    await waitUntil(() => typeof storage['slowreader:menu'] === 'string')

    let page = openPage({ params: {}, route: 'storage' })
    await page.resetDatabase()

    equal(typeof lastReset.get(), 'object')
    deepEqual(await logTypes(), [])
    // The reducer is not re-created from the log, so the actions of the next
    // download must not be reduced on top of the old menu
    equal(typeof storage['slowreader:menu'], 'undefined')
  })

  test('shows the loader until the download is finished', async t => {
    await signUpCloudUser()
    await addFeed(testFeed({ title: 'A' }))
    await addFeed(testFeed({ title: 'B' }))
    await addFeed(testFeed({ title: 'C' }))
    await waitAllShadowed()

    let page = openPage({ params: {}, route: 'storage' })
    await page.resetDatabase()
    equal(downloadingCloudData.get(), true)

    let labels: string[] = []
    let progresses: (number | undefined)[] = []
    t.after(
      busy.listen(value => {
        if (value) {
          labels.push(value.label)
          progresses.push(value.progress)
        }
      })
    )

    // The client was destroyed by the reset, so the app restarts it
    let user = userId.get()!
    userId.set(undefined)
    await waitUntil(() => !client.get())
    await setTimeout(SETTLE)
    userId.set(user)
    await waitUntil(() => !!client.get())
    await waitUntil(() => labels.includes(commonMessages.get().downloadingData))
    ok(!labels.includes(commonMessages.get().waitingConnection))

    await waitUntil(() => !downloadingCloudData.get())
    equal(busy.get(), false)
    equal((await loadFeeds()).length, 3)
    ok(progresses.some(progress => progress !== undefined && progress < 1))
    equal(progresses.at(-1), 1)
  })

  test('shows the progress of the actions sent in the middle', async t => {
    await signUpCloudUser()
    let statuses: string[] = []
    t.after(
      syncStatus.listen(status => {
        statuses.push(status)
      })
    )
    let progresses: (number | undefined)[] = []
    t.after(
      receivingProgress.listen(progress => {
        progresses.push(progress)
      })
    )

    // The server rebuilds the log by re-sending the actions
    // with `logux/prepare` in front of them, like after the connection
    let clients = [getClient().clientId]
    await server!.log.add({ actions: 2, type: 'logux/prepare' }, { clients })
    await server!.log.add({ type: 'rebuilt/1' }, { clients })
    await server!.log.add({ type: 'rebuilt/2' }, { clients })
    await waitUntil(() => progresses.includes(1))
    deepEqual(progresses, [0, 0.5, 1])

    await waitUntil(() => statuses.at(-1) === 'synchronized')
    deepEqual(progresses, [0, 0.5, 1, undefined])
    ok(statuses.includes('receiving'))
  })

  test('applies the download in the order of the log', async () => {
    let credentials = await signUpCloudUser()
    let device = await connectOtherDevice(credentials)
    getClient().node.connection.disconnect()
    await setTimeout(SETTLE)

    // Smaller actions decrypt faster and could be applied before the create
    await device.process({
      fields: { loader: 'rss', reading: 'fast', title: 'A', url: 'A' },
      id: 'other-1',
      type: 'feeds/created'
    })
    await device.process({
      fields: { title: 'B' },
      id: 'other-1',
      type: 'feeds/changed'
    })
    await device.process({
      fields: { title: 'C' },
      id: 'other-1',
      type: 'feeds/changed'
    })
    await device.process({
      fields: { loader: 'rss', reading: 'fast', title: 'D', url: 'D' },
      id: 'other-2',
      type: 'feeds/created'
    })
    await device.process({ ids: ['other-2'], type: 'feeds/deleted' })
    equal((await getServerLogIds()).length, 5)

    let progresses: (number | undefined)[] = []
    let unbind = busy.listen(value => {
      if (value) progresses.push(value.progress)
    })
    await redownload()
    unbind()

    deepEqual(
      (await loadFeeds()).map(feed => feed.title),
      ['C']
    )
    ok(progresses.some(progress => progress !== undefined && progress > 0))
    // The actions without cells were removed from the server
    await waitUntil(async () => (await getServerLogIds()).length === 3)
    await waitAllShadowed()
    deepEqual(await logTypes(), ['shadow', 'shadow', 'shadow'])
    let [created, changed, deleted] = await logEntries()
    ok(created![1].reasons.includes('feeds/other-1'))
    ok(created![1].reasons.includes('feeds/other-1/url'))
    ok(!created![1].reasons.includes('feeds/other-1/title'))
    ok(changed![1].reasons.includes('feeds/other-1/title'))
    deepEqual(deleted![1].reasons, ['tombstone'])
  })

  test('deletes the post, which came back in the download', async () => {
    let credentials = await signUpCloudUser()
    let device = await connectOtherDevice(credentials)

    let feedId = await addFeed(testFeed({ title: 'A' }))
    let postId = await addPost(testPost({ feedId, originId: 'post-1' }))
    await deletePost(postId)
    await waitAllShadowed()
    getClient().node.connection.disconnect()
    await setTimeout(SETTLE)

    // The device was offline during the read, so its create is older
    // than the deletion, but comes after it
    await device.process(
      {
        fields: {
          feedId,
          originId: 'post-1',
          publishedAt: 1000,
          read: 0,
          reading: 'slow',
          title: 'Back'
        },
        id: postId,
        type: 'posts/created'
      },
      { time: 1 }
    )

    await redownload()
    await waitUntil(async () => (await loadPosts()).length === 0)
    // The downloaded tombstone and the new one, which removed the post again
    await waitAllShadowed()
    let tombstones = (await logEntries()).filter(entry => {
      return entry[1].reasons.includes('tombstone')
    })
    ok(tombstones.length >= 2)
  })

  test('skips deleted and existing posts before adding them again', async () => {
    await signUpCloudUser()
    let feedId = await addFeed(testFeed())
    let read = await addPost(testPost({ feedId, originId: 'read' }))
    let later = await addPost(testPost({ originId: 'later' }))
    await deletePost(read)
    deepEqual(await onlyNewPosts([]), [])
    deepEqual(
      await onlyNewPosts([{ id: read }, { id: later }, { id: 'new' }]),
      [{ id: 'new' }]
    )
  })

  test('finishes the interrupted download on the next start', async () => {
    let credentials = await signUpCloudUser()
    let device = await connectOtherDevice(credentials)
    let feedId = await addFeed(testFeed({ title: 'A' }))
    let postId = await addPost(testPost({ feedId, originId: 'post-1' }))
    await deletePost(postId)
    await waitAllShadowed()

    await restartClient(async () => {
      await device.process({
        fields: { title: 'B' },
        id: feedId,
        type: 'feeds/changed'
      })
      // The device was offline during the read
      await device.process(
        {
          fields: {
            feedId,
            originId: 'post-1',
            publishedAt: 1000,
            read: 0,
            reading: 'slow',
            title: 'Back'
          },
          id: postId,
          type: 'posts/created'
        },
        { time: 1 }
      )
      // The app was closed during the previous download
      downloadingCloudData.set(true)
    })
    await waitUntil(() => !downloadingCloudData.get())

    equal((await loadFeeds())[0]!.title, 'B')
    await waitUntil(async () => (await loadPosts()).length === 0)
    let entries = await logEntries()
    let created = entries.find(entry =>
      entry[1].reasons.includes(`feeds/${feedId}`)
    )
    let changed = entries.find(entry =>
      entry[1].reasons.includes(`feeds/${feedId}/title`)
    )
    // The shadow, which was in the log before the download, lost the cell
    ok(created && changed && created !== changed)
  })

  test('removes the download mark if the database is already filled', async () => {
    await signUpCloudUser()
    await addFeed(testFeed({ title: 'A' }))
    await waitAllShadowed()

    // For instance, the app was closed during the download
    downloadingCloudData.set(true)

    let user = userId.get()!
    userId.set(undefined)
    await waitUntil(() => !client.get())
    await setTimeout(SETTLE)
    userId.set(user)
    await waitUntil(() => !!client.get())

    await waitUntil(() => !downloadingCloudData.get())
    await waitUntil(() => busy.get() === false)
    equal((await loadFeeds()).length, 1)
  })

  test('merges the post, which two devices added on their own', async () => {
    let credentials = await signUpCloudUser()
    let device = await connectOtherDevice(credentials)

    let feedId = await addFeed(testFeed({ title: 'A' }))
    let postId = getPostId(feedId, {
      id: 'random',
      originId: 'post-1',
      url: 'https://one.com/1'
    })
    // Both devices were offline and added the post on their own
    await addPost(
      testPost({ feedId, id: postId, originId: 'post-1', title: 'Mine' })
    )
    await device.process(
      {
        fields: {
          feedId,
          originId: 'post-1',
          publishedAt: 1000,
          read: 0,
          reading: 'slow',
          title: 'Theirs'
        },
        id: postId,
        type: 'posts/created'
      },
      // The action of another device must win the last write to be visible
      { time: Date.now() + 10_000 }
    )
    await waitUntil(async () => (await loadPosts())[0]?.title === 'Theirs')

    // The same row ID, so the merge keeps one post instead of two
    let posts = await loadPosts()
    equal(posts.length, 1)
    equal(posts[0]!.id, postId)
  })

  test('deletes the post, which the offline device brought back', async () => {
    let credentials = await signUpCloudUser()
    let device = await connectOtherDevice(credentials)

    let feedId = await addFeed(testFeed({ title: 'A' }))
    let postId = await addPost(testPost({ feedId, originId: 'post-1' }))
    await deletePost(postId)
    await waitUntil(async () => (await loadPosts()).length === 0)

    // The device was offline during the read, so its create is older
    // than the deletion, but comes after it
    await device.process(
      {
        fields: {
          feedId,
          originId: 'post-1',
          publishedAt: 1000,
          read: 0,
          reading: 'slow',
          title: 'Back'
        },
        id: postId,
        type: 'posts/created'
      },
      { time: 1 }
    )

    await waitUntil(async () => (await logTypes()).includes('posts/deleted'))
    await waitUntil(async () => (await loadPosts()).length === 0)
  })

  test('shadows the action of another device right after the apply', async () => {
    let credentials = await signUpCloudUser()
    let device = await connectOtherDevice(credentials)

    await device.process({
      fields: { loader: 'rss', reading: 'fast', title: 'A', url: 'A' },
      id: 'other-1',
      type: 'feeds/created'
    })
    await waitUntil(async () => (await loadFeeds()).length === 1)
    await waitUntil(async () => (await logTypes()).length === 1)

    let [action, meta] = (await logEntries())[0]!
    equal(action.type, 'shadow')
    equal((action as ShadowAction).id, device.log.entries()[0]![1].id)
    equal(meta.reasons.includes('feeds/other-1/title'), true)
  })

  test('forgets the cells, which the late action lost', async () => {
    let credentials = await signUpCloudUser()
    let device = await connectOtherDevice(credentials)

    let feedId = await addFeed(testFeed({ title: 'New' }))
    await waitAllShadowed()

    // The action of another device was created before ours, but came later
    await device.process(
      { fields: { title: 'Old' }, id: feedId, type: 'feeds/changed' },
      { time: 1 }
    )

    // The late action owns nothing, so it is removed from the log
    // and from the server
    await waitUntil(async () => (await logTypes()).length === 1)
    equal((await loadFeeds())[0]!.title, 'New')
    await waitUntil(async () => (await getServerLogIds()).length === 1)
  })

  test('merges the shadow when the server re-sends the action', async () => {
    await signUpCloudUser()

    let feedId = await addFeed(testFeed({ title: 'A' }))
    await waitAllShadowed()
    let original = (await logEntries())[0]![0] as ShadowAction

    // The server re-sends the actions, which the client did not confirm
    await getClient().log.add(
      { fields: { title: 'A' }, id: feedId, type: 'feeds/created' },
      { id: original.id }
    )
    await waitAllShadowed()

    let entries = await logEntries()
    equal(entries.length, 1)
    equal(entries[0]![1].reasons.includes(`feeds/${feedId}/title`), true)
    deepEqual(await getServerLogIds(), [original.id])
  })

  test('drops the body left by the interrupted shadowing', async () => {
    await signUpCloudUser()

    let feedId = await addFeed(testFeed({ title: 'A' }))
    await waitAllShadowed()
    let original = (await logEntries())[0]![0] as ShadowAction

    // The tab was closed between adding the shadow and clearing the original.
    // The action was already sent and confirmed, so nothing will apply it
    // or send it again: only the repair on the start can drop the body
    getEnvironment().persistentStore[`slowreader:shadowing:${original.id}`] =
      '1'
    await getClient().log.store.add([
      [
        { fields: { title: 'A' }, id: feedId, type: 'feeds/created' },
        {
          added: 0,
          id: original.id,
          indexes: [`feeds/${feedId}`],
          reasons: [`feeds/${feedId}`],
          sync: true,
          time: Date.now()
        }
      ]
    ])
    await restartClient()
    await waitUntil(async () => (await logTypes()).length === 1)

    deepEqual(await logTypes(), ['shadow'])
    deepEqual(await getServerLogIds(), [original.id])
    equal(
      getEnvironment().persistentStore[`slowreader:shadowing:${original.id}`],
      undefined
    )
  })

  test('expires tombstones', async () => {
    await signUpCloudUser()

    let feedId = await addFeed(testFeed({ title: 'A' }))
    await waitAllShadowed()
    // The row was deleted before the retention window
    await getClient().log.add(
      { id: feedId, type: 'feeds/deleted' },
      { time: Date.now() - 2 * RETENTION }
    )
    await waitUntil(async () => (await logTypes()).length === 0)
    await waitUntil(async () => (await getServerLogIds()).length === 0)
  })

  test('re-downloads the data on the server request', async () => {
    await signUpCloudUser()
    await addFeed(testFeed({ title: 'A' }))
    await waitAllShadowed()

    // The device was offline longer than the tombstone retention window
    await server!.log.add(dbReset({}), {
      clients: [getClient().clientId]
    })
    await waitUntil(() => !!lastReset.get())
    await waitUntil(async () => (await logTypes()).length === 0)
  })

  test('re-downloads the data when the database file was lost', async () => {
    await signUpCloudUser()
    await addFeed(testFeed({ title: 'A' }))
    await waitAllShadowed()

    let user = userId.get()!
    getClient().node.connection.disconnect()
    await setTimeout(SETTLE)
    userId.set(undefined)
    await waitUntil(() => !client.get())
    await setTimeout(SETTLE)

    // The browser dropped the origin’s files, but kept `localStorage`,
    // so the tables are created empty again
    for (let file of ['app.sqlite', 'app.sqlite-shm', 'app.sqlite-wal']) {
      rmSync(join(dir, file), { force: true })
    }

    userId.set(user)
    await waitUntil(() => !!client.get())
    await waitUntil(() => !!lastReset.get())
    equal(lastReset.get()!.reason, 'lost-database')
  })

  test('re-downloads the data on the database error', async () => {
    await signUpCloudUser()
    await addFeed(testFeed({ title: 'A' }))
    await waitAllShadowed()

    let error = new Error('Broken database')
    expectWarning(() => {
      reportDatabaseError(error)
    }, [error])

    await waitUntil(() => !!lastReset.get())
    await waitUntil(async () => (await logTypes()).length === 0)
  })

  test('keeps the data when another tab made the database busy', async () => {
    await signUpCloudUser()
    await addFeed(testFeed({ title: 'A' }))
    await waitAllShadowed()

    lastReset.set(undefined)
    let error = new Error('SQLITE_BUSY: transaction was lost')
    expectWarning(() => {
      reportDatabaseError(error)
    }, [error])

    await setTimeout(SETTLE)
    equal(lastReset.get(), undefined)
    deepEqual(await logTypes(), ['shadow'])
  })

  test('uploads local data on the sign up', async () => {
    let credentials = generateCredentials()
    await startLocalUser(credentials)
    let feedId = await addFeed(testFeed({ title: 'A' }))
    await waitUntil(async () => (await logTypes()).length === 0)

    await signUpByPassword(credentials)
    await waitAllShadowed()

    deepEqual(await logTypes(), ['shadow'])
    equal((await getServerLogIds()).length, 1)
    let entries = await logEntries()
    equal(entries[0]![1].reasons.includes(`feeds/${feedId}`), true)
    deepEqual((await loadFeeds())[0]!.title, 'A')
  })

  test('uploads local data by a few transactions', async () => {
    let transactions = 0
    setupEnvironment({
      ...getTestEnvironment(),
      databaseCreator() {
        let driver = nodeDriver(join(dir, 'app.sqlite'))
        return openDb({
          ...driver,
          transaction(callback, opts) {
            transactions += 1
            return driver.transaction(callback, opts)
          }
        })
      },
      server: server!
    })
    let credentials = generateCredentials()
    await startLocalUser(credentials)
    let feedId = await addFeed(testFeed())
    for (let i = 0; i < 3; i++) {
      let posts = Array.from({ length: 100 }, (_, j) => {
        return testPost({ feedId, id: `${i}-${j}` })
      })
      await addPost(posts)
    }
    await changePost('0-0', { read: 1 })
    let stamps = await getTables().posts.meta('0-0')

    transactions = 0
    await signUpByPassword(credentials)
    await waitAllShadowed()

    ok(transactions < 50, `${transactions} transactions`)
    equal((await getServerLogIds()).length, 5)
    equal((await loadPosts()).length, 300)
    equal((await loadPost('0-0'))!.read, 1)
    deepEqual(await getTables().posts.meta('0-0'), stamps)
    let owners = (await logEntries()).filter(([, meta]) => {
      return meta.reasons.includes('posts/0-0/read')
    })
    deepEqual(
      owners.map(([, meta]) => meta.reasons),
      [['posts/0-0/read']]
    )
  })

  test('applies received actions by a few transactions', async () => {
    let transactions = 0
    setupEnvironment({
      ...getTestEnvironment(),
      databaseCreator() {
        let driver = nodeDriver(join(dir, 'app.sqlite'))
        return openDb({
          ...driver,
          transaction(callback, opts) {
            transactions += 1
            return driver.transaction(callback, opts)
          }
        })
      },
      server: server!
    })
    let credentials = await signUpCloudUser()
    let feedId = await addFeed(testFeed())
    await waitAllShadowed()
    let device = await connectOtherDevice(credentials)
    getClient().node.connection.disconnect()
    await setTimeout(SETTLE)

    for (let i = 0; i < 15; i++) {
      await device.process({
        records: Array.from({ length: 10 }, (_, j) => {
          return {
            feedId,
            id: `other-${i}-${j}`,
            originId: `other-${i}-${j}`,
            publishedAt: 1000,
            read: 0,
            reading: 'slow',
            title: 'A'
          }
        }),
        type: 'posts/created'
      })
    }
    for (let i = 0; i < 100; i++) {
      await device.process({
        fields: { read: 1 },
        id: `other-${i % 15}-${Math.floor(i / 15)}`,
        type: 'posts/changed'
      })
    }

    transactions = 0
    await getClient().node.connection.connect()
    await waitUntil(async () => (await logEntries()).length === 116)
    await waitAllShadowed()

    ok(transactions < 30, `${transactions} transactions`)
    let posts = await loadPosts()
    equal(posts.length, 150)
    equal(posts.filter(post => post.read === 1).length, 100)
    deepEqual(new Set(await logTypes()), new Set(['shadow']))
  })

  test('restarts the upload without duplicates on the server', async t => {
    // Browser keeps the client ID in localStorage between starts
    let original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    let saved = new Map<string, string>()
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => saved.get(key) ?? null,
        removeItem: (key: string) => saved.delete(key),
        setItem: (key: string, value: string) => saved.set(key, value)
      }
    })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, 'localStorage', original)
    })
    let credentials = generateCredentials()
    await startLocalUser(credentials)
    await addFeed(testFeed({ title: 'A' }))
    await signUpByPassword(credentials)
    await waitAllShadowed()
    let uploaded = await getServerLogIds()

    await restartClient(() => {
      uploadingLocalData.set(true)
      return Promise.resolve()
    })

    deepEqual(await getServerLogIds(), uploaded)
    equal(uploadingLocalData.get(), false)
  })

  test('waits for the upload of another tab and reloads', async t => {
    let credentials = generateCredentials()
    await startLocalUser(credentials)
    await addFeed(testFeed({ title: 'A' }))
    await signUpByPassword(credentials)
    await waitAllShadowed()
    let uploaded = await getServerLogIds()
    let restarts = spyOn(getEnvironment(), 'restartApp')
    t.after(() => {
      restarts.restore()
    })

    let finish!: () => void
    await restartClient(() => {
      void navigator.locks.request('slowreader:upload', () => {
        return new Promise<void>(resolve => {
          finish = resolve
        })
      })
      uploadingLocalData.set(true)
      return Promise.resolve()
    })
    equal((busy.get() || undefined)?.label, commonMessages.get().uploadingData)

    uploadingLocalData.set(false)
    finish()
    await waitUntil(() => restarts.callCount === 1)
    deepEqual(await getServerLogIds(), uploaded)
  })
})
