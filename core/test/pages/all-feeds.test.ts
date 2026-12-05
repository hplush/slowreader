import { deepEqual, equal } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  addFeed,
  deleteFeed,
  foundFeeds,
  getTables,
  router,
  testFeed,
  trackSeen,
  waitLoading
} from '../../index.ts'
import { openRoute } from '../../test.ts'
import { cleanClient, openPage, startClient, waitFor } from '../utils.ts'

describe('all feeds page', () => {
  beforeEach(() => {
    startClient()
  })

  afterEach(async () => {
    await cleanClient()
  })

  test('shows feeds from URL', async t => {
    let a = await addFeed(testFeed({ title: 'A', url: 'https://a.com/rss' }))
    let b = await addFeed(
      testFeed({ reading: 'slow', title: 'B', url: 'https://b.com/rss' })
    )
    await addFeed(testFeed({ title: 'C', url: 'https://c.com/rss' }))
    trackSeen(b, 3)

    let page = openPage({ params: { sort: '-title' }, route: 'allFeeds' })
    equal(page.loading.get(), true)
    await waitLoading(page.loading)
    deepEqual(
      page.feeds.get().map(feed => feed.title),
      ['C', 'B', 'A']
    )
    equal(page.all.get(), 3)
    equal(page.found.get(), 3)
    equal(foundFeeds.get(), 3)
    equal(page.result.get(), 'list')
    equal(page.changes.get(), 1)
    t.after(page.readings.listen(() => {}))
    await waitFor(page.readings, readings => Object.keys(readings).length > 0)
    deepEqual(page.readings.get(), {
      'https://a.com/rss': 'fast',
      'https://b.com/rss': 'slow',
      'https://c.com/rss': 'fast'
    })
    t.after(page.stats.listen(() => {}))
    await waitFor(page.stats, stats => stats.size === 3)
    equal(page.stats.get().get(b)?.seen, 3)

    openPage({
      params: { q: 'https://b.com/rss', sort: '-title' },
      popups: [
        { param: 'https://a.com/rss', popup: 'feed' },
        { param: '1', popup: 'feeds' },
        { param: 'https://b.com/rss', popup: 'feed' }
      ],
      route: 'allFeeds'
    })
    await waitFor(page.found, found => found === 1)
    deepEqual(
      page.feeds.get().map(feed => feed.id),
      [b]
    )
    equal(page.text.get(), 'https://b.com/rss')
    equal(page.opened.get(), 'https://b.com/rss')
    equal(page.result.get(), 'list')

    openPage({ params: { q: 'a.com via:rss' }, route: 'allFeeds' })
    await waitFor(page.feeds, feeds => feeds[0]?.id === a)
    equal(page.found.get(), 1)
    equal(page.changes.get(), 1)

    openPage({ params: { q: 'nothing' }, route: 'allFeeds' })
    await waitFor(page.found, found => found === 0)
    equal(page.result.get(), 'notFound')
    equal(page.all.get(), 3)

    openPage({ params: {}, route: 'categories' })
    equal(foundFeeds.get(), undefined)
  })

  test('shows empty state', async () => {
    let page = openPage({ params: {}, route: 'allFeeds' })
    await waitLoading(page.loading)
    equal(page.result.get(), 'empty')
  })

  test('debounces typing', async () => {
    await addFeed(testFeed({ title: 'Alpha' }))
    await addFeed(testFeed({ title: 'Beta' }))
    let page = openPage({
      params: { from: '0', q: 'a', sort: 'last' },
      route: 'allFeeds'
    })
    await waitLoading(page.loading)
    equal(page.text.get(), 'a')

    page.inputText('al')
    page.inputText('alp')
    equal(page.text.get(), 'alp')
    deepEqual(router.get().params, { from: '0', q: 'a', sort: 'last' })
    await setTimeout(350)
    deepEqual(router.get().params, { q: 'alp', sort: 'last' })
    await waitFor(page.found, found => found === 1)
    deepEqual(
      page.feeds.get().map(feed => feed.title),
      ['Alpha']
    )

    page.inputText('b')
    openRoute(
      { params: { q: 'beta', sort: 'last' }, route: 'allFeeds' },
      'back'
    )
    equal(page.text.get(), 'beta')
    await setTimeout(350)
    deepEqual(router.get().params, { q: 'beta', sort: 'last' })
  })

  test('drops answer of older search', async () => {
    await addFeed(testFeed({ title: 'A' }))
    await addFeed(testFeed({ title: 'B' }))
    let page = openPage({ params: {}, route: 'allFeeds' })
    await waitLoading(page.loading)

    openPage({ params: { q: 'a', sort: 'liked' }, route: 'allFeeds' })
    openPage({ params: { q: 'b' }, route: 'allFeeds' })
    await waitFor(page.found, found => found === 1)
    await setTimeout(50)
    deepEqual(
      page.feeds.get().map(feed => feed.title),
      ['B']
    )
  })

  test('searches again after unfollow', async () => {
    let a = await addFeed(testFeed({ title: 'A' }))
    await addFeed(testFeed({ title: 'B' }))
    let page = openPage({ params: {}, route: 'allFeeds' })
    await waitLoading(page.loading)
    equal(page.found.get(), 2)

    await deleteFeed(a)
    await waitFor(page.found, found => found === 1)
    deepEqual(
      page.feeds.get().map(feed => feed.title),
      ['B']
    )
    equal(page.all.get(), 1)

    await getTables().feeds.update(page.feeds.get()[0]!.id, { title: 'C' })
    await waitFor(page.feeds, feeds => feeds[0]?.title === 'C')
  })

  test('opens the first page after the last one', async () => {
    await getTables().feeds.create(
      Array.from({ length: 150 }, (_, i) => {
        return testFeed({
          id: `feed${i}`,
          title: i < 120 ? `Old ${i}` : `New ${i}`
        })
      })
    )
    let page = openPage({ params: { from: '1' }, route: 'allFeeds' })
    await waitLoading(page.loading)
    equal(page.feeds.get().length, 50)
    deepEqual(page.pages.get().page, 1)
    deepEqual(page.pages.get().count, 2)

    openPage({ params: { from: '5', q: 'new' }, route: 'allFeeds' })
    await waitFor(router, route => !('from' in route.params))
    deepEqual(router.get().params, { q: 'new' })
    await waitFor(page.found, found => found === 30)
    equal(page.pages.get().page, 0)
  })

  test('counts changes and resets', async () => {
    let page = openPage({
      params: { q: 'habr liked:<5 via:rss', sort: '-liked' },
      route: 'allFeeds'
    })
    equal(page.changes.get(), 3)
    openPage({ params: { q: 'habr', sort: 'title' }, route: 'allFeeds' })
    equal(page.changes.get(), 0)

    openPage({
      params: { from: '1', q: 'habr liked:<5 "x" via:rss', sort: '-liked' },
      popups: [{ param: '1', popup: 'feeds' }],
      route: 'allFeeds'
    })
    equal(page.canReset.get(), true)
    page.reset()
    deepEqual(router.get().params, {})
    deepEqual(router.get().popups, [{ param: '1', popup: 'feeds' }])
    equal(page.canReset.get(), false)

    page.inputText('a')
    equal(page.canReset.get(), true)
    page.reset()
    equal(page.text.get(), '')
    equal(page.canReset.get(), false)
    await setTimeout(350)
    deepEqual(router.get().params, {})
  })
})
