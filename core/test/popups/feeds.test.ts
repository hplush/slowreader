import { deepEqual, equal } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  addAccount,
  addCategory,
  addFeed,
  type FeedsPopup,
  router,
  testAccount,
  testFeed,
  waitLoading
} from '../../index.ts'
import {
  checkLoadedPopup,
  cleanClient,
  openPage,
  openRoute,
  openTestPopup,
  startClient
} from '../utils.ts'

describe('feeds popup', () => {
  beforeEach(() => {
    startClient()
  })

  afterEach(async () => {
    await cleanClient()
  })

  function getQuery(): string | undefined {
    let route = router.get()
    return route.route === 'allFeeds' ? route.params.q : undefined
  }

  async function openPopup(
    params: { from?: string; q?: string; sort?: string } = {}
  ): Promise<FeedsPopup> {
    openPage({ params, route: 'allFeeds' })
    let opened = openTestPopup('feeds', '1')
    await waitLoading(opened.loading)
    return checkLoadedPopup(opened)
  }

  test('is not found on another page', async () => {
    openRoute({ params: {}, route: 'categories' })
    let opened = openTestPopup('feeds', '1')
    await waitLoading(opened.loading)
    equal(opened.notFound, true)
  })

  test('changes sort', async () => {
    let popup = await openPopup({ from: '2', q: 'a', sort: 'unknown' })
    popup.sort.listen(() => {})
    equal(popup.sort.get(), 'title')
    equal(popup.sorts.get().length, 12)
    equal(popup.changes.get(), 0)

    popup.sort.set('-liked')
    deepEqual(router.get().params, { q: 'a', sort: '-liked' })
    equal(popup.sort.get(), '-liked')
    equal(popup.changes.get(), 1)
    deepEqual(router.get().popups, [{ param: '1', popup: 'feeds' }])

    popup.sort.set('title')
    deepEqual(router.get().params, { q: 'a' })
  })

  test('changes selects', async () => {
    let category = await addCategory({ title: 'Tech' })
    let account = await addAccount(testAccount({ handle: '@a@m.social' }))
    let popup = await openPopup({ q: 'habr  "a b"' })
    for (let store of [
      popup.category,
      popup.categories,
      popup.account,
      popup.accounts,
      popup.reading,
      popup.lastNewer,
      popup.lastNewerOptions,
      popup.lastOlder
    ]) {
      store.listen(() => {})
    }

    deepEqual(popup.categories.get(), [
      ['', 'Any'],
      ['general', 'General'],
      [category, 'Tech']
    ])
    equal(popup.category.get(), '')
    popup.category.set(category)
    equal(getQuery(), `habr "a b" category:${category}`)
    equal(popup.category.get(), category)
    popup.category.set('general')
    equal(getQuery(), `habr "a b" category:general`)

    deepEqual(popup.accounts.get(), [
      ['', 'Any'],
      [account, '@a@m.social']
    ])
    popup.account.set(account)
    equal(popup.account.get(), account)
    popup.account.set('')
    equal(getQuery(), `habr "a b" category:general`)

    deepEqual(popup.readings.get(), [
      ['', 'Any'],
      ['useful', 'Useful'],
      ['fun', 'Fun']
    ])
    popup.reading.set('useful')
    equal(popup.reading.get(), 'useful')
    equal(getQuery(), `habr "a b" category:general reading:useful`)

    popup.lastNewer.set('30')
    popup.lastOlder.set('7')
    equal(popup.lastNewer.get(), '30')
    equal(
      getQuery(),
      `habr "a b" category:general reading:useful last:<30 last:>7`
    )
    equal(popup.changes.get(), 4)

    popup.reset()
    deepEqual(router.get().params, { q: 'habr "a b"' })
    equal(popup.changes.get(), 0)
    equal(popup.category.get(), '')
  })

  test('adds values without options', async () => {
    let popup = await openPopup({
      q: 'category:deleted account:gone last:<45 via:rss format:atom'
    })
    for (let store of [
      popup.categories,
      popup.accounts,
      popup.lastNewerOptions,
      popup.lastOlderOptions,
      popup.source,
      popup.sources
    ]) {
      store.listen(() => {})
    }
    deepEqual(popup.categories.get().at(-1), ['deleted', 'deleted'])
    deepEqual(popup.accounts.get(), [
      ['', 'Any'],
      ['gone', 'gone']
    ])
    deepEqual(popup.lastNewerOptions.get().at(-1), ['45', '45 days'])
    equal(popup.lastOlderOptions.get().length, 6)
    equal(popup.source.get(), 'via:rss format:atom')
    deepEqual(popup.sources.get().at(-1), [
      'via:rss format:atom',
      'via:rss format:atom'
    ])
  })

  test('changes source', async () => {
    let popup = await openPopup({ q: 'a via:telegram' })
    popup.source.listen(() => {})
    popup.sources.listen(() => {})
    equal(popup.source.get(), 'via:telegram')
    equal(popup.sources.get().length, 9)

    popup.source.set('format:jsonfeed')
    equal(getQuery(), 'a format:jsonfeed')
    equal(popup.source.get(), 'format:jsonfeed')

    popup.source.set('via:rss')
    equal(getQuery(), 'a via:rss')

    popup.source.set('')
    equal(getQuery(), 'a')
  })

  test('debounces sliders', async () => {
    let popup = await openPopup({ q: 'seen:<100 liked:<12 seen:>30' })
    for (let store of [
      popup.liked,
      popup.likedOutput,
      popup.disliked,
      popup.dislikedOutput,
      popup.seen,
      popup.seenOutput
    ]) {
      store.listen(() => {})
    }
    equal(popup.liked.get(), 10)
    equal(popup.likedOutput.get(), 'less than 12%')
    equal(popup.disliked.get(), 0)
    equal(popup.dislikedOutput.get(), 'Any')
    equal(popup.seen.get(), 4)
    equal(popup.seenOutput.get(), 'more than 30')

    popup.seen.set(5)
    popup.seen.set(6)
    equal(popup.seen.get(), 6)
    equal(popup.seenOutput.get(), 'more than 100')
    popup.disliked.set(20)
    equal(popup.dislikedOutput.get(), 'more than 20%')
    equal(getQuery(), 'seen:<100 liked:<12 seen:>30')
    await setTimeout(350)
    equal(getQuery(), 'seen:<100 liked:<12 seen:>100 disliked:>20')
    equal(popup.seen.get(), 6)

    popup.liked.set(100)
    popup.seen.set(0)
    await setTimeout(350)
    equal(getQuery(), 'seen:<100 disliked:>20')
    equal(popup.likedOutput.get(), 'Any')
    equal(popup.seenOutput.get(), 'Any')

    popup.disliked.set(0)
    popup.reset()
    equal(popup.dislikedOutput.get(), 'Any')
    await setTimeout(350)
    equal(getQuery(), undefined)
  })

  test('shows found feeds', async () => {
    await addFeed(testFeed({ title: 'A' }))
    let page = openPage({ params: {}, route: 'allFeeds' })
    await waitLoading(page.loading)
    let opened = openTestPopup('feeds', '1')
    await waitLoading(opened.loading)
    equal(checkLoadedPopup(opened).found.get(), 1)
    openRoute({ params: {}, route: 'home' })
    equal(checkLoadedPopup(opened).found.get(), undefined)
  })
})
