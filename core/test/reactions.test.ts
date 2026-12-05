import { atom, cleanStores } from 'nanostores'
import { deepEqual, equal } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  addAccount,
  addFeed,
  addPost,
  client,
  clock,
  deleteAccount,
  deleteFeed,
  deleteOrphanStats,
  getFeedStats,
  getFeedLikes,
  getFeedStatsBar,
  getPostReaction,
  getSwipeAngle,
  getSwipeReaction,
  getTables,
  isReactionSwipe,
  likedPosts,
  loadReactedByUrl,
  loadSamplesForExport,
  loadSavedReacted,
  moveFeed,
  type ReactionValue,
  type SampleValue,
  saveSeen,
  seenBuffer,
  setPostReaction,
  SWIPE_RADIUS,
  testAccount,
  testFeed,
  testPost,
  toSample,
  togglePostReaction,
  toUnsavedReacted,
  trackInterest,
  trackSeen,
  updateMaxSeen,
  userId
} from '../index.ts'
import {
  cleanClient,
  persistentDatabase,
  startClient,
  waitUntil
} from './utils.ts'

const NOW = Math.round(Date.now() / 1000)
const PERIOD = 90 * 86400
const DAY = Math.floor(NOW / 86400)

function loadReactions(): Promise<ReactionValue[]> {
  return getTables().reactions.load`ORDER BY "id"`
}

async function waitReactions(
  check: (rows: ReactionValue[]) => boolean
): Promise<ReactionValue[]> {
  let rows: ReactionValue[] = []
  await waitUntil(async () => {
    rows = await loadReactions()
    return check(rows)
  })
  return rows
}

function loadSamples(): Promise<SampleValue[]> {
  return getTables().samples.load`ORDER BY "id"`
}

function withoutTime(rows: ReactionValue[]): Omit<ReactionValue, 'at'>[] {
  return rows.map(({ at, ...row }) => {
    equal(Math.abs(at - NOW) < 60, true)
    return row
  })
}

async function restartApp(): Promise<void> {
  let user = userId.get()!
  userId.set(undefined)
  await waitUntil(() => !client.get())
  // The old client closes the database file after the writes
  await setTimeout(300)
  userId.set(user)
  await waitUntil(() => !!client.get())
}

