import { deepEqual, equal } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'

import {
  addFeed,
  addFilter,
  addPost,
  deleteFilter,
  getNewFilterParam,
  loadFilters,
  loadPost,
  openedPopups,
  openPopup,
  setPostReaction,
  testFeed,
  testPost,
  waitLoading
} from '../../index.ts'
import {
  checkLoadedPopup,
  cleanClient,
  openPage,
  openTestPopup,
  setupNodeDom,
  startClient,
  waitUntil
} from '../utils.ts'

setupNodeDom()

function plain(value: string | undefined): string | undefined {
  return value?.replaceAll('\u00a0', ' ')
}

function groups(
  value: {
    action: string
    hasMore: boolean
    posts: { id: string; title: string }[]
    text: string
  }[]
): unknown[] {
  return value.map(group => [
    group.action,
    group.text.replaceAll('\u00a0', ' '),
    group.hasMore,
    group.posts.map(post => post.title)
  ])
}

function lines(value: { text: string; tone: string }[]): string[][] {
  return value.map(line => [line.tone, line.text.replaceAll('\u00a0', ' ')])
}

describe('filter popup', () => {
  beforeEach(() => {
    startClient()
  })

  afterEach(async () => {
    await cleanClient()
  })

  test('creates filter after the check', async () => {
    let feedId = await addFeed(testFeed({ reading: 'fast' }))
    let ad = await addPost(testPost({ feedId, title: 'Ad' }))
    let other = await addPost(testPost({ feedId, title: 'Other' }))
    let liked = await addPost(testPost({ feedId, read: 1, title: 'Ad' }))
    await setPostReaction({ feedId, id: liked }, 'like')

    let opened = openTestPopup('filter', getNewFilterParam({ feedId }))
    await waitLoading(opened.loading)
    let popup = checkLoadedPopup(opened)
    let unbinds = [
      popup.canSave,
      popup.changes,
      popup.check,
      popup.queryError
    ].map(store => store.listen(() => {}))

    equal(popup.exists, false)
    equal(popup.canSave.get(), false)
    equal(plain(popup.queryError.get()), undefined)
    equal(popup.action.get(), 'delete')
    deepEqual(popup.check.get(), [])
    deepEqual(popup.changes.get(), [])

    popup.query.set('ad')
    equal(
      plain(popup.queryError.get()),
      'Put text in quotes, like "word", char 1'
    )
    popup.query.set('has:photoo')
    equal(
      plain(popup.queryError.get()),
      'Wrong value, allowed: audio, gif, link, media, photo, video, ' +
        'warning, char 5'
    )
    await popup.save()
    deepEqual(await loadFilters(), [])

    popup.query.set('"AD"\n  OR "x"')
    equal(popup.canSave.get(), true)
    equal(plain(popup.queryError.get()), undefined)
    await waitUntil(() => popup.changes.get()[0]?.posts.length === 1)
    deepEqual(lines(popup.check.get()), [['bad', 'Deletes 1 liked post']])
    deepEqual(groups(popup.changes.get()), [
      ['delete', 'Deletes 1 unread post', false, ['Ad']]
    ])
    equal(popup.changes.get()[0]?.posts[0]?.id, ad)

    popup.focused.set(true)
    popup.action.set('slow')
    await waitUntil(() => popup.changes.get()[0]?.posts.length === 1)
    await waitUntil(() => popup.changes.get()[0]?.action === 'slow')
    deepEqual(lines(popup.check.get()), [
      ['good', 'Moves 1 liked post to Useful']
    ])
    deepEqual(groups(popup.changes.get()), [
      ['slow', 'Moves 1 unread post to Useful', false, ['Ad']]
    ])

    popup.query.set('"AD"  OR')
    await waitUntil(() => popup.changes.get().length === 0)
    deepEqual(popup.check.get(), [])
    deepEqual(popup.changes.get(), [])
    popup.query.set(' "AD"\n  OR "x" ')

    await popup.save()
    deepEqual(
      (await loadFilters()).map(i => [i.feedId, i.action, i.query]),
      [[feedId, 'slow', '"AD"\n  OR "x"']]
    )
    equal((await loadPost(ad))!.reading, 'slow')
    equal((await loadPost(other))!.reading, 'fast')
    equal(openedPopups.get().length, 0)
    for (let unbind of unbinds) unbind()
  })

  test('changes and deletes filter', async () => {
    let feedId = await addFeed(testFeed({ reading: 'fast' }))
    let post = await addPost(testPost({ feedId, title: 'Ad' }))
    let id = await addFilter({ action: 'slow', feedId, query: '"ad"' })

    let opened = openTestPopup('filter', id)
    await waitLoading(opened.loading)
    let popup = checkLoadedPopup(opened)
    let unbinds = [popup.changes, popup.check].map(store => {
      return store.listen(() => {})
    })
    equal(popup.exists, true)
    equal(popup.query.get(), '"ad"')
    equal(popup.action.get(), 'slow')

    popup.action.set('delete')
    await waitUntil(() => popup.changes.get()[0]?.action === 'delete')
    deepEqual(popup.check.get(), [])
    await popup.save()
    deepEqual(
      (await loadFilters()).map(i => i.action),
      ['delete']
    )
    equal(await loadPost(post), undefined)

    let reopened = openTestPopup('filter', id)
    await waitLoading(reopened.loading)
    await checkLoadedPopup(reopened).remove()
    deepEqual(await loadFilters(), [])
    equal(openedPopups.get().length, 0)
    for (let unbind of unbinds) unbind()
  })

  test('moves filter in the list', async t => {
    let feedId = await addFeed(testFeed({ reading: 'fast' }))
    let post = await addPost(testPost({ feedId, title: 'Ad' }))
    let fast = await addFilter({ action: 'fast', feedId, query: '"ad"' })
    let slow = await addFilter({ action: 'slow', feedId, query: '"ad"' })

    let opened = openTestPopup('filter', slow)
    await waitLoading(opened.loading)
    let popup = checkLoadedPopup(opened)
    t.after(popup.place.listen(() => {}))
    await waitUntil(() => !!popup.place.get())
    deepEqual(popup.place.get(), { count: 2, number: 2 })
    equal((await loadPost(post))?.reading, 'fast')

    await popup.moveUp()
    await waitUntil(() => popup.place.get()?.number === 1)
    deepEqual(
      (await loadFilters()).map(i => i.id),
      [slow, fast]
    )
    equal((await loadPost(post))?.reading, 'slow')

    await popup.moveDown()
    await waitUntil(() => popup.place.get()?.number === 2)
    equal((await loadPost(post))?.reading, 'fast')
  })

  test('colors samples by what happens with them', async () => {
    let feedId = await addFeed(testFeed())
    for (let [title, type] of [
      ['Ad', 'like'],
      ['Ad', 'dislike'],
      ['Thread', 'open'],
      ['Other', 'open']
    ] as const) {
      let id = await addPost(
        testPost({ feedId, read: 1, threadId: 't', title })
      )
      await setPostReaction({ feedId, id }, type)
    }
    let opened = openTestPopup('filter', getNewFilterParam({ global: true }))
    await waitLoading(opened.loading)
    let popup = checkLoadedPopup(opened)
    let unbind = popup.check.listen(() => {})
    popup.query.set('"ad" or is:thread')
    popup.action.set('fast')
    await waitUntil(() => popup.check.get().length > 0)
    deepEqual(lines(popup.check.get()), [
      ['bad', 'Moves 1 liked post to Fun'],
      ['unknown', 'Can’t check 2 opened posts'],
      ['good', 'Moves 1 disliked post to Fun']
    ])
    popup.action.set('slow')
    await waitUntil(() => popup.check.get()[0]?.tone === 'good')
    deepEqual(lines(popup.check.get()), [
      ['good', 'Moves 1 liked post to Useful'],
      ['unknown', 'Can’t check 2 opened posts'],
      ['bad', 'Moves 1 disliked post to Useful']
    ])
    popup.action.set('delete')
    await waitUntil(() => popup.check.get()[0]?.tone === 'bad')
    deepEqual(lines(popup.check.get()), [
      ['bad', 'Deletes 1 liked post'],
      ['unknown', 'Can’t check 2 opened posts'],
      ['good', 'Deletes 1 disliked post']
    ])
    let unbindReacted = popup.reacted.listen(() => {})
    let reacted = popup.reacted.get()
    deepEqual(
      reacted.posts.map(i => [i.tone, plain(i.hint), i.title]),
      [
        ['bad', 'Liked', 'Ad'],
        ['unknown', 'Opened', 'Thread'],
        ['unknown', 'Opened', 'Other'],
        ['good', 'Disliked', 'Ad']
      ]
    )
    equal(reacted.hasMore, false)
    popup.showMoreReacted()
    equal(popup.reacted.get().posts.length, 4)
    unbindReacted()
    unbind()
  })

  test('shows affected unread posts by pages', async () => {
    let feedId = await addFeed(testFeed({ reading: 'slow' }))
    await addPost(
      Array.from({ length: 12 }, (_, i) => ({
        ...testPost({ feedId, reading: 'slow', title: `x ${i}` }),
        id: `p${String(i).padStart(2, '0')}`
      }))
    )
    let opened = openTestPopup('filter', getNewFilterParam({ feedId }))
    await waitLoading(opened.loading)
    let popup = checkLoadedPopup(opened)
    let unbinds = [popup.changes].map(store => {
      return store.listen(() => {})
    })
    popup.query.set('"x"')
    popup.action.set('fast')
    await waitUntil(() => popup.changes.get()[0]?.posts.length === 10)
    let group = popup.changes.get()[0]
    deepEqual(
      [group?.action, plain(group?.text), group?.hasMore],
      ['fast', 'Moves 12 unread posts to Fun', true]
    )
    equal(group?.posts[0]?.title, 'x 0')
    popup.showMore('fast')
    await waitUntil(() => popup.changes.get()[0]?.posts.length === 12)
    equal(popup.changes.get()[0]?.hasMore, false)
    for (let unbind of unbinds) unbind()
  })

  test('opens popups of every scope', async () => {
    for (let param of [
      getNewFilterParam({ feedId: 'f:1' }),
      getNewFilterParam({ global: true })
    ]) {
      let popup = openTestPopup('filter', param)
      await waitLoading(popup.loading)
      equal(popup.notFound, false)
    }
    for (let param of ['missing', 'new:other:1', 'new:feed:']) {
      let popup = openTestPopup('filter', param)
      await waitLoading(popup.loading)
      equal(popup.notFound, true)
    }
  })

  test('shows global filters on the page', async () => {
    await addFilter({ action: 'delete', query: '"ad"' })
    await addFilter({ action: 'fast', query: 'include(a)' })
    await addFilter({ action: 'slow', feedId: 'f', query: '"b"' })
    let page = openPage({ params: {}, route: 'filters' })
    equal(page.newFilter, 'new:global')
    let unbind = page.filters.listen(() => {})
    await waitUntil(() => page.filters.get().status === 'ready')
    let list = page.filters.get()
    deepEqual(
      list.status === 'ready' &&
        list.value.map(i => [i.query, plain(i.hint), i.broken]),
      [
        ['"ad"', 'Delete', false],
        ['include(a)', 'Broken', true]
      ]
    )
    unbind()
  })

  test('shows feeds with own filters on the page', async t => {
    let a = await addFeed(testFeed({ title: 'A', url: 'https://a.com/' }))
    let b = await addFeed(testFeed({ title: 'B', url: 'https://b.com/' }))
    await addFeed(testFeed({ title: 'C', url: 'https://c.com/' }))
    await addFilter({ action: 'delete', query: '"ad"' })
    await addFilter({ action: 'slow', feedId: b, query: '"b"' })
    let second = await addFilter({ action: 'fast', feedId: b, query: '"c"' })
    await addFilter({ action: 'fast', feedId: a, query: '"a"' })
    let page = openPage({ params: {}, route: 'filters' })
    t.after(page.feeds.listen(() => {}))
    t.after(page.feedHints.listen(() => {}))
    await waitUntil(() => page.feeds.get().length === 2)
    deepEqual(
      page.feeds.get().map(feed => feed.title),
      ['A', 'B']
    )
    await waitUntil(() => Object.keys(page.feedHints.get()).length === 2)
    await waitUntil(
      () => page.feedHints.get()['https://b.com/'] === '2 filters'
    )
    equal(page.feedHints.get()['https://a.com/'], '1 filter')

    await deleteFilter(second)
    await waitUntil(() => page.feedHints.get()['https://b.com/'] === '1 filter')

    equal(page.openedFeed.get(), undefined)
    openPopup('feedSettings', b)
    equal(page.openedFeed.get(), b)
  })
})
