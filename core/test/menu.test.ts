import { LoguxError } from '@logux/core'
import { openDb, type SqlParam } from '@nanostores/sql'
import { nodeDriver } from '@nanostores/sql/node'
import { cleanStores, keepMount } from 'nanostores'
import { deepEqual, equal, ok } from 'node:assert/strict'
import { rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  addAccount,
  addCategory,
  addFeed,
  addFilter,
  addPost,
  backRoute,
  busy,
  busyUntilMenuLoader,
  changeAccount,
  changeCategory,
  changeFeed,
  changeFilter,
  closedCategories,
  commonMessages,
  deleteAccount,
  deleteCategory,
  deleteFeed,
  deleteFilter,
  fastMenu,
  fastPostsCount,
  GENERAL_CATEGORY,
  getClient,
  getDatabase,
  getEnvironment,
  getTables,
  hasCloud,
  laterCount,
  type MenuItem,
  menuLoading,
  menuSlider,
  navbarMessages,
  nextMenuRoute,
  nextUnreadRoute,
  openableMenu,
  openCategory,
  pageNames,
  previousMenuRoute,
  setLayoutType,
  setupEnvironment,
  showReadFeeds,
  slowMenu,
  slowPostsCount,
  syncError,
  syncStatus,
  syncStatusType,
  testAccount,
  testFeed,
  testPost,
  toggleCategory,
  unreadFastMenu,
  userId,
  visibleFastMenu,
  visibleSlowMenu,
  waitLoading
} from '../index.ts'
import {
  cleanClient,
  startClient,
  expectWarning,
  getTestEnvironment,
  openRoute,
  setTestUser,
  waitFor,
  waitUntil
} from './utils.ts'

function emit(obj: any, event: string, ...args: any[]): void {
  obj.emitter.emit(event, ...args)
}

const GENERAL: MenuItem = { id: GENERAL_CATEGORY, title: '' }

