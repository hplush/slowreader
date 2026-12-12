import { deepEqual, equal, ok, rejects } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  addCategory,
  addFeed,
  addFilter,
  addPost,
  busy,
  cleanDatabase,
  commonMessages,
  database,
  fatal,
  freeDatabasePages,
  getClient,
  getCrdt,
  getDatabaseSize,
  hasCloud,
  loadCategories,
  loadFeeds,
  loadFilters,
  loadPost,
  loadPosts,
  setupEnvironment,
  testFeed,
  testPost
} from '../index.ts'
import { getTestEnvironment } from '../test.ts'
import {
  cleanClient,
  startClient,
  persistentDatabase,
  setTestUser,
  skipStateMigrations,
  waitUntil
} from './utils.ts'

describe('schema', () => {
  beforeEach(() => {
    startClient()
  })

  afterEach(async () => {
    await cleanClient()
  })

  test('tells that the database is created on the first start', async t => {
    t.after(skipStateMigrations())
    await cleanClient()
    setTestUser(false)
    // The test restarts the client and checks that the database was kept
    setupEnvironment({
      ...getTestEnvironment(),
      databaseCreator: persistentDatabase()
    })
    let labels: string[] = []
    t.after(
      busy.listen(value => {
        if (value) labels.push(value.label)
      })
    )

    setTestUser()
    await setTimeout(100)
    equal(labels.includes(commonMessages.get().creatingDatabase), true)

    // The hash of the tables’ schema is kept between the starts
    labels = []
    setTestUser(false)
    await setTimeout(100)
    setTestUser()
    await setTimeout(100)
    deepEqual([...new Set(labels)], [commonMessages.get().loadingData])
  })

  test('stops on the database from the newer app', async () => {
    await cleanClient()
    setTestUser(false)
    let creator = persistentDatabase()
    setupEnvironment({ ...getTestEnvironment(), databaseCreator: creator })
    setTestUser()
    await getCrdt().ready
    setTestUser(false)
    await setTimeout(100)

    let db = creator()
    await db.exec`
      UPDATE "logux_crdt" SET "value" = '1000' WHERE "key" = 'version'
    `
    await db.close()

    setTestUser()
    await getCrdt().ready
    deepEqual(fatal.get(), { type: 'outdated' })
  })

  test('converts the old tables by the migrations', async t => {
    await cleanClient()
    setTestUser(false)
    let creator = persistentDatabase()
    setupEnvironment({ ...getTestEnvironment(), databaseCreator: creator })
    setTestUser()
    let media = [{ type: 'image', url: 'https://example.com/a.png' }]
    let postId = await addPost(testPost({ media, publishedAt: 10, read: 1 }))
    // The first start writes the schema after the post was applied
    await getCrdt().ready
    setTestUser(false)
    await setTimeout(100)

    // Subprotocol 0 kept media as JSON string, read as 0 or 1, 1 had no sortedAt
    let db = creator()
    let [stored] = await db.select<{ value: string }>`
      SELECT "value" FROM "logux_crdt" WHERE "key" = 'schema'
    `
    let schema = JSON.parse(stored!.value) as {
      tables: Record<string, { columns: Record<string, object> }>
    }
    schema.tables.posts!.columns.media = { type: 'TEXT' }
    schema.tables.posts!.columns.read = { type: 'DOUBLE PRECISION' }
    delete schema.tables.posts!.columns.sortedAt
    await db.exec`
      UPDATE "logux_crdt" SET "value" = ${JSON.stringify(schema)}
      WHERE "key" = 'schema'
    `
    await db.exec`
      UPDATE "logux_crdt" SET "value" = '0' WHERE "key" = 'subprotocol'
    `
    await db.close()

    let labels = new Set<string>()
    let progress: (number | undefined)[] = []
    t.after(
      busy.listen(value => {
        if (value && getCrdt().status.get() === 'migrating') {
          labels.add(value.label)
          progress.push(value.progress)
        }
      })
    )
    setTestUser()
    let post = await loadPost(postId)
    deepEqual([...labels], [commonMessages.get().migratingDatabase])
    deepEqual(progress, [undefined, 1])
    deepEqual(post!.media, media)
    equal(post!.read, 1)
    equal(post!.sortedAt, 10)
  })

  test('converts the read flag of the old tables', async () => {
    await cleanClient()
    setTestUser(false)
    let creator = persistentDatabase()
    setupEnvironment({ ...getTestEnvironment(), databaseCreator: creator })
    setTestUser()
    let read = await addPost(testPost({ read: 1 }))
    let unread = await addPost(testPost())
    await getCrdt().ready
    setTestUser(false)
    await setTimeout(100)

    // Subprotocol 2 kept read as boolean and had no time of the reading
    let db = creator()
    let [stored] = await db.select<{ value: string }>`
      SELECT "value" FROM "logux_crdt" WHERE "key" = 'schema'
    `
    let schema = JSON.parse(stored!.value) as {
      tables: Record<string, { columns: Record<string, object> }>
    }
    schema.tables.posts!.columns.read = { type: 'BOOLEAN' }
    delete schema.tables.posts!.columns.readAt
    await db.exec`
      UPDATE "logux_crdt" SET "value" = ${JSON.stringify(schema)}
      WHERE "key" = 'schema'
    `
    await db.exec`
      UPDATE "logux_crdt" SET "value" = '2' WHERE "key" = 'subprotocol'
    `
    await db.close()

    setTestUser()
    equal((await loadPost(read))!.read, 1)
    equal((await loadPost(unread))!.read, 0)
  })

  test('rebuilds the tables without accounts’ columns', async () => {
    await cleanClient()
    setTestUser(false)
    let creator = persistentDatabase()
    setupEnvironment({ ...getTestEnvironment(), databaseCreator: creator })
    setTestUser()
    let feedId = await addFeed(testFeed())
    let postId = await addPost(testPost({ feedId }))
    await getCrdt().ready
    setTestUser(false)
    await setTimeout(100)

    // Tables before accounts had no accounts’ posts and required `feedId`
    let db = creator()
    let [stored] = await db.select<{ value: string }>`
      SELECT "value" FROM "logux_crdt" WHERE "key" = 'schema'
    `
    let schema = JSON.parse(stored!.value) as {
      tables: Record<string, { columns: Record<string, object> }>
    }
    let posts = schema.tables.posts!.columns
    posts.feedId = posts.originId!
    delete posts.accountId
    delete schema.tables.feeds!.columns.accountId
    delete schema.tables.accounts!.columns.lastOriginId
    await db.exec`
      UPDATE "logux_crdt" SET "value" = ${JSON.stringify(schema)}
      WHERE "key" = 'schema'
    `
    await db.close()

    setTestUser()
    let post = await loadPost(postId)
    equal(post!.feedId, feedId)
    equal(post!.accountId, null)
    equal((await loadFeeds())[0]!.accountId, null)
  })

  test('fills the missing reading of the post from another device', async () => {
    let feedId = await addFeed(testFeed())
    await getClient().log.add(
      {
        fields: { feedId, originId: 'origin', publishedAt: 1, read: 0 },
        id: 'post-from-old-client',
        type: 'posts/created'
      },
      { id: '1 10:old:1 0', reasons: ['test'], time: 1 }
    )
    await waitUntil(async () => !!(await loadPost('post-from-old-client')))
    equal((await loadPost('post-from-old-client'))!.reading, 'slow')
  })

  test('cleans all tables without stopping the database', async () => {
    let categoryId = await addCategory({ title: 'A' })
    let feedId = await addFeed(testFeed({ categoryId }))
    await addFilter({ action: 'fast', feedId, query: '"a"' })
    await addPost(testPost({ feedId }))

    await cleanDatabase()

    deepEqual(await loadCategories(), [])
    deepEqual(await loadFeeds(), [])
    deepEqual(await loadFilters(), [])
    deepEqual(await loadPosts(), [])

    await addCategory({ title: 'B' })
    deepEqual((await loadCategories()).length, 1)
  })

  test('returns the database size', async () => {
    let empty = await getDatabaseSize()
    ok(empty > 0)

    let feedId = await addFeed(testFeed())
    for (let batch = 0; batch < 5; batch++) {
      await addPost(
        Array.from({ length: 20 }, (_, i) => {
          return testPost({
            feedId,
            full: 'a'.repeat(4096),
            originId: `${batch}-${i}`
          })
        })
      )
    }

    let filled = await getDatabaseSize()
    ok(filled > empty)

    await cleanDatabase()
    // Deleted rows go to SQLite’s free list, the file shrinks only on VACUUM
    equal(await getDatabaseSize(), filled)
  })

  test('returns the space of deleted rows to the OS', async () => {
    let feedId = await addFeed(testFeed())
    for (let batch = 0; batch < 5; batch++) {
      await addPost(
        Array.from({ length: 20 }, (_, i) => {
          return testPost({
            feedId,
            full: 'a'.repeat(4096),
            originId: `${batch}-${i}`
          })
        })
      )
    }
    let filled = await getDatabaseSize()

    await cleanDatabase()
    equal(await getDatabaseSize(), filled)

    await freeDatabasePages()
    ok((await getDatabaseSize()) < filled)
  })

  test('does nothing without database', async () => {
    await cleanClient()
    await cleanDatabase()
    await freeDatabasePages()
  })

  test('ignores errors of the closed database', async () => {
    let db = database.get()!
    hasCloud.set(true)
    await waitUntil(() => database.get() !== db)
    await rejects(db.select`SELECT * FROM "filters"`)
  })

  test('drops all tables on sign-out', async () => {
    let categoryId = await addCategory({ title: 'A' })
    let feedId = await addFeed(testFeed({ categoryId }))
    await addFilter({ action: 'fast', feedId, query: '"a"' })
    await addPost(testPost({ feedId }))

    let db = database.get()!
    await getClient().clean()

    let tables = await db.select<{ name: string }>`
      SELECT "name" FROM "sqlite_master" WHERE "type" = 'table'
    `
    deepEqual(
      tables.map(row => row.name).filter(name => !name.startsWith('logux_')),
      []
    )
    let actions = await db.select<{ total: number }>`
      SELECT COUNT("added") AS "total" FROM "logux_log"
    `
    deepEqual(actions[0]!.total, 0)
  })
})
