import { restoreAll, spyOn } from 'nanospy'
import { deepEqual, equal } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'

import {
  addFeed,
  changeFeed,
  commonMessages,
  formatPublishedAt,
  getTables,
  HTTPStatusError,
  i18nFormat,
  loaders,
  setPostReaction,
  testFeed,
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
      { at: now, feedId, id: 'g', type: 'none', url: 'https://a.com/3' },
      { at: now, feedId: 'other', id: 'e', type: 'like' }
    ])
    trackSeen(feedId, 5)

    let popup = openTestPopup('stats', feedId)
    await waitLoading(popup.loading)
    let loaded = checkLoadedPopup(popup)
    t.after(loaded.stats.listen(() => {}))
    await waitUntil(() => loaded.reactions.get().length === 3)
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
          id: 'a',
          popup: post,
          title: 'mastodon.social/@jane/1',
          type: 'liked',
          url: post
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