describe('menu', () => {
  beforeEach(() => {
    startClient()
  })

  afterEach(async () => {
    await cleanClient()
  })

  test('points the slider to the route’s menu', async () => {
    let category1 = await addCategory({ title: '1' })
    let slow = await addFeed(
      testFeed({ categoryId: category1, reading: 'slow' })
    )
    let fastInFirst = await addFeed(
      testFeed({ categoryId: category1, reading: 'fast' })
    )
    await setTimeout(10)

    openRoute({ params: {}, route: 'welcome' })
    equal(menuSlider.get(), undefined)
    deepEqual(openableMenu.get(), { fast: false, slow: false })

    openRoute({ params: {}, route: 'menu' })
    equal(menuSlider.get(), 'other')

    openRoute({ params: {}, route: 'add' })
    equal(menuSlider.get(), 'other')

    openRoute({ params: { feed: slow }, route: 'slow' })
    equal(menuSlider.get(), 'slow')

    openRoute({ params: {}, route: 'fast' })
    equal(menuSlider.get(), 'fast')

    await addPost(testPost({ feedId: slow, reading: 'slow' }))
    await setTimeout(10)
    deepEqual(openableMenu.get(), { fast: false, slow: true })

    let fast = await addFeed(
      testFeed({ categoryId: await addCategory({ title: '2' }) })
    )
    await setTimeout(10)
    deepEqual(openableMenu.get(), { fast: false, slow: true })

    await addPost(testPost({ feedId: fast, reading: 'fast' }))
    await addPost(testPost({ feedId: fastInFirst, reading: 'fast' }))
    await setTimeout(10)
    deepEqual(openableMenu.get(), { fast: true, slow: true })
  })

  test('returns to the parent page on mobile', async () => {
    keepMount(backRoute)
    let category = await addCategory({ title: '1' })
    let slow = await addFeed(
      testFeed({ categoryId: category, reading: 'slow' })
    )
    await addPost(testPost({ feedId: slow, reading: 'slow' }))
    await setTimeout(10)

    openRoute({ params: {}, route: 'interface' })
    equal(backRoute.get(), undefined)

    setLayoutType('mobile')
    equal(backRoute.get(), 'menu')

    openRoute({ params: {}, route: 'add' })
    equal(backRoute.get(), 'menu')

    openRoute({ params: {}, route: 'menu' })
    equal(backRoute.get(), undefined)

    openRoute({ params: { feed: slow }, route: 'slow' })
    equal(backRoute.get(), 'slow')

    openRoute({ params: { category }, route: 'slow' })
    equal(backRoute.get(), 'slow')

    openRoute({ params: {}, route: 'slow' })
    equal(backRoute.get(), undefined)

    openRoute({ params: { category }, route: 'fast' })
    equal(backRoute.get(), undefined)

    let fast1 = await addFeed(testFeed({ categoryId: category }))
    let fast2 = await addFeed(
      testFeed({ categoryId: await addCategory({ title: '2' }) })
    )
    await addPost(testPost({ feedId: fast1, reading: 'fast' }))
    await addPost(testPost({ feedId: fast2, reading: 'fast' }))
    await setTimeout(10)
    equal(backRoute.get(), 'fast')
  })

  test('renders feeds menu', async () => {
    keepMount(fastMenu)
    keepMount(slowMenu)
    equal(menuLoading.get(), true)
    await waitLoading(menuLoading)

    equal(menuLoading.get(), false)
    deepEqual(slowMenu.get(), [])
    deepEqual(fastMenu.get(), [GENERAL])

    let idB = await addCategory({ title: 'B' })
    let feed1 = await addFeed(
      testFeed({ categoryId: idB, reading: 'slow', title: '1' })
    )
    await addFilter({
      action: 'fast',
      feedId: feed1,
      query: '"a"'
    })
    let idC = await addCategory({ title: 'C' })
    let feed2 = await addFeed(
      testFeed({ categoryId: idC, reading: 'slow', title: '2' })
    )
    await addFilter({
      action: 'slow',
      feedId: feed2,
      query: '"a"'
    })
    let idD = await addCategory({ title: 'D' })
    let feed3 = await addFeed(
      testFeed({ categoryId: idD, reading: 'slow', title: '3' })
    )
    await addPost(testPost({ feedId: feed3, reading: 'fast' }))
    let feed4 = await addFeed(testFeed({ reading: 'fast', title: '4' }))
    let feed5 = await addFeed(testFeed({ reading: 'slow', title: '5' }))
    let idA = await addCategory({ title: 'A' })
    await addFeed(testFeed({ categoryId: idA, reading: 'fast', title: '6' }))

    deepEqual(slowMenu.get(), [])
    deepEqual(fastMenu.get(), [
      GENERAL,
      { id: idA, title: 'A' },
      { id: idB, title: 'B' }
    ])

    await addPost(testPost({ feedId: feed2, reading: 'slow' }))
    await addPost(testPost({ feedId: feed4, reading: 'slow' }))
    await addPost(testPost({ feedId: feed5, reading: 'slow' }))
    await addPost(testPost({ feedId: feed5, reading: 'slow' }))
    await addPost(testPost({ feedId: feed5, read: 1, reading: 'slow' }))
    await addPost(testPost({ feedId: feed5, merged: true, reading: 'slow' }))
    deepEqual(slowMenu.get(), [
      [
        GENERAL,
        [
          [{ id: feed4, title: '4' }, 1],
          [{ id: feed5, title: '5' }, 2]
        ]
      ],
      [{ id: idC, title: 'C' }, [[{ id: feed2, title: '2' }, 1]]]
    ])
    deepEqual(fastMenu.get(), [
      GENERAL,
      { id: idA, title: 'A' },
      { id: idB, title: 'B' }
    ])

    await changeCategory(idA, { title: 'Z' })
    deepEqual(fastMenu.get(), [
      GENERAL,
      { id: idB, title: 'B' },
      { id: idA, title: 'Z' }
    ])

    await addPost(testPost({ feedId: 'unknown', reading: 'fast' }))
    await addPost(testPost({ feedId: 'unknown', reading: 'slow' }))
    let orphan = await addFeed(
      testFeed({ categoryId: 'unknown', reading: 'fast', title: '7' })
    )
    await addPost(testPost({ feedId: orphan, reading: 'slow' }))
    deepEqual(slowMenu.get(), [
      [
        GENERAL,
        [
          [{ id: feed4, title: '4' }, 1],
          [{ id: feed5, title: '5' }, 2]
        ]
      ],
      [{ id: idC, title: 'C' }, [[{ id: feed2, title: '2' }, 1]]]
    ])
    deepEqual(fastMenu.get(), [
      GENERAL,
      { id: idB, title: 'B' },
      { id: idA, title: 'Z' }
    ])
  })

  test('counts posts without reading post rows', async () => {
    await cleanClient()
    let queries: { params: SqlParam[]; query: string }[] = []
    startClient({
      databaseCreator() {
        let driver = nodeDriver(':memory:')
        return openDb({
          ...driver,
          subscribe(query, params, cb, onError) {
            queries.push({ params, query })
            return driver.subscribe(query, params, cb, onError)
          }
        })
      }
    })
    for (let store of [slowMenu, laterCount, fastPostsCount, slowPostsCount]) {
      keepMount(store)
    }
    await waitFor(laterCount, count => count !== undefined)
    await waitFor(fastPostsCount, count => count !== undefined)
    await waitFor(slowPostsCount, count => count !== undefined)
    await waitLoading(menuLoading)

    let counters = queries.filter(i => i.query.includes('"posts"'))
    equal(counters.length, 4)
    for (let { params, query } of counters) {
      let rows = await getDatabase().driver.select(
        `EXPLAIN QUERY PLAN ${query}`,
        params
      )
      let lines = rows
        .map(row => (row as { detail: string }).detail)
        .filter(line => / posts( |$)/.test(line))
      ok(lines.length > 0)
      for (let line of lines) {
        ok(!line.startsWith('SCAN'), `${line} in ${query}`)
        // Read later page has few posts, reading their rows is fast
        if (!query.includes('"later"')) {
          ok(line.includes('COVERING INDEX'), `${line} in ${query}`)
        }
      }
    }
  })

  test('shows read useful feeds by setting', async t => {
    keepMount(slowMenu)
    keepMount(visibleSlowMenu)
    await waitLoading(menuLoading)

    let idB = await addCategory({ title: 'B' })
    let read = await addFeed(
      testFeed({ categoryId: idB, reading: 'slow', title: '1' })
    )
    let unread = await addFeed(testFeed({ reading: 'slow', title: '2' }))
    await addFeed(testFeed({ reading: 'fast', title: '3' }))
    let filtered = await addFeed(testFeed({ reading: 'fast', title: '4' }))
    await addFilter({ action: 'slow', feedId: filtered, query: '"a"' })
    await setTimeout(10)
    deepEqual(visibleSlowMenu.get(), [])

    showReadFeeds.set(true)
    t.after(() => {
      showReadFeeds.set(false)
    })
    deepEqual(visibleSlowMenu.get(), [
      [
        GENERAL,
        [
          [{ id: unread, title: '2' }, 0],
          [{ id: filtered, title: '4' }, 0]
        ]
      ],
      [{ id: idB, title: 'B' }, [[{ id: read, title: '1' }, 0]]]
    ])
    deepEqual(openableMenu.get(), { fast: false, slow: false })

    keepMount(nextMenuRoute)
    keepMount(previousMenuRoute)
    let later = { params: {}, route: 'later' }
    openRoute({ params: {}, route: 'slow' })
    deepEqual(nextMenuRoute.get(), later)
    deepEqual(previousMenuRoute.get(), {
      params: { feed: read },
      route: 'slow'
    })
    openRoute({ params: { feed: unread }, route: 'slow' })
    deepEqual(nextMenuRoute.get(), {
      params: { feed: filtered },
      route: 'slow'
    })
    deepEqual(previousMenuRoute.get(), later)
    openRoute({ params: { feed: read }, route: 'slow' })
    deepEqual(nextMenuRoute.get(), later)
    openRoute({ params: { category: idB }, route: 'slow' })
    deepEqual(nextMenuRoute.get(), { params: { feed: read }, route: 'slow' })
    deepEqual(previousMenuRoute.get(), {
      params: { feed: filtered },
      route: 'slow'
    })
    toggleCategory(idB)
    t.after(() => {
      openCategory(idB)
    })
    openRoute({ params: {}, route: 'later' })
    deepEqual(previousMenuRoute.get(), {
      params: { category: idB },
      route: 'slow'
    })
    openRoute({ params: { feed: read }, route: 'slow' })
    deepEqual(nextMenuRoute.get(), later)
    openRoute({ params: { category: GENERAL_CATEGORY }, route: 'fast' })
    deepEqual(nextMenuRoute.get(), {
      params: { category: GENERAL_CATEGORY },
      route: 'fast'
    })
    openRoute({ params: {}, route: 'add' })
    equal(nextMenuRoute.get(), undefined)

    await addPost(testPost({ feedId: unread, reading: 'slow' }))
    deepEqual(visibleSlowMenu.get(), [
      [
        GENERAL,
        [
          [{ id: unread, title: '2' }, 1],
          [{ id: filtered, title: '4' }, 0]
        ]
      ],
      [{ id: idB, title: 'B' }, [[{ id: read, title: '1' }, 0]]]
    ])
    deepEqual(slowMenu.get(), [[GENERAL, [[{ id: unread, title: '2' }, 1]]]])

    showReadFeeds.set(false)
    equal(visibleSlowMenu.get(), slowMenu.get())
  })

  test('shows accounts in fast menu', async () => {
    keepMount(fastMenu)
    keepMount(slowMenu)
    keepMount(unreadFastMenu)
    await waitLoading(menuLoading)

    let idA = await addCategory({ title: 'A' })
    let idB = await addCategory({ title: 'B' })
    let accountId = await addAccount(testAccount({ categoryId: idA }))
    await addAccount({
      credentials: testAccount().credentials,
      handle: '@me@other.social',
      server: 'https://other.social',
      service: 'mastodon',
      title: 'Other',
      url: 'https://other.social/@me'
    })
    deepEqual(fastMenu.get(), [GENERAL, { id: idA, title: 'A' }])
    deepEqual(unreadFastMenu.get(), [])
    deepEqual(slowMenu.get(), [])

    await addPost(testPost({ accountId, feedId: null, read: 2 }))
    await addPost(testPost({ accountId, feedId: null, merged: true }))
    deepEqual(unreadFastMenu.get(), [])

    await addPost(testPost({ accountId, feedId: null, reading: 'fast' }))
    deepEqual(unreadFastMenu.get(), [{ id: idA, title: 'A' }])

    await changeAccount(accountId, { title: 'New' })
    await changeAccount(accountId, { categoryId: idB })
    deepEqual(fastMenu.get(), [GENERAL, { id: idB, title: 'B' }])
    deepEqual(unreadFastMenu.get(), [{ id: idB, title: 'B' }])

    await deleteAccount(accountId)
    deepEqual(fastMenu.get(), [GENERAL])
    deepEqual(unreadFastMenu.get(), [])
  })

  test('takes category and reading of feeds from account', async () => {
    keepMount(fastMenu)
    keepMount(slowMenu)
    await waitLoading(menuLoading)

    let idA = await addCategory({ title: 'A' })
    let idB = await addCategory({ title: 'B' })
    let accountId = await addAccount(
      testAccount({ categoryId: idA, reading: 'slow' })
    )
    let other = await addAccount(
      testAccount({ categoryId: idB, reading: 'slow' })
    )
    let feed = await addFeed(
      testFeed({ accountId, categoryId: null, reading: null, title: 'Feed' })
    )
    await addPost(testPost({ feedId: feed, reading: 'slow' }))
    deepEqual(fastMenu.get(), [
      { id: idA, title: 'A' },
      { id: idB, title: 'B' }
    ])
    deepEqual(slowMenu.get(), [
      [{ id: idA, title: 'A' }, [[{ id: feed, title: 'Feed' }, 1]]]
    ])

    await changeAccount(accountId, { categoryId: idB })
    deepEqual(slowMenu.get(), [
      [{ id: idB, title: 'B' }, [[{ id: feed, title: 'Feed' }, 1]]]
    ])

    await changeFeed(feed, { categoryId: idA })
    deepEqual(slowMenu.get(), [
      [{ id: idA, title: 'A' }, [[{ id: feed, title: 'Feed' }, 1]]]
    ])

    await changeFeed(feed, { accountId: other, categoryId: null })
    deepEqual(slowMenu.get(), [
      [{ id: idB, title: 'B' }, [[{ id: feed, title: 'Feed' }, 1]]]
    ])
    let sorted = slowMenu.get()
    await changeFeed(feed, { accountId: other, avatar: null, reading: null })
    equal(slowMenu.get(), sorted)

    await deleteAccount(accountId)
    await deleteAccount(other)
    deepEqual(fastMenu.get(), [GENERAL])
  })

  test('shows category of fast account feeds in fast menu', async () => {
    keepMount(fastMenu)
    await waitLoading(menuLoading)

    let category = await addCategory({ title: 'A' })
    let accountId = await addAccount(testAccount({ reading: 'slow' }))
    await addFeed(testFeed({ accountId, categoryId: category, reading: null }))
    deepEqual(fastMenu.get(), [GENERAL])

    await changeAccount(accountId, { reading: 'fast' })
    deepEqual(fastMenu.get(), [GENERAL, { id: category, title: 'A' }])
    await changeAccount(accountId, { title: 'Other' })
    deepEqual(fastMenu.get(), [GENERAL, { id: category, title: 'A' }])
  })

  test('ignores posts with a broken reading', async () => {
    keepMount(slowMenu)
    await waitLoading(menuLoading)

    let category = await addCategory({ title: 'A' })
    let feed = await addFeed(
      testFeed({ categoryId: category, reading: 'slow', title: 'Feed' })
    )
    await addPost(testPost({ feedId: feed, reading: 'slow' }))

    // Old clients and hand-made backups could add posts without the field
    await getDatabase().exec`
      INSERT INTO "posts" ("id", "feedId", "read") VALUES ('broken', ${feed}, 0)
    `

    await waitUntil(() => slowMenu.get().length > 0)
    deepEqual(slowMenu.get(), [
      [{ id: category, title: 'A' }, [[{ id: feed, title: 'Feed' }, 1]]]
    ])
  })

  test('updates menu on feed and category changes', async () => {
    keepMount(fastMenu)
    keepMount(slowMenu)
    await waitLoading(menuLoading)

    let idA = await addCategory({ title: 'A' })
    let idB = await addCategory({ title: 'B' })
    let feed1 = await addFeed(
      testFeed({ categoryId: idA, reading: 'slow', title: 'Feed 1' })
    )
    let feed2 = await addFeed(
      testFeed({ categoryId: idA, reading: 'slow', title: 'Feed 2' })
    )
    await addPost(testPost({ feedId: feed1, reading: 'slow' }))
    await addPost(testPost({ feedId: feed2, reading: 'slow' }))

    deepEqual(fastMenu.get(), [GENERAL])
    deepEqual(slowMenu.get(), [
      [
        { id: idA, title: 'A' },
        [
          [{ id: feed1, title: 'Feed 1' }, 1],
          [{ id: feed2, title: 'Feed 2' }, 1]
        ]
      ]
    ])

    await changeFeed(feed1, { title: 'Feed 3' })
    deepEqual(slowMenu.get(), [
      [
        { id: idA, title: 'A' },
        [
          [{ id: feed2, title: 'Feed 2' }, 1],
          [{ id: feed1, title: 'Feed 3' }, 1]
        ]
      ]
    ])

    let sorted = slowMenu.get()
    await changeFeed(feed1, { title: 'Feed 3' })
    equal(slowMenu.get(), sorted)

    await changeFeed(feed1, { lastOriginId: '1', refreshedAt: 1000 })
    equal(slowMenu.get(), sorted)

    await changeFeed(feed1, { categoryId: idB })
    deepEqual(slowMenu.get(), [
      [{ id: idA, title: 'A' }, [[{ id: feed2, title: 'Feed 2' }, 1]]],
      [{ id: idB, title: 'B' }, [[{ id: feed1, title: 'Feed 3' }, 1]]]
    ])

    await changeFeed([feed1, feed2], {
      categoryId: GENERAL_CATEGORY,
      title: 'Feed 4'
    })
    deepEqual(slowMenu.get(), [
      [
        GENERAL,
        [
          [{ id: feed1, title: 'Feed 4' }, 1],
          [{ id: feed2, title: 'Feed 4' }, 1]
        ]
      ]
    ])

    await changeFeed(feed1, { categoryId: idB, reading: 'fast' })
    deepEqual(fastMenu.get(), [{ id: idB, title: 'B' }])

    await changeFeed(feed1, { reading: 'slow' })
    deepEqual(fastMenu.get(), [GENERAL])

    await changeFeed('unknown', { title: 'Unknown' })
    await deleteFeed(feed1)
    await deleteFeed(feed1)
    deepEqual(slowMenu.get(), [
      [GENERAL, [[{ id: feed2, title: 'Feed 4' }, 1]]]
    ])

    let general = slowMenu.get()
    await changeCategory(idB, { reader: 'list' })
    equal(slowMenu.get(), general)

    await deleteCategory(idA)
    deepEqual(slowMenu.get(), [
      [GENERAL, [[{ id: feed2, title: 'Feed 4' }, 1]]]
    ])

    let deleted = slowMenu.get()
    await deleteCategory(idA)
    await changeCategory(idA, { title: 'Deleted' })
    equal(slowMenu.get(), deleted)
  })

  test('shows feed avatars', async () => {
    keepMount(slowMenu)
    await waitLoading(menuLoading)

    let feed1 = await addFeed(
      testFeed({ avatar: 'https://a.com/1.svg', reading: 'slow', title: '1' })
    )
    let feed2 = await addFeed(
      testFeed({ loader: 'mastodon', reading: 'slow', title: '2' })
    )
    await addPost(testPost({ feedId: feed1, reading: 'slow' }))
    await addPost(testPost({ feedId: feed2, reading: 'slow' }))
    deepEqual(slowMenu.get(), [
      [
        GENERAL,
        [
          [{ avatar: 'https://a.com/1.svg', id: feed1, title: '1' }, 1],
          [{ id: feed2, round: true, title: '2' }, 1]
        ]
      ]
    ])

    let before = slowMenu.get()
    await changeFeed(feed1, { avatar: 'https://a.com/1.svg' })
    equal(slowMenu.get(), before)

    await changeFeed(feed1, { avatar: null })
    await changeFeed(feed2, { avatar: 'https://a.com/2.png' })
    deepEqual(slowMenu.get(), [
      [
        GENERAL,
        [
          [{ id: feed1, title: '1' }, 1],
          [
            {
              avatar: 'https://a.com/2.png',
              id: feed2,
              round: true,
              title: '2'
            },
            1
          ]
        ]
      ]
    ])

    await deleteFeed(feed2)
    deepEqual(slowMenu.get(), [[GENERAL, [[{ id: feed1, title: '1' }, 1]]]])
  })

  test('updates menu on filter changes', async () => {
    keepMount(fastMenu)
    keepMount(slowMenu)
    await waitLoading(menuLoading)

    let idA = await addCategory({ title: 'A' })
    let idB = await addCategory({ title: 'B' })
    let feed1 = await addFeed(
      testFeed({ categoryId: idA, reading: 'slow', title: 'Feed 1' })
    )
    let feed2 = await addFeed(
      testFeed({ categoryId: idB, reading: 'slow', title: 'Feed 2' })
    )
    deepEqual(fastMenu.get(), [GENERAL])

    let filter = await addFilter({
      action: 'fast',
      feedId: feed1,
      query: '"a"'
    })
    deepEqual(fastMenu.get(), [{ id: idA, title: 'A' }])

    let fast = fastMenu.get()
    await changeFilter(filter, { query: '"b"' })
    equal(fastMenu.get(), fast)

    await changeFilter(filter, { feedId: feed2 })
    deepEqual(fastMenu.get(), [{ id: idB, title: 'B' }])

    await changeFilter(filter, { action: 'slow' })
    deepEqual(fastMenu.get(), [GENERAL])

    await changeFilter('unknown', { action: 'fast' })
    deepEqual(fastMenu.get(), [GENERAL])

    await changeFilter(filter, { action: 'fast' })
    deepEqual(fastMenu.get(), [{ id: idB, title: 'B' }])

    await deleteFilter(filter)
    deepEqual(fastMenu.get(), [GENERAL])

    let empty = fastMenu.get()
    await deleteFilter(filter)
    equal(fastMenu.get(), empty)

    await addFilter({ action: 'fast', query: '"a"' })
    deepEqual(fastMenu.get(), [GENERAL])
  })

  test('hides read categories in fast menu', async t => {
    keepMount(visibleFastMenu)
    await waitLoading(menuLoading)

    let idA = await addCategory({ title: 'A' })
    let idB = await addCategory({ title: 'B' })
    let feed = await addFeed(testFeed({ categoryId: idA, reading: 'fast' }))
    await addFeed(testFeed({ categoryId: idB, reading: 'fast' }))
    await addPost(testPost({ feedId: feed, reading: 'fast' }))
    await setTimeout(10)
    deepEqual(visibleFastMenu.get(), [{ id: idA, title: 'A' }])

    showReadFeeds.set(true)
    t.after(() => {
      showReadFeeds.set(false)
    })
    deepEqual(visibleFastMenu.get(), [
      { id: idA, title: 'A' },
      { id: idB, title: 'B' }
    ])
  })

  test('shows categories with fast posts without fast feeds', async t => {
    keepMount(visibleFastMenu)
    await waitLoading(menuLoading)

    let idA = await addCategory({ title: 'A' })
    let idB = await addCategory({ title: 'B' })
    let idC = await addCategory({ title: 'C' })
    let fast = await addFeed(testFeed({ categoryId: idA, reading: 'fast' }))
    await addFeed(testFeed({ categoryId: idB, reading: 'slow' }))
    let moved = await addFeed(testFeed({ categoryId: idC, reading: 'slow' }))
    await addPost(testPost({ feedId: fast, reading: 'fast' }))
    await addPost(testPost({ feedId: moved, reading: 'fast' }))
    await setTimeout(10)
    deepEqual(visibleFastMenu.get(), [
      { id: idA, title: 'A' },
      { id: idC, title: 'C' }
    ])
    deepEqual(nextUnreadRoute('fast', { categoryId: idA }), {
      params: { category: idC },
      route: 'fast'
    })

    showReadFeeds.set(true)
    t.after(() => {
      showReadFeeds.set(false)
    })
    deepEqual(visibleFastMenu.get(), [
      { id: idA, title: 'A' },
      { id: idC, title: 'C' }
    ])
  })

  test('reduces batch actions', async () => {
    keepMount(fastMenu)
    keepMount(slowMenu)
    await waitLoading(menuLoading)

    let [idA, idB] = await getTables().categories.create([
      { title: 'A' },
      { title: 'B' }
    ])
    let [feed1, feed2] = await getTables().feeds.create([
      testFeed({ categoryId: idA, reading: 'fast', title: 'Feed 1' }),
      testFeed({ categoryId: idB!, reading: 'slow', title: 'Feed 2' })
    ])
    await addPost(testPost({ feedId: feed2!, reading: 'slow' }))

    deepEqual(fastMenu.get(), [{ id: idA, title: 'A' }])
    deepEqual(slowMenu.get(), [
      [{ id: idB, title: 'B' }, [[{ id: feed2, title: 'Feed 2' }, 1]]]
    ])

    await getTables().feeds.delete([feed1!, feed2!])
    await getTables().categories.delete([idA!, idB!])
    deepEqual(fastMenu.get(), [GENERAL])
    deepEqual(slowMenu.get(), [])
  })

  test('ignores actions re-sent by the server', async () => {
    keepMount(slowMenu)
    await waitLoading(menuLoading)

    let category = await addCategory({ title: 'A' })
    let feed = await addFeed(
      testFeed({ categoryId: category, reading: 'slow', title: 'Feed' })
    )
    await addPost(testPost({ feedId: feed, reading: 'slow' }))

    // The body of the shadowed action is not in the log anymore,
    // so the re-sent action is added to the log again
    await getClient().log.add({
      fields: { categoryId: category, reading: 'slow', title: 'Feed' },
      id: feed,
      type: 'feeds/created'
    })
    await setTimeout(10)

    deepEqual(slowMenu.get(), [
      [{ id: category, title: 'A' }, [[{ id: feed, title: 'Feed' }, 1]]]
    ])
  })

  test('keeps the assigned category when feed creation repeats', async () => {
    keepMount(slowMenu)
    await waitLoading(menuLoading)

    let category = await addCategory({ title: 'A' })
    let accountId = await addAccount(testAccount({ service: 'telegram' }))
    let feed = await addFeed(
      testFeed({
        accountId,
        categoryId: null,
        loader: 'telegram',
        reading: null,
        title: 'Feed'
      })
    )
    await changeFeed(feed, { categoryId: category, reading: 'slow' })
    await addPost(testPost({ feedId: feed, reading: 'slow' }))

    await getClient().log.add({
      records: [{ accountId, id: feed, loader: 'telegram', title: 'Feed' }],
      type: 'feeds/created'
    })
    await setTimeout(10)

    deepEqual(slowMenu.get(), [
      [
        { id: category, title: 'A' },
        [[{ id: feed, round: true, title: 'Feed' }, 1]]
      ]
    ])
  })

  test('loads menu from the storage', async () => {
    await cleanClient()
    setTestUser(false)
    setupEnvironment(getTestEnvironment())
    let storage = getEnvironment().persistentStore
    storage['logux:reducer:slowreader:menu'] = '7'
    storage['slowreader:menu'] = JSON.stringify({
      accounts: {},
      avatars: {},
      categories: [['category', 'From Storage']],
      feedAccount: {},
      feedCategory: { feed: 'category' },
      feedReading: { feed: 'fast' },
      feeds: [['feed', 'Feed']],
      filters: {},
      round: {}
    })
    setTestUser()

    keepMount(fastMenu)
    keepMount(slowMenu)
    await waitLoading(menuLoading)
    deepEqual(fastMenu.get(), [{ id: 'category', title: 'From Storage' }])
  })

  test('rebuilds menu from the log on new version', async () => {
    await cleanClient()
    setTestUser(false)
    let file = join(tmpdir(), `slowreader-menu-${process.pid}.sqlite`)
    rmSync(file, { force: true })
    try {
      startClient({ databaseCreator: () => openDb(nodeDriver(file)) })
      keepMount(fastMenu)
      keepMount(slowMenu)
      await waitLoading(menuLoading)

      let category = await addCategory({ title: 'A' })
      await addFeed(
        testFeed({ categoryId: category, reading: 'fast', title: 'Feed' })
      )
      deepEqual(fastMenu.get(), [{ id: category, title: 'A' }])

      userId.set(undefined)
      cleanStores(menuLoading, slowMenu, fastMenu)
      await setTimeout(100)

      getEnvironment().persistentStore['logux:reducer:slowreader:menu'] = '0'
      setTestUser()
      keepMount(fastMenu)
      keepMount(slowMenu)
      await waitLoading(menuLoading)
      deepEqual(fastMenu.get(), [{ id: category, title: 'A' }])
    } finally {
      await cleanClient()
      await setTimeout(100)
      rmSync(file, { force: true })
    }
  })

  test('keeps the moved feed after the rebuild from the tables', async () => {
    await cleanClient()
    setTestUser(false)
    let file = join(tmpdir(), `slowreader-moved-${process.pid}.sqlite`)
    rmSync(file, { force: true })
    try {
      startClient({ databaseCreator: () => openDb(nodeDriver(file)) })
      keepMount(fastMenu)
      keepMount(slowMenu)
      await waitLoading(menuLoading)

      let first = await addCategory({ title: 'A' })
      let second = await addCategory({ title: 'B' })
      let feed = await addFeed(
        testFeed({ categoryId: first, reading: 'fast', title: 'Feed' })
      )
      await changeFeed(feed, { categoryId: second })
      deepEqual(fastMenu.get(), [{ id: second, title: 'B' }])

      userId.set(undefined)
      cleanStores(menuLoading, slowMenu, fastMenu)
      await setTimeout(100)

      // The feed is restored as created in the first category
      // and changed to the second one later
      let storage = getEnvironment().persistentStore
      delete storage['slowreader:menu']
      storage['logux:reducer:slowreader:menu'] = '0'
      setTestUser()
      keepMount(fastMenu)
      keepMount(slowMenu)
      await waitLoading(menuLoading)
      await waitUntil(() => fastMenu.get()[0]?.id === second)

      deepEqual(fastMenu.get(), [{ id: second, title: 'B' }])
    } finally {
      await cleanClient()
      await setTimeout(100)
      rmSync(file, { force: true })
    }
  })

  test('rebuilds menu from the tables when the state was lost', async () => {
    await cleanClient()
    setTestUser(false)
    let file = join(tmpdir(), `slowreader-lost-${process.pid}.sqlite`)
    rmSync(file, { force: true })
    try {
      startClient({ databaseCreator: () => openDb(nodeDriver(file)) })
      keepMount(fastMenu)
      keepMount(slowMenu)
      await waitLoading(menuLoading)

      let category = await addCategory({ title: 'A' })
      let feed = await addFeed(
        testFeed({ categoryId: category, reading: 'slow', title: 'Feed' })
      )
      await addPost(testPost({ feedId: feed, reading: 'slow' }))

      userId.set(undefined)
      cleanStores(menuLoading, slowMenu, fastMenu)
      await setTimeout(100)

      // The actions were applied to the tables by the tab, which was closed
      // before the reducer got them
      let storage = getEnvironment().persistentStore
      delete storage['slowreader:menu']
      storage['logux:reducer:slowreader:menu'] = '7'
      setTestUser()
      keepMount(fastMenu)
      keepMount(slowMenu)
      await waitLoading(menuLoading)
      await waitUntil(() => slowMenu.get().length > 0)

      deepEqual(slowMenu.get(), [
        [{ id: category, title: 'A' }, [[{ id: feed, title: 'Feed' }, 1]]]
      ])
      equal(storage['logux:reducer:slowreader:menu'], '7')
    } finally {
      await cleanClient()
      await setTimeout(100)
      rmSync(file, { force: true })
    }
  })

  test('has helper to block app while menu is loading', async () => {
    busyUntilMenuLoader()
    deepEqual(busy.get(), {
      blocking: false,
      label: commonMessages.get().loadingData,
      progress: undefined
    })
    await setTimeout(10)
    equal(busy.get(), false)
    equal(menuLoading.get(), false)
  })

  test('has helper which is ready for no client', async () => {
    await cleanClient()
    await busyUntilMenuLoader()
  })

  test('tracks closed categories', async () => {
    deepEqual([...closedCategories.get()], [])
    let idA = await addCategory({ title: 'A' })
    toggleCategory(idA)
    deepEqual([...closedCategories.get()], [idA])
    let idB = await addCategory({ title: 'B' })
    toggleCategory(idB)
    deepEqual([...closedCategories.get()], [idA, idB])
    toggleCategory(idA)
    deepEqual([...closedCategories.get()], [idB])

    toggleCategory(idA)
    openCategory(idB)
    deepEqual([...closedCategories.get()], [idA])
  })

  test('has sync status', async t => {
    t.after(syncStatus.listen(() => {}))
    t.after(syncStatusType.listen(() => {}))
    equal(syncStatus.get(), 'disconnected')
    equal(syncStatusType.get(), 'other')

    syncStatus.set('wait')
    equal(syncStatusType.get(), 'wait')

    let wrongFormat = new LoguxError('wrong-format', 'test error')
    await expectWarning(async () => {
      emit(getClient().node, 'error', wrongFormat)
      await setTimeout(10)
    }, [wrongFormat])
    equal(syncStatus.get(), 'error')
    equal(syncError.get(), 'Wrong message format in test error')

    syncStatus.set('disconnected')
    getClient().log.add(
      { action: { type: 'some' }, reason: 'denied', type: 'logux/undo' },
      { id: '0 server:0 0' }
    )
    await setTimeout(10)
    equal(syncStatus.get(), 'error')
    equal(syncStatusType.get(), 'error')
    equal(syncError.get(), 'some')

    await cleanClient()
    equal(syncStatus.get(), 'local')
    equal(syncStatusType.get(), 'other')
  })

  test('names cloud and storage by cloud account', () => {
    let t = navbarMessages.get()
    hasCloud.set(false)
    equal(pageNames.get().cloud, t.cloudBackup)
    equal(pageNames.get().storage, t.storageAndSignOut)
    equal(pageNames.get().add, t.add)

    hasCloud.set(true)
    equal(pageNames.get().cloud, t.cloudAccount)
    equal(pageNames.get().storage, t.storage)
  })
})
