import { keepMount } from 'nanostores'
import { deepEqual, equal, notEqual } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  addCategory,
  addFeed,
  addPost,
  busy,
  busyUntilMenuLoader,
  COACH_FEED,
  changeRead,
  changeReader,
  clock,
  closedCategories,
  encryptionKey,
  generalReader,
  nightLock,
  GENERAL_CATEGORY,
  isDemo,
  loadFeed,
  loadPost,
  menuLoading,
  moveToLater,
  nextUnreadRoute,
  openableMenu,
  returnFromLater,
  router,
  setLayoutType,
  solveNightTask,
  testFeed,
  testPost,
  trackSeen,
  userId,
  waitLoading
} from '../../index.ts'
import {
  cleanClient,
  delayedDatabase,
  startClient,
  ensureReader,
  openPage,
  persistentDatabase,
  openRoute,
  setTestUser,
  nextPagination,
  waitUntil
} from '../utils.ts'

describe('feeds page', () => {
  beforeEach(() => {
    startClient({ databaseCreator: persistentDatabase() })
  })

  afterEach(async () => {
    openRoute({ params: {}, route: 'about' })
    nightLock.set({ enabled: false, from: 23, to: 7 })
    generalReader.set('feed')
    await cleanClient()
  })

  test('redirects', async () => {
    busyUntilMenuLoader()
    await waitLoading(busy)

    let page = openPage({
      params: {},
      route: 'slow'
    })
    equal(page.params.category.get(), undefined)
    equal(page.params.feed.get(), undefined)
    await waitLoading(page.loading)
    equal(page.posts.get()!.name, 'welcome')

    page = openPage({
      params: {},
      route: 'fast'
    })
    equal(page.params.category.get(), undefined)
    await waitLoading(page.loading)
    equal(page.posts.get()!.name, 'welcome')

    let category1 = await addCategory({ title: 'A1' })
    let category2 = await addCategory({ title: 'A2' })
    let feed1 = await addFeed(
      testFeed({ categoryId: category1, reading: 'fast' })
    )
    let feed2 = await addFeed(
      testFeed({ categoryId: category2, reading: 'slow' })
    )

    page = openPage({
      params: {},
      route: 'slow'
    })
    equal(page.params.category.get(), undefined)
    equal(page.params.feed.get(), undefined)
    await waitLoading(page.loading)
    equal(page.posts.get()!.name, 'empty')

    page = openPage({
      params: {},
      route: 'fast'
    })
    equal(page.params.category.get(), undefined)
    equal(page.params.feed.get(), undefined)
    await waitLoading(page.loading)
    equal(page.posts.get()!.name, 'empty')

    await addPost(testPost({ feedId: feed2, reading: 'slow' }))
    await addPost(testPost({ feedId: feed1, reading: 'fast' }))

    page = openPage({
      params: {},
      route: 'slow'
    })
    equal(page.params.category.get(), undefined)
    equal(page.params.feed.get(), feed2)
    equal(page.loading.get(), true)
    await waitLoading(page.loading)
    equal(page.posts.get()!.name, 'feed')

    page = openPage({
      params: {},
      route: 'fast'
    })
    equal(page.params.category.get(), category1)
    equal(page.params.feed.get(), undefined)
    equal(page.loading.get(), true)
    await waitLoading(page.loading)
    equal(page.posts.get()!.name, 'feed')
  })

  test('redirects when the menu was loaded after the page', async () => {
    busyUntilMenuLoader()
    await waitLoading(busy)
    let category = await addCategory({ title: 'A' })
    let feed = await addFeed(
      testFeed({ categoryId: category, reading: 'slow' })
    )
    await addPost(testPost({ feedId: feed, reading: 'slow' }))
    await setTimeout(10)

    // On the app start the page is created before the menu was counted
    userId.set(undefined)
    await setTimeout(10)
    setTestUser()
    equal(menuLoading.get(), true)

    let page = openPage({
      params: {},
      route: 'slow'
    })
    equal(page.params.feed.get(), undefined)

    await waitLoading(page.loading)
    equal(page.params.feed.get(), feed)
    equal(page.posts.get()!.name, 'feed')
  })

  test('opens the feed from URL before the encryption key', async () => {
    busyUntilMenuLoader()
    await waitLoading(busy)
    let category = await addCategory({ title: 'A' })
    let feed = await addFeed(
      testFeed({ categoryId: category, reading: 'slow' })
    )
    await addPost(testPost({ feedId: feed, reading: 'slow' }))
    await setTimeout(10)

    // The app loads the key from IndexedDB after the URL was parsed
    let key = encryptionKey.get()
    encryptionKey.set(undefined)
    await setTimeout(10)
    let page = openPage({
      params: { feed },
      route: 'slow'
    })
    equal(page.feed.get(), undefined)

    encryptionKey.set(key)
    await waitLoading(page.loading)
    equal(page.feed.get()?.id, feed)
    trackSeen(feed, 2)
    await waitUntil(() => page.feedStats.get()?.seen === 2)
    equal(page.feedStats.get()!.max, 2)
    equal(page.posts.get()!.name, 'feed')
  })

  test('has no stats for coach feed', async () => {
    busyUntilMenuLoader()
    await waitLoading(busy)
    let categoryId = await addCategory({ title: 'Slow Reader' })
    await addFeed(
      testFeed({
        categoryId,
        id: COACH_FEED,
        loader: 'coach',
        reading: 'slow',
        url: 'slowreader:coach'
      })
    )
    await addPost(testPost({ feedId: COACH_FEED, reading: 'slow' }))
    let page = openPage({ params: { feed: COACH_FEED }, route: 'slow' })
    await waitLoading(page.loading)
    equal(page.feed.get()?.id, COACH_FEED)
    trackSeen(COACH_FEED, 2)
    await setTimeout(50)
    equal(page.feedStats.get(), undefined)
  })

  test('shows the menu instead of the redirect outside of the desktop', async () => {
    setLayoutType('mobile')
    busyUntilMenuLoader()
    await waitLoading(busy)
    let category1 = await addCategory({ title: 'A1' })
    let feed = await addFeed(
      testFeed({ categoryId: category1, reading: 'slow' })
    )
    let fast1 = await addFeed(
      testFeed({ categoryId: category1, reading: 'fast' })
    )
    await addPost(testPost({ feedId: feed, reading: 'slow' }))
    await setTimeout(10)

    let page = openPage({
      params: {},
      route: 'slow'
    })
    equal(page.menu.get(), true)
    equal(page.params.feed.get(), undefined)
    equal(page.loading.get(), false)
    equal(page.posts.get(), undefined)

    // The only category has nothing to choose from
    page = openPage({
      params: {},
      route: 'fast'
    })
    equal(page.menu.get(), false)
    equal(page.params.category.get(), undefined)

    let fast2 = await addFeed(
      testFeed({ categoryId: await addCategory({ title: 'A2' }) })
    )
    await addPost(testPost({ feedId: fast1, reading: 'fast' }))
    await addPost(testPost({ feedId: fast2, reading: 'fast' }))
    await setTimeout(10)
    page = openPage({
      params: {},
      route: 'fast'
    })
    equal(page.menu.get(), true)
    equal(page.params.category.get(), undefined)

    // The feed from the menu hides it
    page = openPage({
      params: { feed },
      route: 'slow'
    })
    equal(page.menu.get(), false)
    await waitLoading(page.loading)
    equal(page.posts.get()!.name, 'feed')
  })

  test('opens the next feed after the last page was read', async () => {
    busyUntilMenuLoader()
    await waitLoading(busy)
    let category = await addCategory({ title: 'A' })
    let feed1 = await addFeed(
      testFeed({ categoryId: category, reader: 'list', title: 'F1' })
    )
    let feed2 = await addFeed(
      testFeed({ categoryId: category, reader: 'list', title: 'F2' })
    )
    let feed3 = await addFeed(
      testFeed({ categoryId: category, reader: 'list', title: 'F3' })
    )
    let feed4 = await addFeed(
      testFeed({
        categoryId: await addCategory({ title: 'B' }),
        reader: 'list',
        title: 'F4'
      })
    )
    for (let feedId of [feed1, feed2, feed3, feed4]) {
      await addPost(testPost({ feedId, reading: 'slow' }))
    }
    await setTimeout(10)

    let page = openPage({ params: { feed: feed2 }, route: 'slow' })
    for (let next of [feed3, feed1, feed4]) {
      await waitLoading(page.loading)
      await ensureReader(page.posts, 'list').readPage()
      await setTimeout(10)
      equal(page.params.feed.get(), next)
      equal(page.posts.get()!.name, 'list')
    }
  })

  test('reopens the feed with posts loaded during the reading', async () => {
    busyUntilMenuLoader()
    await waitLoading(busy)
    let category = await addCategory({ title: 'A' })
    let feed = await addFeed(
      testFeed({ categoryId: category, reader: 'list', title: 'F' })
    )
    await addPost(testPost({ feedId: feed, reading: 'slow' }))
    await setTimeout(10)

    let page = openPage({ params: { feed }, route: 'slow' })
    await waitLoading(page.loading)
    let fresh = await addPost(testPost({ feedId: feed, reading: 'slow' }))
    await setTimeout(10)
    await ensureReader(page.posts, 'list').readPage()
    await setTimeout(10)

    equal(page.params.feed.get(), feed)
    let reader = ensureReader(page.posts, 'list')
    await waitLoading(reader.loading)
    deepEqual(
      reader.list.get().map(post => post.id),
      [fresh]
    )
  })

  test('opens closed category instead of its next feed', async t => {
    busyUntilMenuLoader()
    await waitLoading(busy)
    let open = await addCategory({ title: 'A' })
    let closed = await addCategory({ title: 'B' })
    let feed1 = await addFeed(
      testFeed({ categoryId: open, reader: 'list', title: 'F1' })
    )
    let feed2 = await addFeed(testFeed({ categoryId: closed, title: 'F2' }))
    for (let feedId of [feed1, feed2]) {
      await addPost(testPost({ feedId, reading: 'slow' }))
    }
    closedCategories.set(new Set([closed]))
    t.after(() => {
      closedCategories.set(new Set())
    })
    await setTimeout(10)

    let page = openPage({ params: { feed: feed1 }, route: 'slow' })
    await waitLoading(page.loading)
    await ensureReader(page.posts, 'list').readPage()
    await setTimeout(10)
    equal(page.params.feed.get(), undefined)
    equal(page.params.category.get(), closed)
  })

  test('opens all posts of the slow category', async () => {
    busyUntilMenuLoader()
    await waitLoading(busy)
    let category = await addCategory({ reader: 'list', title: 'A' })
    let feed1 = await addFeed(testFeed({ categoryId: category, title: 'F1' }))
    let feed2 = await addFeed(testFeed({ categoryId: category, title: 'F2' }))
    let other = await addFeed(
      testFeed({
        categoryId: await addCategory({ title: 'B' }),
        reader: 'list'
      })
    )
    await addPost(testPost({ feedId: feed1, reading: 'slow' }))
    await addPost(testPost({ feedId: feed2, reading: 'slow' }))
    await addPost(testPost({ feedId: feed2, reading: 'fast' }))
    await addPost(testPost({ feedId: other, reading: 'slow' }))
    await setTimeout(10)

    let page = openPage({ params: { category }, route: 'slow' })
    await waitLoading(page.loading)
    equal(page.feed.get(), undefined)
    equal(page.category.get()?.title, 'A')
    let reader = ensureReader(page.posts, 'list')
    equal(reader.list.get().length, 2)
    deepEqual(
      new Set(reader.list.get().map(post => post.feedId)),
      new Set([feed1, feed2])
    )

    await reader.readPage()
    await setTimeout(10)
    equal(page.params.category.get(), undefined)
    equal(page.params.feed.get(), other)
  })

  test('waits for the menu before opening the next feed', async () => {
    await cleanClient()
    startClient({ databaseCreator: delayedDatabase() })
    busyUntilMenuLoader()
    await waitLoading(busy)
    let category = await addCategory({ title: 'A' })
    let feed1 = await addFeed(
      testFeed({ categoryId: category, reader: 'list', title: 'F1' })
    )
    let feed2 = await addFeed(
      testFeed({ categoryId: category, reader: 'list', title: 'F2' })
    )
    await addPost(testPost({ feedId: feed1, reading: 'slow' }))
    await addPost(testPost({ feedId: feed2, reading: 'slow' }))
    await setTimeout(50)

    let page = openPage({ params: { feed: feed1 }, route: 'slow' })
    await waitLoading(page.loading)
    let reader = ensureReader(page.posts, 'list')
    let reading = reader.readPage()
    await setTimeout(0)
    equal(reader.readingPage.get(), true)
    equal(page.params.feed.get(), feed1)

    await reading
    equal(reader.readingPage.get(), false)
    equal(page.params.feed.get(), feed2)

    // The reactive stores of this database are late, so the page
    // is closed here to finish its cleaning before the client is cleaned
    openRoute({ params: {}, route: 'about' })
    await setTimeout(50)
  })

  test('opens the menu after the last page was read outside of the desktop', async () => {
    setLayoutType('mobile')
    busyUntilMenuLoader()
    await waitLoading(busy)
    let feed1 = await addFeed(
      testFeed({
        categoryId: await addCategory({ title: 'A1' }),
        reader: 'list'
      })
    )
    let feed2 = await addFeed(
      testFeed({
        categoryId: await addCategory({ title: 'A2' }),
        reader: 'list'
      })
    )
    await addPost(testPost({ feedId: feed1, reading: 'slow' }))
    await addPost(testPost({ feedId: feed2, reading: 'slow' }))
    await setTimeout(10)

    let page = openPage({ params: { feed: feed1 }, route: 'slow' })
    await waitLoading(page.loading)
    await ensureReader(page.posts, 'list').readPage()
    await setTimeout(10)

    equal(page.params.feed.get(), undefined)
    equal(page.menu.get(), true)
  })

  test('says all read while read posts wait for deletion', async () => {
    busyUntilMenuLoader()
    await waitLoading(busy)
    let feed = await addFeed(
      testFeed({ categoryId: await addCategory({ title: 'A' }) })
    )
    await addPost(testPost({ feedId: feed, read: 1, reading: 'slow' }))
    await setTimeout(10)

    let page = openPage({ params: {}, route: 'slow' })
    await waitLoading(page.loading)
    equal(ensureReader(page.posts, 'empty').allRead.get(), true)
  })

  test('opens Read later first and after the feeds', async () => {
    busyUntilMenuLoader()
    await waitLoading(busy)
    let feed = await addFeed(testFeed({ reading: 'slow' }))
    await addPost([
      testPost({ feedId: null, id: 'later', later: 10, reading: 'slow' }),
      testPost({ feedId: feed, id: 'feed', reading: 'slow' })
    ])
    await setTimeout(10)

    openRoute({ params: {}, route: 'slow' })
    await setTimeout(10)
    equal(router.get().route, 'later')
    await changeRead(['feed'], true)
    await setTimeout(10)
    deepEqual(nextUnreadRoute('slow', { feedId: feed }), {
      params: {},
      route: 'later'
    })
  })

  test('moves post from the page to Read later and back', async () => {
    busyUntilMenuLoader()
    await waitLoading(busy)
    let feed = await addFeed(testFeed({ reader: 'feed', reading: 'slow' }))
    await addPost([
      testPost({ feedId: feed, id: 'saved', reading: 'slow' }),
      testPost({ feedId: feed, id: 'other', reading: 'slow' })
    ])
    await setTimeout(10)
    let page = openPage({ params: { feed }, route: 'slow' })
    await waitLoading(page.loading)
    let reader = ensureReader(page.posts, 'feed')
    await waitLoading(reader.loading)
    equal(reader.list.get().length, 2)

    let order = reader.list.get().map(post => post.id)
    keepMount(reader.moved)
    await changeRead(['saved'], true)
    await setTimeout(10)
    await moveToLater((await loadPost('saved'))!)
    deepEqual(
      reader.list.get().map(post => post.id),
      order
    )
    deepEqual([...reader.moved.get()], ['saved'])
    await setTimeout(10)
    let card = reader.list.get().find(post => post.id === 'saved')
    deepEqual([card?.feedId, card?.read], [feed, 1])

    await returnFromLater((await loadPost('saved'))!, false)
    deepEqual([...reader.moved.get()], [])

    await moveToLater((await loadPost('saved'))!)
    await reader.readPage()
    await setTimeout(10)
    equal((await loadPost('saved'))?.read, 0)
    notEqual((await loadPost('other'))?.read, 0)
  })

  test('shows Useful menu on phone even when all is read', async () => {
    setLayoutType('mobile')
    busyUntilMenuLoader()
    await waitLoading(busy)
    await addFeed(testFeed({ reading: 'slow' }))
    await setTimeout(10)
    let page = openPage({ params: {}, route: 'slow' })
    await waitLoading(page.loading)
    equal(page.menu.get(), true)
    equal(openableMenu.get().slow, false)
  })

  test('moves read posts to the history on leaving the feed', async () => {
    busyUntilMenuLoader()
    await waitLoading(busy)
    let feed = await addFeed(testFeed({ reader: 'list', reading: 'slow' }))
    let read = await addPost(testPost({ feedId: feed, reading: 'slow' }))
    let unread = await addPost(testPost({ feedId: feed, reading: 'slow' }))
    await setTimeout(10)

    let page = openPage({ params: { feed }, route: 'slow' })
    await waitLoading(page.loading)
    await changeRead([read], true)
    equal((await loadPost(read))!.read, 1)

    openPage({ params: {}, route: 'about' })
    await setTimeout(10)
    equal((await loadPost(read))!.read, 2)
    equal((await loadPost(unread))!.read, 0)

    page = openPage({ params: { feed }, route: 'slow' })
    await waitLoading(page.loading)
    deepEqual(
      ensureReader(page.posts, 'list')
        .list.get()
        .map(post => post.id),
      [unread]
    )
  })

  test('opens slow feeds after the last fast post was read', async () => {
    busyUntilMenuLoader()
    await waitLoading(busy)
    let fast = await addFeed(
      testFeed({
        categoryId: await addCategory({ reader: 'feed', title: 'A1' }),
        reader: 'feed',
        reading: 'fast'
      })
    )
    let slow = await addFeed(
      testFeed({
        categoryId: await addCategory({ title: 'A2' }),
        reader: 'list'
      })
    )
    await addPost(testPost({ feedId: fast, reading: 'fast' }))
    await addPost(testPost({ feedId: slow, reading: 'slow' }))
    await setTimeout(10)

    let page = openPage({ params: {}, route: 'fast' })
    await waitLoading(page.loading)
    await ensureReader(page.posts, 'feed').readPage()
    await setTimeout(10)

    let next = openPage({ params: {}, route: 'slow' })
    equal(next.params.feed.get(), slow)
    equal(router.get().route, 'slow')
  })

  test('locks fast posts at night', async () => {
    busyUntilMenuLoader()
    await waitLoading(busy)
    let category = await addCategory({ reader: 'feed', title: 'A' })
    let feed = await addFeed(
      testFeed({ categoryId: category, reading: 'fast' })
    )
    for (let i = 0; i < 30; i++) {
      await addPost(testPost({ feedId: feed, reading: 'fast' }))
    }
    await setTimeout(10)
    nightLock.set({ enabled: true, from: 23, to: 7 })

    let page = openPage({ params: { category }, route: 'fast' })
    clock.set(new Date(2026, 0, 1, 23, 30))
    await waitLoading(page.loading)
    let state = page.locked.get()
    if (!state.locked) throw new Error('Not locked')
    equal(page.posts.get(), undefined)

    solveNightTask(String(state.task.number * state.task.multiplier))
    equal(page.locked.get().locked, false)
    let reader = ensureReader(page.posts, 'feed')
    await waitLoading(reader.loading)

    openRoute({
      params: { category, from: nextPagination(reader).nextFrom.get() },
      route: 'fast'
    })
    equal(page.locked.get().locked, true)
    equal(page.posts.get(), undefined)

    clock.set(new Date(2026, 0, 1, 12))
    equal(page.locked.get().locked, false)
  })

  test('opens the next fast category after the last post was read', async () => {
    busyUntilMenuLoader()
    await waitLoading(busy)
    let category1 = await addCategory({ reader: 'feed', title: 'A1' })
    let first = await addFeed(
      testFeed({ categoryId: category1, reader: 'feed', reading: 'fast' })
    )
    let category2 = await addCategory({ reader: 'feed', title: 'A2' })
    let second = await addFeed(
      testFeed({ categoryId: category2, reader: 'feed', reading: 'fast' })
    )
    let category3 = await addCategory({ reader: 'feed', title: 'A3' })
    let third = await addFeed(
      testFeed({ categoryId: category3, reader: 'feed', reading: 'fast' })
    )
    await addPost(testPost({ feedId: first, reading: 'fast' }))
    await addPost(testPost({ feedId: second, reading: 'fast' }))
    await addPost(testPost({ feedId: third, reading: 'fast' }))
    await setTimeout(10)

    let page = openPage({ params: { category: category2 }, route: 'fast' })
    await waitLoading(page.loading)
    await ensureReader(page.posts, 'feed').readPage()
    await setTimeout(10)

    equal(router.get().route, 'fast')
    equal(page.params.category.get(), category3)
    equal(ensureReader(page.posts, 'feed').list.get().length, 1)

    await waitLoading(page.loading)
    await ensureReader(page.posts, 'feed').readPage()
    await setTimeout(10)

    equal(router.get().route, 'fast')
    equal(page.params.category.get(), category1)
  })

  test('opens the first fast category with posts', async () => {
    busyUntilMenuLoader()
    await waitLoading(busy)
    await addFeed(
      testFeed({
        categoryId: await addCategory({ reader: 'feed', title: 'A1' }),
        reader: 'feed',
        reading: 'fast'
      })
    )
    let category = await addCategory({ reader: 'feed', title: 'A2' })
    let feed = await addFeed(
      testFeed({ categoryId: category, reader: 'feed', reading: 'fast' })
    )
    await addPost(testPost({ feedId: feed, reading: 'fast' }))
    await setTimeout(10)

    let page = openPage({ params: {}, route: 'fast' })
    await waitLoading(page.loading)
    equal(page.params.category.get(), category)
    equal(ensureReader(page.posts, 'feed').list.get().length, 1)
  })

  test('renders empty reader for the fast category without posts', async () => {
    busyUntilMenuLoader()
    await waitLoading(busy)
    let read = await addCategory({ reader: 'feed', title: 'A1' })
    await addFeed(
      testFeed({ categoryId: read, reader: 'feed', reading: 'fast' })
    )
    let unread = await addCategory({ reader: 'feed', title: 'A2' })
    let feed = await addFeed(
      testFeed({ categoryId: unread, reader: 'feed', reading: 'fast' })
    )
    await addPost(testPost({ feedId: feed, reading: 'fast' }))
    await setTimeout(10)

    let page = openPage({ params: { category: read }, route: 'fast' })
    await waitLoading(page.loading)
    let reader = page.posts.get()
    equal(reader?.name, 'empty')
    equal(reader?.name === 'empty' && reader.category, true)

    page = openPage({ params: {}, route: 'fast' })
    await setTimeout(10)
    equal(page.params.category.get(), unread)
  })

  test('renders empty reader when the menu has no feed to open', async () => {
    busyUntilMenuLoader()
    await waitLoading(busy)
    await addFeed(testFeed({ reading: 'fast' }))
    await addPost(testPost({ feedId: 'unknown', reading: 'slow' }))
    await setTimeout(10)

    let page = openPage({
      params: {},
      route: 'slow'
    })
    await waitLoading(page.loading)
    equal(page.params.feed.get(), undefined)
    equal(ensureReader(page.posts, 'empty').allRead.get(), true)
  })

  test('stops saying all read after refresh adds posts', async () => {
    busyUntilMenuLoader()
    await waitLoading(busy)
    await addFeed(testFeed({ reading: 'fast' }))
    let feed = await addFeed(testFeed({ reading: 'slow' }))
    await setTimeout(10)

    let page = openPage({ params: {}, route: 'slow' })
    await waitLoading(page.loading)
    let reader = ensureReader(page.posts, 'empty')
    equal(reader.allRead.get(), true)

    await addPost(testPost({ feedId: feed, reading: 'slow' }))
    await setTimeout(10)
    equal(page.posts.get(), reader)
    equal(reader.allRead.get(), false)
  })

  test('shows the welcome only without the exact target in the demo mode', async () => {
    isDemo.set(true)
    busyUntilMenuLoader()
    await waitLoading(busy)
    let category = await addCategory({ title: 'A' })
    let feed = await addFeed(
      testFeed({ categoryId: category, reading: 'slow', reader: 'list' })
    )
    await addFeed(testFeed({ categoryId: category, reading: 'fast' }))
    await addPost(testPost({ feedId: feed, reading: 'slow' }))
    await setTimeout(10)

    let page = openPage({ params: {}, route: 'slow' })
    await waitLoading(page.loading)
    equal(page.params.feed.get(), undefined)
    equal(page.posts.get()!.name, 'welcome')

    page = openPage({ params: {}, route: 'fast' })
    await waitLoading(page.loading)
    equal(page.params.category.get(), undefined)
    equal(page.posts.get()!.name, 'welcome')

    page = openPage({ params: { feed }, route: 'slow' })
    await setTimeout(10)
    equal(page.posts.get()!.name, 'list')
    equal(ensureReader(page.posts, 'list').list.get().length, 1)

    setLayoutType('mobile')
    page = openPage({ params: {}, route: 'slow' })
    await waitLoading(page.loading)
    equal(page.menu.get(), true)
  })

  test('loads readers', async () => {
    let empty = openPage({
      params: {},
      route: 'slow'
    })
    await waitLoading(empty.loading)
    await setTimeout(10)
    equal(empty.posts.get()?.name, 'welcome')

    let category1 = await addCategory({ title: '1' })
    let category2 = await addCategory({ title: '1' })
    let feed1 = await addFeed(
      testFeed({ categoryId: category1, reading: 'slow' })
    )
    let feed2 = await addFeed(
      testFeed({ categoryId: category2, reading: 'fast' })
    )
    let feed3 = await addFeed(
      testFeed({ categoryId: GENERAL_CATEGORY, reading: 'slow' })
    )
    let page = openPage({
      params: { feed: feed3 },
      route: 'slow'
    })
    await setTimeout(10)
    equal(page.posts.get()!.name, 'empty')

    await addPost(testPost({ feedId: feed1, reading: 'slow' }))
    await addPost(testPost({ feedId: feed3, reading: 'slow' }))
    page = openPage({
      params: { feed: feed3 },
      route: 'slow'
    })
    await setTimeout(10)
    equal(page.posts.get()!.name, 'feed')

    page = openPage({
      params: { feed: feed1 },
      route: 'slow'
    })
    await setTimeout(10)
    equal(page.posts.get()!.name, 'feed')

    changeReader({ feedId: feed1 }, 'list')
    await setTimeout(1)
    equal(page.posts.get()!.name, 'list')

    page = openPage({
      params: { feed: feed2 },
      route: 'slow'
    })
    await setTimeout(10)
    equal(page.posts.get()!.name, 'feed')

    page = openPage({
      params: { feed: feed1 },
      route: 'slow'
    })
    await setTimeout(10)
    equal(page.posts.get()!.name, 'list')

    page = openPage({
      params: { category: category1 },
      route: 'fast'
    })
    await setTimeout(1)
    equal(page.posts.get()!.name, 'empty')

    await addPost(testPost({ feedId: feed2, reading: 'fast' }))
    await setTimeout(10)
    equal(page.posts.get()!.name, 'empty')

    page = openPage({
      params: { category: category2 },
      route: 'fast'
    })
    equal(page.posts.get(), undefined)
    await setTimeout(1)
    equal(page.posts.get()!.name, 'feed')

    changeReader({ categoryId: category2 }, 'list')
    await setTimeout(10)
    equal(page.posts.get()!.name, 'list')

    page = openPage({
      params: { category: category1 },
      route: 'fast'
    })
    await setTimeout(10)
    equal(page.posts.get()!.name, 'empty')

    page = openPage({
      params: { category: category2 },
      route: 'fast'
    })
    await setTimeout(10)
    equal(page.posts.get()!.name, 'list')
  })

  test('changes reader before the database saves it', async () => {
    let feed = await addFeed(testFeed({ reading: 'slow' }))
    await addPost(testPost({ feedId: feed, reading: 'slow' }))
    let page = openPage({ params: { feed }, route: 'slow' })
    await setTimeout(10)
    equal(page.posts.get()!.name, 'feed')

    let saving = changeReader({ feedId: feed }, 'list')
    equal(page.posts.get()!.name, 'list')
    let reverting = changeReader({ feedId: feed }, 'feed')
    equal(page.posts.get()!.name, 'feed')
    await Promise.all([saving, reverting])
    equal(page.posts.get()!.name, 'feed')
    equal((await loadFeed(feed))?.reader, 'feed')
  })

  test('keeps reader on change of another feed', async () => {
    let feed = await addFeed(testFeed({ reading: 'slow' }))
    let other = await addFeed(testFeed({ reading: 'slow' }))
    await addPost(testPost({ feedId: feed, reading: 'slow' }))
    await addPost(testPost({ feedId: feed, reading: 'slow' }))
    let page = openPage({ params: { feed }, route: 'slow' })
    await setTimeout(10)
    let from = ensureReader(page.posts, 'feed').list.get()[0]!
    openRoute({
      params: { feed, from: `${from.sortedAt}:${from.id}` },
      route: 'slow'
    })
    let reader = page.posts.get()

    await changeReader({ feedId: other }, 'list')
    equal(page.posts.get(), reader)
    equal(typeof (router.get().params as { from?: string }).from, 'string')
    equal((await loadFeed(other))?.reader, 'list')

    await changeReader({ feedId: feed }, 'list')
    equal(page.posts.get()!.name, 'list')
    equal((router.get().params as { from?: string }).from, undefined)
  })

  test('changes reader of general category', async () => {
    let feed = await addFeed(
      testFeed({ categoryId: GENERAL_CATEGORY, reading: 'fast' })
    )
    await addPost(testPost({ feedId: feed, reading: 'fast' }))
    let page = openPage({
      params: { category: GENERAL_CATEGORY },
      route: 'fast'
    })
    await setTimeout(10)
    equal(page.posts.get()!.name, 'feed')

    changeReader({ categoryId: GENERAL_CATEGORY }, 'list')
    await setTimeout(10)
    equal(page.posts.get()!.name, 'list')
    equal(generalReader.get(), 'list')

    page = openPage({
      params: { category: GENERAL_CATEGORY },
      route: 'fast'
    })
    await setTimeout(10)
    equal(page.posts.get()!.name, 'list')
  })
})