describe('reactions', () => {
  let unbinds: (() => void)[]

  beforeEach(() => {
    startClient({ databaseCreator: persistentDatabase() })
    unbinds = [likedPosts.listen(() => {})]
  })

  afterEach(async () => {
    for (let unbind of unbinds) unbind()
    seenBuffer.set(null)
    await cleanClient()
  })

  test('sets reaction by user choice', async () => {
    let post = { feedId: 'feed', id: 'post', url: 'https://example.com/1' }
    equal(getPostReaction(undefined), 'none')

    await setPostReaction(post, 'none')
    deepEqual(await loadReactions(), [])

    await setPostReaction(post, 'like')
    deepEqual(withoutTime(await loadReactions()), [
      { feedId: 'feed', id: 'post', type: 'like', url: 'https://example.com/1' }
    ])
    equal(getPostReaction((await loadReactions())[0]), 'like')
    equal((await loadReactedByUrl('https://example.com/1'))!.id, 'post')
    equal(await loadReactedByUrl('https://example.com/2'), undefined)

    await setPostReaction(post, 'dislike')
    equal((await loadReactions())[0]!.type, 'dislike')

    await setPostReaction(post, 'open')
    equal((await loadReactions())[0]!.type, 'open')

    await setPostReaction(post, 'none')
    deepEqual(await loadReactions(), [])

    await setPostReaction(
      { feedId: 'feed', id: 'opened', url: 'https://example.com/2' },
      'open'
    )
    deepEqual(withoutTime(await loadReactions())[0], {
      feedId: 'feed',
      id: 'opened',
      type: 'open',
      url: 'https://example.com/2'
    })
  })

  test('removes reaction by the second press of its button', async () => {
    let post = { feedId: 'feed', id: 'post', url: 'https://example.com/1' }

    await togglePostReaction(post, undefined, 'like')
    equal((await loadReactions())[0]!.type, 'like')

    await togglePostReaction(post, true, 'dislike')
    equal((await loadReactions())[0]!.type, 'dislike')

    await togglePostReaction(post, false, 'dislike')
    deepEqual(await loadReactions(), [])

    await togglePostReaction(post, undefined, 'dislike')
    await togglePostReaction(post, false, 'like')
    equal((await loadReactions())[0]!.type, 'like')

    await togglePostReaction(post, true, 'like')
    deepEqual(await loadReactions(), [])
  })

  test('chooses reaction by swipe distance', () => {
    deepEqual(getSwipeReaction(0), { enough: false, type: 'like' })
    deepEqual(getSwipeReaction(79), { enough: false, type: 'like' })
    deepEqual(getSwipeReaction(80), { enough: true, type: 'like' })
    deepEqual(getSwipeReaction(300), { enough: true, type: 'like' })
    deepEqual(getSwipeReaction(-1), { enough: false, type: 'dislike' })
    deepEqual(getSwipeReaction(-79), { enough: false, type: 'dislike' })
    deepEqual(getSwipeReaction(-80), { enough: true, type: 'dislike' })
  })

  test('starts swipe only by nearly horizontal move', () => {
    equal(isReactionSwipe(30, 0), true)
    equal(isReactionSwipe(-30, 9), true)
    equal(isReactionSwipe(30, -10), false)
    equal(isReactionSwipe(-20, 15), false)
    equal(isReactionSwipe(0, 30), false)
  })

  test('slows the card turn down after the reaction is chosen', () => {
    equal(getSwipeAngle(0), 0)
    equal(getSwipeAngle(40), 40 / SWIPE_RADIUS)
    equal(getSwipeAngle(-40), -40 / SWIPE_RADIUS)
    equal(getSwipeAngle(80), 80 / SWIPE_RADIUS)
    equal(getSwipeAngle(-80), -80 / SWIPE_RADIUS)
    equal(getSwipeAngle(180), 110 / SWIPE_RADIUS)
    equal(getSwipeAngle(-180), -110 / SWIPE_RADIUS)
  })

  test('tracks interest to posts without a reaction', async () => {
    trackInterest({ feedId: null, id: 'own' }, 'open')
    trackInterest({ id: 'preview' }, 'open')
    trackInterest(
      { feedId: 'feed', id: 'post', url: 'https://a.com/1' },
      'share'
    )
    let rows = await waitReactions(list => list.length === 1)
    deepEqual(withoutTime(rows), [
      { feedId: 'feed', id: 'post', type: 'share', url: 'https://a.com/1' }
    ])
    equal(getPostReaction(rows[0]), 'open')

    trackInterest({ feedId: 'feed', id: 'post' }, 'link')
    await setPostReaction({ feedId: 'feed', id: 'liked' }, 'like')
    await setPostReaction({ feedId: 'feed', id: 'refused' }, 'open')
    await setPostReaction({ feedId: 'feed', id: 'refused' }, 'none')
    trackInterest({ feedId: 'feed', id: 'liked' }, 'open')
    trackInterest({ feedId: 'feed', id: 'refused' }, 'open')
    await setTimeout(50)
    deepEqual(
      (await loadReactions()).map(row => row.type),
      ['like', 'share', 'open']
    )
  })

  test('keeps sample of reacted post', async () => {
    let feed = await addFeed(testFeed())
    let liked = await addPost(
      testPost({ feedId: feed, id: 'liked', title: 'A', url: 'https://a.com' })
    )
    let opened = await addPost(testPost({ feedId: feed, id: 'opened' }))
    let old = await addPost(testPost({ feedId: feed, id: 'old' }))
    await getTables().reactions.create({
      at: NOW,
      feedId: feed,
      id: old,
      type: 'open'
    })

    await setPostReaction({ feedId: feed, id: liked }, 'like')
    await setPostReaction({ feedId: feed, id: 'by-url' }, 'like')
    await setPostReaction({ feedId: feed, id: old }, 'like')
    trackInterest({ feedId: feed, id: opened }, 'open')
    await waitUntil(async () => (await loadSamples()).length === 2)
    deepEqual(await loadSamples(), [
      { id: 'liked', post: { intro: 'Post 1', title: 'A' } },
      { id: 'opened', post: { intro: 'Post 2' } }
    ])

    await setPostReaction({ feedId: feed, id: liked }, 'none')
    deepEqual(
      (await loadSamples()).map(row => row.id),
      ['opened']
    )
    deepEqual(
      (await loadReactions()).map(row => row.id),
      ['by-url', 'old', 'opened']
    )
  })

  test('reacts to not saved post by URL', async () => {
    let feed = await addFeed(testFeed())
    let url = 'https://a.com/new'
    equal(toUnsavedReacted(feed, { id: '1', originId: '1' }), undefined)
    let preview = toUnsavedReacted(feed, {
      id: 'origin',
      intro: 'New',
      originId: 'new',
      url
    })!
    await setPostReaction(preview, 'like')
    deepEqual(withoutTime(await loadReactions()), [
      { feedId: feed, id: url, type: 'like', url }
    ])
    deepEqual(await loadSamples(), [{ id: url, post: { intro: 'New' } }])
    await waitUntil(() => likedPosts.get()?.get(url) === true)

    let saved = await addPost(testPost({ feedId: feed, url }))
    let post = { feedId: feed, id: saved, url }
    equal((await loadSavedReacted(post)).id, url)
    await setPostReaction(post, 'dislike')
    trackInterest(post, 'open')
    await setTimeout(50)
    deepEqual(
      (await loadReactions()).map(row => [row.id, row.type]),
      [[url, 'dislike']]
    )

    let same = await addPost(testPost({ feedId: feed, url: 'https://a.com/2' }))
    let copy = await addPost(testPost({ feedId: feed, url: 'https://a.com/2' }))
    await setPostReaction(
      { feedId: feed, id: same, url: 'https://a.com/2' },
      'like'
    )
    let other = { feedId: feed, id: copy, url: 'https://a.com/2' }
    equal((await loadSavedReacted(other)).id, copy)
    await setPostReaction(other, 'dislike')
    equal((await getTables().reactions.get(same))!.type, 'like')

    await setPostReaction(
      toUnsavedReacted(feed, {
        id: 'origin',
        originId: '2',
        url: 'https://a.com/2'
      })!,
      'none'
    )
    equal((await loadReactions()).length, 2)
  })

  test('collects likes of feed by URL', async t => {
    let feed = await addFeed(testFeed())
    let $feedId = atom<string | undefined>(undefined)
    let likes = getFeedLikes($feedId)
    t.after(() => {
      cleanStores(likes)
    })
    likes.listen(() => {})
    await setPostReaction(
      { feedId: feed, id: 'a', url: 'https://a.com/1' },
      'like'
    )
    await setPostReaction({ feedId: feed, id: 'b' }, 'like')
    trackInterest({ feedId: feed, id: 'c', url: 'https://a.com/3' }, 'open')
    await waitUntil(async () => (await loadReactions()).length === 3)
    equal(likes.get().size, 0)

    $feedId.set(feed)
    await waitUntil(() => likes.get().size > 0)
    deepEqual([...likes.get()], [['https://a.com/1', true]])

    $feedId.set(undefined)
    equal(likes.get().size, 0)
  })

  test('keeps no sample of protected feed', async () => {
    let feed = await addFeed(testFeed({ protected: true }))
    let post = await addPost(testPost({ feedId: feed }))
    await setPostReaction({ feedId: feed, id: post }, 'like')
    deepEqual(
      (await loadReactions()).map(row => row.id),
      [post]
    )
    deepEqual(await loadSamples(), [])
  })

  test('copies only filtered content to sample', () => {
    let author = {
      avatar: 'https://a.com/a.png',
      title: 'Jane',
      url: 'https://a.com/jane'
    }
    let media = [
      {
        alt: 'Cat',
        copies: [{ url: 'https://a.com/1-small.png', width: 100 }],
        placeholder: 'LEHV6nWB',
        poster: 'https://a.com/poster.png',
        sensitive: true,
        sources: [{ type: 'video/mp4', url: 'https://a.com/1.mp4' }],
        type: 'video',
        url: 'https://a.com/1.png'
      }
    ]
    deepEqual(
      toSample(
        testPost({
          author,
          full: '<div id="readability-page-1">Article</div>',
          intro: 'Intro',
          lang: 'en',
          media,
          mediaSizes: [{ height: 1, width: 1 }],
          poll: { options: [{ title: 'Yes' }] },
          quoted: {
            author,
            full: 'q'.repeat(1100),
            media,
            mediaSizes: [null],
            missing: false,
            publishedAt: 10
          },
          repostedBy: author,
          threadId: 'thread',
          title: ''
        })
      ),
      {
        author: { title: 'Jane', url: 'https://a.com/jane' },
        intro: 'Intro',
        lang: 'en',
        media: [{ sensitive: true, type: 'video' }],
        poll: { options: [{ title: 'Yes' }] },
        quoted: {
          author: { title: 'Jane', url: 'https://a.com/jane' },
          full: 'q'.repeat(1000),
          media: [{ sensitive: true, type: 'video' }],
          missing: false
        },
        repostedBy: { title: 'Jane', url: 'https://a.com/jane' }
      }
    )

    let cut = toSample(
      testPost({
        full: 'f'.repeat(5000),
        intro: 'i'.repeat(1000),
        title: 't'.repeat(100)
      })
    )
    equal(cut.title, 't'.repeat(100))
    equal(cut.intro, 'i'.repeat(1000))
    equal(cut.full, 'f'.repeat(2900))

    let long = toSample(
      testPost({ full: 'f', intro: 'i'.repeat(5000), title: 't'.repeat(100) })
    )
    equal(long.intro!.length + long.title!.length, 4000)
    equal(long.full, undefined)
  })

  test('exports samples without protected feeds', async () => {
    let open = await addFeed(testFeed())
    let closed = await addFeed(testFeed({ protected: true }))
    await addPost([
      testPost({ feedId: open, id: 'a' }),
      testPost({ feedId: open, id: 'b' }),
      testPost({ feedId: closed, id: 'c' })
    ])
    for (let id of ['a', 'b']) {
      await setPostReaction({ feedId: open, id }, 'like')
    }
    await setPostReaction({ feedId: closed, id: 'c' }, 'like')
    await getTables().samples.create({ id: 'c', post: { title: 'C' } })

    deepEqual(
      (await loadSamplesForExport(10, 0)).map(row => row.id),
      ['a', 'b']
    )
    deepEqual(
      (await loadSamplesForExport(1, 1)).map(row => row.id),
      ['b']
    )
  })

  test('deletes samples with reactions', async () => {
    let feed1 = await addFeed(testFeed())
    let feed2 = await addFeed(testFeed())
    await getTables().reactions.create([
      { at: NOW - PERIOD - 60, feedId: feed1, id: 'old', type: 'open' },
      { at: NOW, feedId: feed1, id: 'deleted', type: 'like' },
      { at: NOW, feedId: 'missing', id: 'orphan', type: 'like' },
      { at: NOW, feedId: feed2, id: 'kept', type: 'like' }
    ])
    await getTables().samples.create(
      ['old', 'deleted', 'orphan', 'kept', 'lost'].map(id => {
        return { id, post: { title: id } }
      })
    )

    await deleteOrphanStats()
    deepEqual(
      (await loadSamples()).map(row => row.id),
      ['deleted', 'kept', 'old']
    )

    await deleteFeed(feed1)
    deepEqual(
      (await loadSamples()).map(row => row.id),
      ['kept']
    )

    await getTables().reactions.create({
      at: NOW - PERIOD - 60,
      feedId: feed2,
      id: 'expired',
      type: 'open'
    })
    await getTables().samples.create({ id: 'expired', post: {} })
    await restartApp()
    await waitUntil(async () => (await loadSamples()).length === 1)
    deepEqual(
      (await loadSamples()).map(row => row.id),
      ['kept']
    )
  })

  test('gives reactions of saved posts for cards', async () => {
    let feed = await addFeed(testFeed())
    let post1 = await addPost(testPost({ feedId: feed }))
    let post2 = await addPost(testPost({ feedId: feed }))
    let post3 = await addPost(testPost({ feedId: feed }))
    await waitUntil(() => !!likedPosts.get())
    deepEqual([...likedPosts.get()!], [])

    await setPostReaction({ feedId: feed, id: post1 }, 'like')
    await setPostReaction({ feedId: feed, id: post2 }, 'dislike')
    await setPostReaction({ feedId: feed, id: 'deleted' }, 'like')
    trackInterest({ feedId: feed, id: post3 }, 'open')
    await waitReactions(rows => rows.length === 4)

    deepEqual(
      [...likedPosts.get()!].toSorted(([a], [b]) => a.localeCompare(b)),
      [
        [post1, true],
        [post2, false]
      ]
    )
  })

  test('counts statistics of asked feeds for 90 days', async t => {
    await getTables().reactions.create([
      { at: NOW, feedId: 'a', id: '1', type: 'like' },
      { at: (DAY - 89) * 86400, feedId: 'a', id: '2', type: 'like' },
      { at: (DAY - 89) * 86400 - 1, feedId: 'a', id: '3', type: 'like' },
      { at: NOW, feedId: 'a', id: '4', type: 'dislike' },
      { at: NOW, feedId: 'a', id: '5', type: 'open' },
      { at: NOW, feedId: 'a', id: '6', type: 'link' },
      { at: NOW, feedId: 'b', id: '7', type: 'share' }
    ])
    await getTables().views.create([
      { day: DAY - 1, days: [{ count: 7, day: DAY - 1 }], feedId: 'a' },
      { day: DAY - 1, days: [{ count: 20, day: DAY - 1 }], feedId: 'other' }
    ])
    trackSeen('a', 3)
    await updateMaxSeen()

    let ids = atom(['a', 'b', 'new'])
    let stats = getFeedStats(ids)
    stats.listen(() => {})
    t.after(() => {
      cleanStores(stats)
    })
    await waitUntil(() => stats.get().get('a')?.max === 20)
    deepEqual(Object.fromEntries(stats.get()), {
      a: { disliked: 1, liked: 2, max: 20, opened: 2, seen: 10 },
      b: { disliked: 0, liked: 0, max: 20, opened: 1, seen: 0 },
      new: { disliked: 0, liked: 0, max: 20, opened: 0, seen: 0 }
    })

    deepEqual(getFeedStatsBar(stats.get().get('a')!), {
      dislikedShare: 0.1,
      likedOrOpenedShare: 0.4,
      parts: [
        { count: 2, type: 'liked' },
        { count: 2, type: 'opened' },
        { count: 5, type: 'other' },
        { count: 1, type: 'disliked' }
      ],
      total: 10,
      width: 50
    })
    deepEqual(getFeedStatsBar(stats.get().get('b')!), {
      dislikedShare: 0,
      likedOrOpenedShare: 1,
      parts: [{ count: 1, type: 'opened' }],
      total: 1,
      width: 5
    })
    deepEqual(getFeedStatsBar(stats.get().get('new')!), {
      dislikedShare: 0,
      likedOrOpenedShare: 0,
      parts: [],
      total: 0,
      width: 0
    })
    equal(
      getFeedStatsBar({ disliked: 0, liked: 0, max: 0, opened: 0, seen: 0 })
        .width,
      0
    )
    equal(
      getFeedStatsBar({ disliked: 0, liked: 0, max: 5, opened: 0, seen: 10 })
        .width,
      100
    )
    equal(
      getFeedStatsBar({ disliked: 0, liked: 2, max: 6, opened: 2, seen: 6 })
        .likedOrOpenedShare,
      0.66
    )

    let before = stats.get()
    ids.set(['a', 'b', 'new'])
    equal(stats.get(), before)

    ids.set(['b'])
    await waitUntil(() => stats.get().get('b')?.opened === 1)
    deepEqual(Object.fromEntries(stats.get()), {
      b: { disliked: 0, liked: 0, max: 20, opened: 1, seen: 0 }
    })
  })

  test('grows the scale to feeds on the screen', async t => {
    let stats = getFeedStats(atom(['a', 'b']))
    stats.listen(() => {})
    t.after(() => {
      cleanStores(stats)
    })
    trackSeen('a', 4)
    deepEqual(Object.fromEntries(stats.get()), {
      a: { disliked: 0, liked: 0, max: 4, opened: 0, seen: 4 },
      b: { disliked: 0, liked: 0, max: 4, opened: 0, seen: 0 }
    })

    await getTables().reactions.create(
      ['1', '2', '3', '4', '5', '6'].map(id => {
        return { at: NOW, feedId: 'b', id, type: 'open' as const }
      })
    )
    await waitUntil(() => stats.get().get('b')?.max === 6)
    equal(stats.get().get('a')!.max, 6)
  })

  test('moves the period on the next day', async t => {
    t.after(() => {
      t.mock.timers.reset()
      clock.set(new Date())
    })
    t.mock.timers.enable({ apis: ['Date'], now: DAY * 86_400_000 })
    await getTables().reactions.create([
      { at: (DAY - 89) * 86400, feedId: 'a', id: '1', type: 'like' },
      { at: (DAY - 88) * 86400, feedId: 'a', id: '2', type: 'like' }
    ])
    await getTables().views.create([
      {
        day: DAY - 88,
        days: [
          { count: 16, day: DAY - 89 },
          { count: 8, day: DAY - 88 }
        ],
        feedId: 'other'
      },
      {
        day: DAY - 88,
        days: [
          { count: 4, day: DAY - 89 },
          { count: 2, day: DAY - 88 }
        ],
        feedId: 'a'
      }
    ])
    await updateMaxSeen()

    let stats = getFeedStats(atom(['a']))
    stats.listen(() => {})
    t.after(() => {
      cleanStores(stats)
    })
    await waitUntil(() => stats.get().get('a')?.liked === 2)
    deepEqual(stats.get().get('a'), {
      disliked: 0,
      liked: 2,
      max: 24,
      opened: 0,
      seen: 6
    })

    t.mock.timers.setTime((DAY + 1) * 86_400_000)
    clock.set(new Date())
    await waitUntil(() => stats.get().get('a')?.max === 8)
    await waitUntil(() => stats.get().get('a')?.liked === 1)
    deepEqual(stats.get().get('a'), {
      disliked: 0,
      liked: 1,
      max: 8,
      opened: 0,
      seen: 2
    })
  })

  test('deletes old reactions set by the app on start', async () => {
    await getTables().reactions.create([
      { at: NOW - PERIOD - 60, feedId: 'a', id: 'like', type: 'like' },
      { at: NOW - PERIOD - 60, feedId: 'a', id: 'old', type: 'open' },
      { at: NOW - PERIOD + 600, feedId: 'a', id: 'recent', type: 'open' }
    ])
    // Database is closed only after it was created
    equal((await loadReactions()).length, 3)

    await restartApp()
    let rows = await waitReactions(list => list.length === 2)
    deepEqual(
      rows.map(row => row.id),
      ['like', 'recent']
    )
  })

  test('deletes statistics with the feed', async t => {
    let feed1 = await addFeed(testFeed())
    let feed2 = await addFeed(testFeed())
    await setPostReaction({ feedId: feed1, id: '1' }, 'like')
    await setPostReaction({ feedId: feed2, id: '2' }, 'like')
    await getTables().views.create([
      {
        day: DAY - 1,
        days: [{ count: 1, day: DAY - 1 }],
        feedId: feed1,
        id: 'other:1'
      },
      {
        day: DAY - 1,
        days: [{ count: 2, day: DAY - 1 }],
        feedId: feed2,
        id: 'other:2'
      }
    ])
    trackSeen(feed1, 1)
    trackSeen(feed2, 1)

    await deleteFeed(feed1)
    deepEqual(
      (await loadReactions()).map(row => row.id),
      ['2']
    )
    deepEqual(seenBuffer.get()!.feeds, { [feed2]: 1 })
    deepEqual(
      (await getTables().views.load()).map(row => row.feedId),
      [feed2, feed2]
    )
    let stats = getFeedStats(atom([feed1, feed2]))
    stats.listen(() => {})
    t.after(() => {
      cleanStores(stats)
    })
    await waitUntil(() => stats.get().get(feed2)?.liked === 1)
    deepEqual(Object.fromEntries(stats.get()), {
      [feed1]: { disliked: 0, liked: 0, max: 3, opened: 0, seen: 0 },
      [feed2]: { disliked: 0, liked: 1, max: 3, opened: 0, seen: 3 }
    })
  })

  test('moves statistics to another feed', async () => {
    let from = testFeed()
    let to = testFeed()
    await addFeed([from, to])
    await setPostReaction({ feedId: from.id, id: '1' }, 'like')
    await setPostReaction({ feedId: to.id, id: '2' }, 'dislike')
    trackSeen(from.id, 1)
    trackSeen(to.id, 2)

    await moveFeed(from, { title: to.title, url: to.url })
    deepEqual(
      (await loadReactions()).map(row => row.feedId),
      [to.id, to.id]
    )
    deepEqual(seenBuffer.get()!.feeds, { [to.id]: 2 })
    deepEqual(
      (await getTables().views.load()).map(row => row.feedId),
      [to.id, to.id]
    )
    deepEqual(
      (await getTables().views.load())
        .map(row => row.days[0]!.count)
        .toSorted((a, b) => a - b),
      [1, 2]
    )
  })

  test('deletes statistics with the account', async () => {
    let account = await addAccount(testAccount())
    let virtual = await addFeed(testFeed({ accountId: account }))
    let normal = await addFeed(testFeed())
    await setPostReaction({ feedId: virtual, id: '1' }, 'like')
    await setPostReaction({ feedId: normal, id: '2' }, 'like')
    trackSeen(virtual, 1)
    trackSeen(normal, 1)

    await deleteAccount(account)
    deepEqual(
      (await loadReactions()).map(row => row.id),
      ['2']
    )
    deepEqual(seenBuffer.get()!.feeds, { [normal]: 1 })
  })

  test('deletes statistics of missing feeds', async () => {
    let feed = await addFeed(testFeed())
    await setPostReaction({ feedId: feed, id: '1' }, 'like')
    await setPostReaction({ feedId: 'missing', id: '2' }, 'like')
    trackSeen(feed, 1)
    trackSeen('missing', 1)
    saveSeen()

    await deleteOrphanStats()
    deepEqual(
      (await loadReactions()).map(row => row.id),
      ['1']
    )
    deepEqual(seenBuffer.get()!.feeds, { [feed]: 1 })
    deepEqual(
      (await getTables().views.load()).map(row => row.feedId),
      [feed]
    )
  })
})
