import { deepEqual, equal } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'

import {
  addAccount,
  addCategory,
  addFeed,
  addFilter,
  addPost,
  changeAccount,
  changeFeed,
  changeFilter,
  checkSamples,
  createFilterLoader,
  deleteAccount,
  deleteFeed,
  deleteFilter,
  deleteOrphanFilters,
  findFilterChanges,
  type FilterValue,
  GENERAL_CATEGORY,
  getScopeFilters,
  getTables,
  loadFilters,
  loadPost,
  loadPosts,
  loadScopeFilters,
  moveFilterDown,
  moveFilterUp,
  recalcPostsReading,
  type SampleCounts,
  setPostReaction,
  sortFilters,
  testAccount,
  testFeed,
  testPost
} from '../index.ts'
import { cleanClient, setupNodeDom, startClient } from './utils.ts'

setupNodeDom()

describe('filter', () => {
  beforeEach(() => {
    startClient()
  })

  afterEach(async () => {
    await cleanClient()
  })

  function filter(fields: Partial<FilterValue>): FilterValue {
    return {
      action: 'fast',
      changedAt: null,
      feedId: '10',
      id: '1',
      priority: 100,
      query: '"a"',
      ...fields
    }
  }

  async function readings(): Promise<Record<string, string>> {
    let posts = await loadPosts()
    return Object.fromEntries(posts.map(post => [post.id, post.reading]))
  }

  test('sorts filters', () => {
    let filter100 = filter({ id: '100', priority: 100 })
    let filter200a = filter({ id: '200a', priority: 200 })
    let filter200b = filter({ id: '200b', priority: 200 })
    let filter300 = filter({ id: '300', priority: 300 })
    deepEqual(sortFilters([filter200a, filter300, filter100, filter200b]), [
      filter100,
      filter200a,
      filter200b,
      filter300
    ])
  })

  test('moves filters in sorting order', async () => {
    async function getSorted(): Promise<string[]> {
      return (await loadScopeFilters({ feedId: '10' })).map(i => i.id)
    }
    async function getPriorities(): Promise<Record<string, number>> {
      return Object.fromEntries(
        (await loadScopeFilters({ feedId: '10' })).map(i => [i.id, i.priority])
      )
    }

    let common = { action: 'fast', feedId: '10', query: '"a"' } as const
    let id1 = await addFilter({ ...common })
    let id2 = await addFilter({ ...common })
    let id3 = await addFilter({ ...common })
    await addFilter({ ...common, feedId: '11' })
    deepEqual(await getSorted(), [id1, id2, id3])
    deepEqual(await getPriorities(), { [id1]: 100, [id2]: 200, [id3]: 300 })

    await moveFilterUp(id3)
    deepEqual(await getSorted(), [id1, id3, id2])
    deepEqual(await getPriorities(), { [id1]: 100, [id2]: 200, [id3]: 150 })

    await moveFilterUp(id3)
    deepEqual(await getSorted(), [id3, id1, id2])
    deepEqual(await getPriorities(), { [id1]: 100, [id2]: 200, [id3]: 0 })

    await moveFilterUp(id3)
    deepEqual(await getSorted(), [id3, id1, id2])

    await moveFilterDown(id3)
    deepEqual(await getSorted(), [id1, id3, id2])
    deepEqual(await getPriorities(), { [id1]: 100, [id2]: 200, [id3]: 150 })

    await moveFilterUp(id3)
    deepEqual(await getSorted(), [id3, id1, id2])

    await moveFilterDown(id1)
    deepEqual(await getSorted(), [id3, id2, id1])
    deepEqual(await getPriorities(), { [id1]: 300, [id2]: 200, [id3]: 0 })

    await moveFilterDown(id1)
    deepEqual(await getSorted(), [id3, id2, id1])

    await moveFilterUp('missing')
  })

  test('saves time of query and action change', async () => {
    async function getChangedAt(): Promise<number> {
      return (await loadScopeFilters({ feedId: '10' }))[0]?.changedAt ?? 0
    }
    async function resetChangedAt(): Promise<void> {
      await getTables().filters.update(id, { changedAt: 1 })
    }

    let now = Math.round(Date.now() / 1000)
    let id = await addFilter({ action: 'fast', feedId: '10', query: '"a"' })
    equal((await getChangedAt()) >= now, true)

    await resetChangedAt()
    await changeFilter(id, { action: 'fast', query: '"a"' })
    equal(await getChangedAt(), 1)
    await moveFilterUp(id)
    await changeFilter(id, { priority: 50 })
    equal(await getChangedAt(), 1)

    await changeFilter(id, { query: '"b"' })
    equal((await getChangedAt()) >= now, true)

    await resetChangedAt()
    await changeFilter(id, { action: 'slow', query: '"b"' })
    equal((await getChangedAt()) >= now, true)
  })

  test('loads filters of feed and all feeds', async () => {
    let feed = await addFilter({ action: 'fast', feedId: 'f', query: '"a"' })
    let global1 = await addFilter({ action: 'fast', query: '"a"' })
    let global2 = await addFilter({ action: 'slow', query: '"b"' })

    function ids(list: FilterValue[]): string[] {
      return list.map(i => i.id)
    }
    deepEqual(ids(await loadScopeFilters({ feedId: 'f' })), [feed])
    deepEqual(ids(await loadScopeFilters({ global: true })), [global1, global2])
    let $global = getScopeFilters({ global: true })
    let unbind = $global.listen(() => {})
    try {
      await $global.loading
      let value = $global.get()
      deepEqual(value.status === 'ready' && ids(value.value), [
        global1,
        global2
      ])
    } finally {
      unbind()
    }
  })

  test('asks feed filters first', async () => {
    let feed = testFeed()
    await addFeed(feed)
    let other = testFeed()
    await addFeed(other)

    await addFilter({ action: 'delete', query: '"election" or "war"' })
    await addFilter({ action: 'slow', feedId: feed.id, query: '"election"' })

    let load = createFilterLoader()
    let check = await load(feed, undefined)
    equal(check({ full: 'election' }), 'slow')
    equal(check({ full: 'war' }), 'delete')
    equal(check({ full: 'other' }), undefined)

    let checkOther = await load(other, undefined)
    equal(checkOther({ full: 'election' }), 'delete')

    let checkOwn = await load(undefined, undefined)
    equal(checkOwn({ full: 'war' }), 'delete')

    let added = await addFilter({
      action: 'delete',
      feedId: feed.id,
      query: '"other"'
    })
    equal((await load(feed, undefined))({ full: 'other' }), undefined)
    equal(
      (await createFilterLoader()(feed, undefined))({ full: 'other' }),
      'delete'
    )
    await deleteFilter(added)
  })

  test('deletes only after clear answers', async () => {
    let feed = testFeed()
    await addFeed(feed)
    await addFilter({ action: 'slow', feedId: feed.id, query: 'include(a)' })
    await addFilter({ action: 'delete', feedId: feed.id, query: '"b"' })
    await addFilter({ action: 'fast', feedId: feed.id, query: '"b"' })

    let check = await createFilterLoader()(feed, undefined)
    equal(check({ full: 'b' }), 'fast')
    equal(check({ full: 'c' }), undefined)
  })

  test('recalculates unread posts of feed', async () => {
    let feedId = await addFeed(testFeed({ reading: 'fast' }))
    let read = await addPost(
      testPost({ feedId, read: 1, reading: 'fast', title: 'Slow' })
    )
    let later = await addPost(
      testPost({ feedId: null, later: 1, reading: 'fast', title: 'Slow' })
    )
    let article = await addPost(
      testPost({
        feedId,
        full: '<div id="readability-page-1">Slow</div>',
        intro: 'Intro',
        reading: 'fast'
      })
    )
    let slow = await addPost(
      testPost({ feedId, reading: 'fast', title: 'Slow' })
    )
    let trash = await addPost(
      testPost({ feedId, reading: 'fast', title: 'Trash' })
    )

    let slowFilter = await addFilter({
      action: 'slow',
      feedId,
      query: '"slow"'
    })
    await addFilter({ action: 'delete', feedId, query: '"trash"' })
    deepEqual(await readings(), {
      [article]: 'fast',
      [later]: 'fast',
      [read]: 'fast',
      [slow]: 'slow'
    })
    equal(await loadPost(trash), undefined)

    await changeFilter(slowFilter, { action: 'fast' })
    equal((await loadPost(slow))!.reading, 'fast')

    await changeFeed(feedId, { reading: 'slow' })
    equal((await loadPost(slow))!.reading, 'fast')
    equal((await loadPost(article))!.reading, 'slow')

    await deleteFilter(slowFilter)
    equal((await loadPost(slow))!.reading, 'slow')
    await deleteFilter('missing')
    await changeFilter('missing', { query: '"a"' })
  })

  test('recalculates unread posts of all feeds', async () => {
    let account = testAccount({ reading: 'slow' })
    await addAccount(account)
    let byAccount = await addFeed(
      testFeed({ accountId: account.id, reading: null })
    )
    let feed = await addFeed(testFeed({ reading: 'fast' }))
    let posts = {
      byAccount: await addPost(
        testPost({ feedId: byAccount, reading: 'slow', title: 'x' })
      ),
      feed: await addPost(testPost({ feedId: feed, title: 'x' })),
      orphan: await addPost(testPost({ feedId: 'deleted', title: 'x' })),
      own: await addPost(
        testPost({ accountId: account.id, feedId: null, title: 'x' })
      ),
      story: await addPost(
        testPost({ feedId: byAccount, story: true, title: 'z' })
      )
    }

    let slowFilter = await addFilter({ action: 'slow', query: '"x"' })
    deepEqual(await readings(), {
      [posts.byAccount]: 'slow',
      [posts.feed]: 'slow',
      [posts.orphan]: 'fast',
      [posts.own]: 'slow',
      [posts.story]: 'fast'
    })

    await deleteFilter(slowFilter)
    await changeFeed(byAccount, { reading: 'slow' })
    deepEqual(await readings(), {
      [posts.byAccount]: 'slow',
      [posts.feed]: 'fast',
      [posts.orphan]: 'fast',
      [posts.own]: 'fast',
      [posts.story]: 'fast'
    })

    let y = await addPost(testPost({ feedId: feed, title: 'y' }))
    await addFilter({ action: 'delete', query: '"x" or "y" or is:story' })
    deepEqual(Object.keys(await readings()), [posts.orphan])
    equal(await loadPost(y), undefined)
  })

  test('recalculates posts by pages', async () => {
    let feedId = await addFeed(testFeed({ reading: 'fast' }))
    await addPost(
      Array.from({ length: 501 }, (_, i) => ({
        ...testPost({ feedId, title: 'x' }),
        id: `p${String(i).padStart(3, '0')}`
      }))
    )
    await recalcPostsReading({ global: true })
    let moved = await findFilterChanges({ feedId }, [
      filter({ action: 'slow', feedId, query: '"x"' })
    ])
    deepEqual(
      [moved.delete.length, moved.fast.length, moved.slow.length],
      [0, 0, 501]
    )
    let deleted = await findFilterChanges({ global: true }, [
      filter({ action: 'delete', feedId: null, query: '"x"' })
    ])
    deepEqual(
      [deleted.delete.length, deleted.fast.length, deleted.slow.length],
      [501, 0, 0]
    )
    equal((await loadPosts()).length, 501)
  })

  test('checks filters on samples', async () => {
    async function countSamples(
      ...args: Parameters<typeof checkSamples>
    ): Promise<SampleCounts> {
      return (await checkSamples(...args)).counts
    }

    let feedA = await addFeed(testFeed())
    let feedB = await addFeed(testFeed())
    async function react(
      feedId: string,
      title: string,
      type: 'dislike' | 'like' | 'open',
      fields = {}
    ): Promise<void> {
      let id = await addPost(testPost({ feedId, read: 1, title, ...fields }))
      await setPostReaction({ feedId, id }, type)
    }
    await react(feedA, 'Ad', 'like')
    await react(feedA, 'News', 'like')
    await react(feedA, 'Ad', 'dislike')
    await react(feedA, 'Thread', 'open', { threadId: 'x' })
    await react(feedB, 'Ad', 'dislike')
    await setPostReaction({ feedId: feedB, id: 'no-sample' }, 'like')

    let none = { delete: 0, fast: 0, none: 0, slow: 0, unknown: 0 }
    let deleteAd = filter({ action: 'delete', feedId: null, query: '"ad"' })
    deepEqual(await countSamples({ feedId: feedA }, [deleteAd]), {
      dislike: { ...none, delete: 1 },
      like: { ...none, delete: 1, none: 1 },
      open: { ...none, none: 1 }
    })
    deepEqual(
      await countSamples({ global: true }, [
        filter({ action: 'slow', id: 'a', priority: 1, query: '"news"' }),
        filter({ action: 'fast', id: 'b', priority: 2, query: 'is:thread' }),
        deleteAd
      ]),
      {
        dislike: { ...none, unknown: 2 },
        like: { ...none, slow: 1, unknown: 1 },
        open: { ...none, unknown: 1 }
      }
    )
    let { affected } = await checkSamples({ feedId: feedA }, [deleteAd])
    deepEqual(
      affected
        .map(i => [i.group, i.outcome, i.post.title, i.feedId])
        .toSorted((a, b) => String(a[0]).localeCompare(String(b[0]))),
      [
        ['dislike', 'delete', 'Ad', feedA],
        ['like', 'delete', 'Ad', feedA]
      ]
    )
  })

  test('filters by category and source', async () => {
    let tech = await addCategory({ title: 'Tech News' })
    let account = testAccount({ categoryId: tech, service: 'telegram' })
    await addAccount(account)
    let rss = testFeed({ categoryId: tech, loader: 'rss1' })
    let atom = testFeed({ loader: 'atom' })
    let channel = testFeed({
      accountId: account.id,
      categoryId: null,
      loader: 'telegram'
    })
    await addFeed([rss, atom, channel])

    await addFilter({ action: 'slow', query: 'category:"tech"' })
    await addFilter({ action: 'delete', query: 'via:telegram' })
    await addFilter({ action: 'fast', query: 'category:"general"' })

    let load = createFilterLoader()
    equal((await load(rss, undefined))({}), 'slow')
    equal((await load(atom, undefined))({}), 'fast')
    equal((await load(channel, account))({}), 'slow')
    equal((await load(undefined, account))({}), 'slow')
    equal((await load(undefined, undefined))({}), undefined)

    let post = await addPost(testPost({ feedId: atom.id, reading: 'fast' }))
    let own = await addPost(
      testPost({ accountId: account.id, feedId: null, reading: 'fast' })
    )
    await changeFeed(atom.id, { categoryId: tech })
    equal((await loadPost(post))!.reading, 'slow')
    await changeAccount(account.id, { categoryId: GENERAL_CATEGORY })
    equal(await loadPost(own), undefined)

    for (let [feedId, type] of [
      [rss.id, 'like'],
      ['deleted', 'dislike']
    ] as const) {
      let id = await addPost(testPost({ feedId, read: 1 }))
      await setPostReaction({ feedId, id }, type)
    }
    let { counts } = await checkSamples({ global: true }, [
      filter({ action: 'delete', feedId: null, query: 'via:rss' })
    ])
    deepEqual([counts.like.delete, counts.dislike.unknown], [1, 1])
  })

  test('deletes filters with feed', async () => {
    let heir = testAccount({ service: 'mastodon' })
    let account = testAccount({ service: 'mastodon' })
    let lonely = testAccount({ service: 'bluesky' })
    await addAccount(heir)
    await addAccount(account)
    await addAccount(lonely)
    let feed = await addFeed(testFeed())
    let moved = await addFeed(testFeed({ accountId: account.id }))
    let lost = await addFeed(testFeed({ accountId: lonely.id }))
    let common = { action: 'fast', query: '"a"' } as const
    await addFilter({ ...common, feedId: feed })
    let keptMoved = await addFilter({ ...common, feedId: moved })
    await addFilter({ ...common, feedId: lost })
    let global = await addFilter({ ...common })

    await deleteFeed(feed)
    await deleteAccount(account.id)
    await deleteAccount(lonely.id)
    deepEqual(
      (await loadFilters()).map(i => i.id).toSorted(),
      [keptMoved, global].toSorted()
    )
  })

  test('deletes orphan filters', async () => {
    let feed = await addFeed(testFeed())
    let { filters } = getTables()
    let common = { action: 'fast', priority: 1, query: '"a"' } as const
    let kept = await filters.create([
      { ...common, feedId: feed, id: 'feed' },
      { ...common, id: 'global' }
    ])
    await filters.create({ ...common, feedId: 'deleted', id: 'deletedFeed' })
    await deleteOrphanFilters()
    deepEqual((await loadFilters()).map(i => i.id).toSorted(), kept.toSorted())
  })
})
