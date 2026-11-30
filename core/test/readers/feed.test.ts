import { atom } from 'nanostores'
import { deepEqual, equal } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  addAccount,
  addCategory,
  addFeed,
  addPost,
  changePost,
  changeRead,
  deviceSessions,
  type FeedReader,
  getFeedAuthor,
  hasUnreadPosts,
  listReader,
  loaders,
  loadPost,
  saveDataMode,
  testAccount,
  testFeed,
  testPost,
  toPreviewPost,
  waitLoading
} from '../../index.ts'
import {
  loadPostsPage,
  loadPostsRange,
  loadReadPostIds,
  topCursor
} from '../../readers/common.ts'
import {
  cleanClient,
  numberPagination,
  ensureReader,
  expectWarning,
  openPage,
  openRoute,
  nextPagination,
  startClient,
  waitFor
} from '../utils.ts'

function titles(reader: FeedReader): string[] {
  return reader.list.get().map(post => post.title!)
}

describe('feed reader', () => {
  beforeEach(() => {
    startClient()
    // Home redirects to a reader, which would load before all test posts
    openRoute({ params: {}, route: 'about' })
  })

  afterEach(async () => {
    // Without it the page of the test will be mounted during the next test
    openRoute({ params: {}, route: 'about' })
    await cleanClient()
  })

  test('loads authors of the category', async () => {
    let categoryId = await addCategory({ reader: 'feed', title: 'A' })
    let feed1 = await addFeed(testFeed({ categoryId, reader: 'feed' }))
    let feed2 = await addFeed(testFeed({ categoryId, reader: 'feed' }))
    for (let i = 1; i <= 4; i++) {
      await addPost(
        testPost({
          feedId: i % 2 === 0 ? feed1 : feed2,
          publishedAt: i,
          reading: 'fast'
        })
      )
    }

    let page = openPage({ params: { category: categoryId }, route: 'fast' })
    await waitLoading(page.loading)
    let reader = ensureReader(page.posts, 'feed')
    equal(reader.authors.get().size, 2)
    equal(reader.authors.get().get(feed1)!.title, 'Test 1')
    equal(reader.authors.get().get(feed2)!.url, 'http://example.com/2')
    equal(reader.authors.get().get(feed2)!.feedId, feed2)
    equal(reader.authors.get().get(feed2)!.handle, 'example.com/2')
  })

  test('picks pager by reading', async () => {
    let categoryId = await addCategory({ reader: 'feed', title: 'A' })
    let fast = await addFeed(testFeed({ categoryId, reader: 'feed' }))
    let slow = await addFeed(testFeed({ reader: 'feed' }))
    for (let i = 1; i <= 25; i++) {
      await addPost(testPost({ feedId: fast, publishedAt: i, reading: 'fast' }))
      await addPost(testPost({ feedId: slow, publishedAt: i, reading: 'slow' }))
    }

    let page = openPage({ params: { category: categoryId }, route: 'fast' })
    await waitLoading(page.postsLoading)
    let reader = ensureReader(page.posts, 'feed')
    equal(reader.list.get().length, 20)
    equal(nextPagination(reader).hasNext.get(), true)

    page = openPage({ params: { feed: slow }, route: 'slow' })
    await waitLoading(page.postsLoading)
    reader = ensureReader(page.posts, 'feed')
    equal(reader.list.get().length, 20)
    equal(numberPagination(reader).pages.get().count, 2)
  })

  test('loads intro without the whole article', async () => {
    let feedId = await addFeed(testFeed({ reader: 'feed' }))
    for (let post of [
      { full: 'Full article', intro: 'Intro', publishedAt: 4 },
      { full: 'Same', intro: 'Same', publishedAt: 3 },
      { full: 'Short article', intro: null, publishedAt: 2 },
      { full: 'a'.repeat(6000), intro: '', publishedAt: 1 }
    ]) {
      await addPost(testPost({ feedId, reading: 'slow', ...post }))
    }

    let page = openPage({
      params: { feed: feedId },
      route: 'slow'
    })
    await waitLoading(page.postsLoading)
    let reader = ensureReader(page.posts, 'feed')
    equal(reader.authors.get().size, 0)
    let [cut, same, short, long] = reader.list.get()

    // The article is not loaded when the feed has its own intro
    equal(cut!.full, null)
    equal(cut!.more, 1)
    equal(same!.full, null)
    equal(same!.more, 0)

    // Without the feed’s intro the card cuts the article itself.
    // An empty intro is the same as no intro, so it comes as `null`
    equal(short!.full, 'Short article')
    equal(short!.more, 0)
    equal(long!.intro, null)
    equal(long!.full!.length, 6000)
    equal(long!.more, 0)
  })

  test('loads media with their sizes', async () => {
    let feedId = await addFeed(testFeed({ reader: 'feed' }))
    let first = { type: 'image', url: 'https://example.com/a.png' }
    let second = { type: 'image', url: 'https://example.com/b.png' }
    await addPost(
      testPost({
        feedId,
        media: [first, second],
        mediaSizes: [{ height: 10, width: 20 }, null],
        publishedAt: 2,
        reading: 'slow'
      })
    )
    await addPost(testPost({ feedId, publishedAt: 1, reading: 'slow' }))

    let page = openPage({ params: { feed: feedId }, route: 'slow' })
    await waitLoading(page.postsLoading)
    let reader = ensureReader(page.posts, 'feed')
    deepEqual(
      reader.list.get().map(post => post.media),
      [[{ ...first, size: { height: 10, width: 20 } }, second], []]
    )
  })

  test('updates cards on post changes', async () => {
    let feedId = await addFeed(testFeed({ reader: 'feed' }))
    let image = { type: 'image', url: 'https://example.com/a.png' }
    let first = await addPost(
      testPost({ feedId, publishedAt: 2, reading: 'slow', title: '1' })
    )
    await addPost(
      testPost({ feedId, publishedAt: 1, reading: 'slow', title: '2' })
    )

    let page = openPage({ params: { feed: feedId }, route: 'slow' })
    await waitLoading(page.postsLoading)
    let reader = ensureReader(page.posts, 'feed')
    let second = reader.list.get()[1]

    await changePost(first, { media: [image], mediaSizes: [null] })
    await waitFor(reader.list, list => list[0]!.media.length > 0, 5000)
    deepEqual(reader.list.get()[0]!.media, [image])
    equal(reader.list.get()[1], second)

    await addPost(
      testPost({ feedId, publishedAt: 3, reading: 'slow', title: '3' })
    )
    await changePost(first, { title: 'Changed' })
    await waitFor(reader.list, list => list[0]!.title === 'Changed', 5000)
    deepEqual(titles(reader), ['Changed', '2'])
  })

  test('loads social fields', async () => {
    let feedId = await addFeed(testFeed({ reader: 'feed' }))
    let social = {
      author: { title: 'Author', url: 'https://example.com/@author' },
      preview: { url: 'https://example.com/' },
      quoted: { missing: true },
      repostedBy: { title: 'Reposter' },
      unsupported: true,
      warning: 'Spoiler'
    }
    await addPost(testPost({ feedId, reading: 'slow', ...social }))

    let page = openPage({ params: { feed: feedId }, route: 'slow' })
    await waitLoading(page.postsLoading)
    let post = ensureReader(page.posts, 'feed').list.get()[0]!
    deepEqual(
      {
        author: post.author,
        preview: post.preview,
        quoted: post.quoted,
        repostedBy: post.repostedBy,
        unsupported: post.unsupported,
        warning: post.warning
      },
      {
        ...social,
        author: { ...social.author, handle: 'example.com/@author' }
      }
    )
  })

  test('shows reposter as author of self-repost', async () => {
    let feedId = await addFeed(testFeed({ reader: 'feed' }))
    let bob = { avatar: 'https://bob.social/a.png', title: 'Bob' }
    await addPost(testPost({ feedId, reading: 'slow', repostedBy: bob }))

    let page = openPage({ params: { feed: feedId }, route: 'slow' })
    await waitLoading(page.postsLoading)
    let post = ensureReader(page.posts, 'feed').list.get()[0]!
    deepEqual(post.author, { ...bob, handle: undefined })
  })

  test('reads account posts', async () => {
    let categoryId = await addCategory({ reader: 'feed', title: 'A' })
    let other = await addCategory({ title: 'B' })
    let feedId = await addFeed(
      testFeed({
        categoryId,
        loader: 'mastodon',
        url: 'https://chaos.social/@a'
      })
    )
    let accountId = await addAccount(testAccount({ categoryId }))
    let otherAccount = await addAccount(testAccount({ categoryId: other }))
    function accountPost(
      id: string,
      sortedAt: number,
      fields: Parameters<typeof testPost>[0] = {}
    ): ReturnType<typeof testPost> {
      return testPost({
        accountId,
        author: { title: 'Bob', url: 'https://bob.social/@bob' },
        feedId: null,
        id,
        publishedAt: sortedAt,
        reading: 'fast',
        title: id,
        ...fields
      })
    }
    await addPost([
      testPost({
        feedId,
        id: 'f1',
        publishedAt: 1,
        reading: 'fast',
        title: 'f1'
      }),
      accountPost('a1', 3, { threadId: 'a1' }),
      accountPost('a2', 4, { merged: true, threadId: 'a1' }),
      accountPost('a3', 2),
      accountPost('o1', 5, { accountId: otherAccount })
    ])

    let page = openPage({ params: { category: categoryId }, route: 'fast' })
    await waitLoading(page.loading)
    let reader = ensureReader(page.posts, 'feed')
    deepEqual(titles(reader), ['a1', 'a3', 'f1'])
    deepEqual([...reader.authors.get().keys()], [feedId])
    let authors = reader.authors.get()
    let [first, , feedPost] = reader.list.get()
    equal(getFeedAuthor(first!, authors), undefined)
    equal(first!.loader, 'mastodon')
    // Text loads images with loader’s URL only for posts of this loader
    for (let posts of [
      await loadPostsPage({ feedId, reading: 'fast' }, topCursor(), 10),
      await loadPostsRange({ feedId, reading: 'fast' }, topCursor(), undefined)
    ]) {
      equal(posts[0]!.loader, 'mastodon')
    }
    equal(getFeedAuthor(feedPost!, authors)?.feedId, feedId)
    equal(getFeedAuthor(feedPost!, authors)?.round, true)
    equal(getFeedAuthor(feedPost!, authors)?.handle, '@a@chaos.social')
    equal(getFeedAuthor(feedPost!, undefined), undefined)
    equal(
      getFeedAuthor(
        toPreviewPost({ id: 'preview', originId: 'p' }, 'rss'),
        authors
      ),
      undefined
    )
    equal(reader.list.get()[0]!.threadSize, 2)
    equal(reader.list.get()[0]!.author?.title, 'Bob')

    let params = {
      category: atom<string | undefined>(),
      feed: atom<string | undefined>(),
      from: atom<string | undefined>()
    }
    let filter = { categoryId, reading: 'fast' as const }
    equal(await hasUnreadPosts('fast', { categoryId }), true)
    let list = listReader(filter, params)!
    await waitLoading(list.loading)
    deepEqual(
      list.list.get().map(post => post.title),
      ['a1', 'a3', 'f1']
    )

    await changeRead(['a1'], true)
    await setTimeout(10)
    equal(list.list.get()[0]!.read, 1)
    deepEqual((await loadReadPostIds(filter)).toSorted(), ['a1', 'a2'])
    list.exit()

    await reader.readPage()
    await setTimeout(10)
    equal(await hasUnreadPosts('fast', { categoryId }), false)
    equal((await loadPost('o1'))!.read, 0)
  })

  test('shows posts, which services have only during reading', async t => {
    let service = loaders.telegram
    let ad = {
      dynamic: 'sponsored' as const,
      full: '<p>Text</p>',
      originId: '9',
      title: 'Shop',
      url: 'https://shop.example.com/'
    }
    let failing: Error | undefined
    let loaded = 0
    let withAuth: string[] = []
    let { getDynamicPosts } = service
    t.after(() => {
      service.getDynamicPosts = getDynamicPosts
    })
    service.getDynamicPosts = (url, loaderData, auth) => {
      loaded += 1
      if (auth) withAuth.push(url)
      if (failing) return Promise.reject(failing)
      return Promise.resolve(url === 'https://t.me/ads' ? [ad] : [])
    }

    let accountId = await addAccount(
      testAccount({ credentials: null, service: 'telegram' })
    )
    let signedOut = await addAccount(
      testAccount({ credentials: null, service: 'telegram' })
    )
    deviceSessions.set({ [accountId]: { device: 'name', service: 'telegram' } })
    t.after(() => {
      deviceSessions.set({})
    })
    let categoryId = await addCategory({ reader: 'feed', title: 'A' })
    let [ads, free, away, rss, fast] = await Promise.all(
      [
        { accountId, loader: 'telegram' as const, url: 'https://t.me/ads' },
        { accountId, loader: 'telegram' as const, url: 'https://t.me/free' },
        {
          accountId: signedOut,
          loader: 'telegram' as const,
          url: 'https://t.me/away'
        },
        { url: 'https://example.com/rss' },
        {
          accountId,
          categoryId,
          loader: 'telegram' as const,
          url: 'https://t.me/ads'
        }
      ].map(feed => addFeed(testFeed({ reader: 'feed', ...feed })))
    )
    for (let feedId of [ads!, free!, away!, rss!]) {
      await addPost(testPost({ feedId, reading: 'slow' }))
    }
    await addPost(testPost({ feedId: fast!, reading: 'fast' }))

    async function loadDynamic(
      params: { category: string } | { feed: string }
    ): Promise<object[]> {
      openRoute({ params: {}, route: 'about' })
      let page =
        'feed' in params
          ? openPage({ params, route: 'slow' })
          : openPage({ params, route: 'fast' })
      await waitLoading(page.postsLoading)
      let { dynamic } = ensureReader(page.posts, 'feed')
      t.after(dynamic.listen(() => {}))
      await setTimeout(10)
      return dynamic.get().map(post => ({
        dynamic: post.dynamic,
        full: post.full,
        id: post.id,
        loader: post.loader,
        title: post.title,
        url: post.url
      }))
    }

    t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 })
    let shown = [
      {
        dynamic: 'sponsored',
        full: '<p>Text</p>',
        id: `${ads} 9`,
        loader: 'telegram',
        title: 'Shop',
        url: 'https://shop.example.com/'
      }
    ]
    deepEqual(await loadDynamic({ feed: ads! }), shown)
    deepEqual(await loadDynamic({ feed: free! }), [])
    deepEqual(await loadDynamic({ feed: away! }), [])
    deepEqual(await loadDynamic({ feed: rss! }), [])
    equal(loaded, 3)
    deepEqual(withAuth, ['https://t.me/ads', 'https://t.me/free'])

    // Fast list mixes feeds and should not grow by posts of every of them
    deepEqual(await loadDynamic({ category: categoryId }), [])
    equal(loaded, 3)

    t.mock.timers.tick(299_000)
    deepEqual(await loadDynamic({ feed: ads! }), shown)
    equal(loaded, 3)

    t.mock.timers.tick(2000)
    failing = new Error('Telegram is offline')
    failing.name = 'TelegramError'
    deepEqual(await loadDynamic({ feed: ads! }), [])
    equal(loaded, 4)

    t.mock.timers.tick(301_000)
    failing = undefined
    saveDataMode.set('on')
    t.after(() => {
      saveDataMode.set('auto')
    })
    deepEqual(await loadDynamic({ feed: ads! }), [])
    equal(loaded, 4)

    saveDataMode.set('auto')
    failing = new Error('Bug')
    await expectWarning(async () => {
      deepEqual(await loadDynamic({ feed: ads! }), [])
    }, [failing])
  })
})
