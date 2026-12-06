import { restoreAll, spyOn } from 'nanospy'
import { deepEqual, equal } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'

import {
  addFeed,
  addPost,
  changeFeed,
  commonMessages,
  formatPublishedAt,
  getTables,
  HTTPStatusError,
  i18nFormat,
  loaders,
  setPostReaction,
  testFeed,
  testPost,
  trackSeen,
  waitLoading
} from '../../index.ts'
import {
  checkAndRemoveRequestMock,
  checkLoadedPopup,
  cleanClient,
  mockRequest,
  openRoute,
  openTestPopup,
  setupNodeDom,
  startClient,
  waitUntil
} from '../utils.ts'

setupNodeDom()

describe('stats popup', () => {
  beforeEach(() => {
    startClient()
    openRoute({ params: {}, route: 'add' })
    mockRequest()
  })

  afterEach(async () => {
    await cleanClient()
    checkAndRemoveRequestMock()
    restoreAll()
  })

  test('shows 404 for unknown feed', async () => {
    let popup = openTestPopup('stats', 'unknown')
    await waitLoading(popup.loading)
    equal(popup.notFound, true)
  })

  test('shows statistics and reactions of the feed', async t => {
    let feedId = await addFeed(
      testFeed({ loader: 'mastodon', url: 'https://mastodon.social/@jane' })
    )
    let post = 'https://mastodon.social/@jane/1'
    let now = Math.round(Date.now() / 1000)
    await getTables().reactions.create([
      { at: now - 20, feedId, id: 'a', type: 'like', url: post },
      {
        at: now - 10,
        feedId,
        id: 'b',
        type: 'dislike',
        url: 'https://a.com/1'
      },
      { at: now, feedId, id: 'c', type: 'like' },
      { at: now, feedId, id: 'd', type: 'open' },
      { at: now - 30, feedId, id: 'f', type: 'link', url: 'https://a.com/2' },
      { at: now, feedId: 'other', id: 'e', type: 'like' }
    ])
    trackSeen(feedId, 5)

    let popup = openTestPopup('stats', feedId)
    await waitLoading(popup.loading)
    let loaded = checkLoadedPopup(popup)
    t.after(loaded.stats.listen(() => {}))
    await waitUntil(() => loaded.reactions.get().length === 2)
    deepEqual(
      loaded.reactions.get().map(reaction => ({
        id: reaction.id,
        popup: reaction.popup,
        title: reaction.title,
        type: reaction.type,
        url: reaction.url
      })),
      [
        {
          id: 'b',
          popup: undefined,
          title: 'a.com/1',
          type: 'disliked',
          url: 'https://a.com/1'
        },
        {
          id: 'f',
          popup: undefined,
          title: 'a.com/2',
          type: 'opened',
          url: 'https://a.com/2'
        }
      ]
    )
    equal(
      loaded.reactions.get()[0]!.reactedAt,
      formatPublishedAt(commonMessages.get(), i18nFormat.get(), now - 10)
    )
    await waitUntil(() => loaded.stats.get()?.liked === 2)
    deepEqual(loaded.stats.get(), {
      disliked: 1,
      liked: 2,
      max: 5,
      opened: 2,
      seen: 5
    })

    await changeFeed(feedId, { title: 'Renamed' })
    await waitUntil(() => loaded.feed.get().title === 'Renamed')

    let resetting = loaded.reset()
    equal(loaded.resetting.get(), true)
    await resetting
    equal(loaded.resetting.get(), false)
    await waitUntil(() => loaded.stats.get()?.seen === 0)
    deepEqual(loaded.stats.get(), {
      disliked: 0,
      liked: 0,
      max: 0,
      opened: 0,
      seen: 0
    })
    equal(loaded.reactions.get().length, 0)
    deepEqual(
      (await getTables().reactions.load()).map(reaction => reaction.id),
      ['e']
    )
  })

  test('loads reacted posts of social feed by URLs', async t => {
    let author = 'https://mastodon.social/@jane'
    let feedId = await addFeed(testFeed({ loader: 'mastodon', url: author }))
    let mastodon = loaders.mastodon as Required<typeof loaders.mastodon>
    let offline = false
    let byUrl = spyOn(mastodon, 'getPostByUrl', (task, url) => {
      if (offline) {
        return Promise.reject(new Error('Offline'))
      } else if (url.endsWith('/2')) {
        return Promise.reject(new HTTPStatusError(404, url, '', new Headers()))
      } else {
        return Promise.resolve({
          author: {
            title: 'Author',
            url: url.endsWith('/1') ? 'https://mastodon.social/@other' : author
          },
          id: url,
          originId: url,
          url
        })
      }
    })
    await getTables().reactions.create([
      ...Array.from({ length: 12 }, (_, i) => ({
        at: 100 - i,
        feedId,
        id: `liked${i}`,
        type: 'like' as const,
        url: `${author}/${i}`
      })),
      {
        at: 1,
        feedId,
        id: 'web',
        type: 'like' as const,
        url: 'https://a.com/1'
      },
      { at: 1, feedId, id: 'no-url', type: 'like' as const },
      {
        at: 1,
        feedId,
        id: 'opened',
        type: 'open' as const,
        url: `${author}/30`
      }
    ])

    let popup = openTestPopup('stats', feedId)
    await waitLoading(popup.loading)
    let loaded = checkLoadedPopup(popup)
    t.after(loaded.likedPosts.listen(() => {}))
    t.after(loaded.dislikedPosts.listen(() => {}))
    await waitUntil(() => !!loaded.likedPosts.get())
    equal(loaded.dislikedPosts.get(), undefined)

    let liked = loaded.likedPosts.get()!
    await liked.loading
    deepEqual(
      liked.get().list.map(post => post.url),
      [0, 1, 3, 4, 5, 6, 7, 8, 9].map(i => `${author}/${i}`)
    )
    deepEqual(
      liked.get().list.map(post => post.author?.url),
      [undefined, 'https://mastodon.social/@other', ...Array(7)]
    )
    equal(liked.get().hasNext, true)
    equal(byUrl.calls.length, 10)

    await liked.next()
    equal(liked.get().list.length, 11)
    equal(liked.get().hasNext, false)

    t.after(loaded.openedPosts.listen(() => {}))
    let opened = loaded.openedPosts.get()!
    await opened.loading
    deepEqual(
      opened.get().list.map(post => post.url),
      [`${author}/30`]
    )

    offline = true
    await setPostReaction({ feedId, id: 'bad', url: `${author}/20` }, 'dislike')
    await waitUntil(() => !!loaded.dislikedPosts.get())
    equal(loaded.likedPosts.get(), liked)
    await loaded.dislikedPosts.get()!.loading
    equal(loaded.dislikedPosts.get()!.get().error!.message, 'Offline')

    await setPostReaction({ feedId, id: 'bad' }, 'none')
    await waitUntil(() => !loaded.dislikedPosts.get())
  })

  test('shows reacted posts from samples', async t => {
    let author = 'https://mastodon.social/@jane'
    let feedId = await addFeed(testFeed({ loader: 'mastodon', url: author }))
    let mastodon = loaders.mastodon as Required<typeof loaders.mastodon>
    let byUrl = spyOn(mastodon, 'getPostByUrl', (task, url) => {
      return Promise.resolve({ id: url, originId: url, title: 'Loaded', url })
    })
    await getTables().reactions.create([
      { at: 3, feedId, id: 'sampled', type: 'like', url: `${author}/1` },
      { at: 2, feedId, id: 'old', type: 'like', url: `${author}/2` },
      { at: 1, feedId, id: 'web', type: 'like', url: 'https://a.com/1' }
    ])
    await getTables().samples.create({
      id: 'sampled',
      post: {
        intro: 'Text',
        media: [{ type: 'image' }],
        quoted: { media: [{ type: 'image' }], missing: false, title: 'Q' },
        title: 'Sample'
      }
    })

    let popup = openTestPopup('stats', feedId)
    await waitLoading(popup.loading)
    let loaded = checkLoadedPopup(popup)
    t.after(loaded.likedPosts.listen(() => {}))
    await waitUntil(() => !!loaded.likedPosts.get())
    await loaded.likedPosts.get()!.loading
    let [sampled, old] = loaded.likedPosts.get()!.get().list
    deepEqual(
      { ...sampled, id: undefined },
      {
        id: undefined,
        intro: 'Text',
        media: undefined,
        originId: 'sampled',
        quoted: { media: null, missing: false, title: 'Q' },
        title: 'Sample',
        url: `${author}/1`
      }
    )
    equal(old?.title, 'Loaded')
    deepEqual(
      byUrl.calls.map(call => call[1]),
      [`${author}/2`]
    )
    deepEqual(
      loaded.reactions.get().map(reaction => reaction.id),
      ['web']
    )
  })

  test('shows samples of web feed with links of old reactions', async t => {
    let feedId = await addFeed(testFeed({ url: 'https://a.com/atom' }))
    let post = await addPost(
      testPost({ feedId, title: 'Liked', url: 'https://a.com/2' })
    )
    await setPostReaction({ feedId, id: '1', url: 'https://a.com/1' }, 'like')
    await setPostReaction({ feedId, id: post, url: 'https://a.com/2' }, 'like')

    let popup = openTestPopup('stats', feedId)
    await waitLoading(popup.loading)
    let loaded = checkLoadedPopup(popup)
    t.after(loaded.likedPosts.listen(() => {}))
    await waitUntil(() => !!loaded.likedPosts.get())
    await loaded.likedPosts.get()!.loading
    deepEqual(
      loaded.likedPosts
        .get()!
        .get()
        .list.map(i => i.title),
      ['Liked']
    )
    deepEqual(
      loaded.reactions.get().map(reaction => reaction.url),
      ['https://a.com/1']
    )
  })

  test('has no posts to load for liked posts of web feed', async () => {
    let feedId = await addFeed(testFeed({ url: 'https://a.com/atom' }))
    await setPostReaction({ feedId, id: '1', url: 'https://a.com/1' }, 'like')

    let popup = openTestPopup('stats', feedId)
    await waitLoading(popup.loading)
    let loaded = checkLoadedPopup(popup)
    await waitUntil(() => loaded.reactions.get().length === 1)
    equal(loaded.likedPosts.get(), undefined)
  })
})
