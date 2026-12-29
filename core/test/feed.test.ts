import { restoreAll, spyOn } from 'nanospy'
import { atom, cleanStores } from 'nanostores'
import { deepEqual, equal } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'

import {
  addAccount,
  addCandidate,
  addCategory,
  addFeed,
  createPostsList,
  deleteFeed,
  type FeedValue,
  findFeeds,
  getFeedStats,
  getFeedStatsBar,
  getFeedLatestPosts,
  getTables,
  loadFeed,
  loaders,
  loadPosts,
  newFeedPosts,
  newFeedPostsOn,
  parseFeedQuery,
  saveDataMode,
  seenBuffer,
  testAccount,
  testFeed,
  trackSeen,
  updateFeedData
} from '../index.ts'
import {
  checkAndRemoveRequestMock,
  cleanClient,
  expectRequest,
  expectWarning,
  mockRequest,
  setupNodeDom,
  startClient,
  waitUntil
} from './utils.ts'

setupNodeDom()

describe('feed', () => {
  beforeEach(() => {
    mockRequest()
    startClient()
  })

  afterEach(async () => {
    saveDataMode.set('auto')
    newFeedPosts.set(10)
    await cleanClient()
    restoreAll()
    checkAndRemoveRequestMock()
  })

  function expectIcon(url: string): void {
    expectRequest(url).andRespond(200, 'IMAGE', 'image/png')
  }

  async function getAvatar(feedId: string): Promise<null | string | undefined> {
    return (await loadFeed(feedId))?.avatar
  }

  test('keeps loader data', async () => {
    let candidate = {
      loader: loaders.mastodon,
      name: 'mastodon' as const,
      title: 'Jane',
      url: 'https://mastodon.social/@jane'
    }
    spyOn(loaders.mastodon, 'loadFeedData', (task, url) => {
      return Promise.resolve({ title: 'Jane', url })
    })
    let statuses =
      'https://mastodon.social/api/v1/accounts/1/statuses?exclude_replies=true'
    expectRequest(
      'https://mastodon.social/api/v1/accounts/lookup?acct=jane'
    ).andRespond(200, '{"id":"1"}', 'application/json')
    expectRequest(statuses).andRespond(200, '[]', 'application/json')
    let feed = await loadFeed(await addCandidate(candidate))
    equal(feed!.loaderData, '{"id":"1"}')
    equal(feed!.lastPublishedAt, null)

    expectRequest(statuses).andRespond(200, '[]', 'application/json')
    await getFeedLatestPosts(feed!).loading

    expectRequest(
      'https://mastodon.social/api/v1/accounts/lookup?acct=jane'
    ).andRespond(404)
    expectRequest(
      'https://mastodon.social/api/v1/accounts/lookup?acct=jane'
    ).andRespond(404)
    let broken = await loadFeed(await addCandidate(candidate))
    equal(broken!.loaderData, null)
  })

  test('saves feed creation time', async () => {
    let now = Math.round(Date.now() / 1000)
    let one = await addFeed(testFeed())
    let [two, restored] = await addFeed([
      testFeed(),
      testFeed({ createdAt: 1 })
    ])
    equal(((await loadFeed(one))?.createdAt ?? 0) >= now, true)
    equal(((await loadFeed(two!))?.createdAt ?? 0) >= now, true)
    equal((await loadFeed(restored!))?.createdAt, 1)
  })

  test('counts thread as one post of new feed', async () => {
    spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() => {
        return Promise.resolve([
          [
            { originId: 'start', publishedAt: 100 },
            { originId: 'part1', publishedAt: 50, selfReplyTo: 'start' },
            { originId: 'part2', publishedAt: 60, selfReplyTo: 'part1' },
            ...Array.from({ length: 10 }, (_, i) => ({
              originId: `post${i}`,
              publishedAt: 90 - i
            }))
          ],
          undefined
        ])
      })
    })
    await addCandidate(
      {
        loader: loaders.rss,
        name: 'rss',
        title: 'Jane',
        url: 'https://a.com/rss'
      },
      { avatar: 'https://a.com/icon.png' }
    )
    deepEqual(
      Object.fromEntries(
        (await loadPosts()).map(post => [post.originId, post.threadId])
      ),
      {
        part1: 'start',
        part2: 'start',
        start: 'start',
        ...Object.fromEntries(
          Array.from({ length: 9 }, (_, i) => [`post${i}`, null])
        )
      }
    )
  })

  test('adds as many latest posts as the setting allows', async () => {
    spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() => {
        return Promise.resolve([
          [3, 2, 1].map(i => ({ originId: `${i}`, publishedAt: i })),
          undefined
        ])
      })
    })
    let candidate = {
      loader: loaders.rss,
      name: 'rss' as const,
      title: 'Blog',
      url: 'https://a.com/rss'
    }
    let fields = { avatar: 'https://a.com/icon.png' }
    newFeedPosts.set(2)
    equal(newFeedPostsOn.get(), true)
    newFeedPostsOn.set(true)
    equal(newFeedPosts.get(), 2)
    await addCandidate(candidate, fields)
    deepEqual(
      (await loadPosts()).map(post => post.originId),
      ['3', '2']
    )

    newFeedPostsOn.set(false)
    equal(newFeedPosts.get(), 0)
    let feedId = await addCandidate(
      { ...candidate, url: 'https://b.com/rss' },
      fields
    )
    deepEqual(
      (await loadPosts()).map(post => post.originId),
      ['3', '2']
    )
    equal((await loadFeed(feedId))!.lastOriginId, '3')

    newFeedPostsOn.set(true)
    equal(newFeedPosts.get(), 10)
  })

  test('saves avatar on adding', async () => {
    let candidate = {
      loader: loaders.rss,
      name: 'rss' as const,
      title: 'Blog',
      url: 'https://a.com/blog/rss'
    }
    spyOn(loaders.rss, 'getPosts', () =>
      createPostsList(() => Promise.resolve([[], undefined]))
    )
    expectRequest(candidate.url).andRespond(
      200,
      '<rss><channel><image><url>logo.png</url></image></channel></rss>',
      'application/rss+xml'
    )
    expectIcon('https://a.com/blog/logo.png')
    equal(
      await getAvatar(await addCandidate(candidate)),
      'https://a.com/blog/logo.png'
    )

    equal(
      await getAvatar(
        await addCandidate(candidate, { avatar: 'https://a.com/icon.png' })
      ),
      'https://a.com/icon.png'
    )
  })

  test('takes avatar from the feed', async () => {
    let feedId = await addFeed(
      testFeed({ loader: 'rss', url: 'https://a.com/blog/rss' })
    )
    expectRequest('https://a.com/blog/rss').andRespond(
      200,
      '<rss><channel><image><url>logo.png</url></image></channel></rss>',
      'application/rss+xml'
    )
    expectIcon('https://a.com/blog/logo.png')
    await updateFeedData(feedId)
    equal(await getAvatar(feedId), 'https://a.com/blog/logo.png')

    await updateFeedData(feedId)
  })

  test('switches feed to new account of moved author', async () => {
    let feedId = await addFeed(
      testFeed({
        loader: 'mastodon',
        originTitle: 'Ann',
        title: 'Ann',
        url: 'https://one.social/@ann'
      })
    )
    let moved = {
      acct: 'ann',
      avatar: 'https://two.social/ann.png',
      display_name: 'Ann Two',
      id: 'ann-2',
      url: 'https://two.social/@ann',
      username: 'ann'
    }
    let old = JSON.stringify({ ...moved, id: 'ann-1', moved })
    let failed = await addFeed(
      testFeed({ loader: 'mastodon', url: 'https://one.social/@ann' })
    )
    expectRequest(
      'https://one.social/api/v1/accounts/lookup?acct=ann'
    ).andRespond(200, old, 'application/json')
    for (let i = 0; i < 3; i++) {
      expectRequest(
        'https://one.social/api/v1/accounts/lookup?acct=ann'
      ).andRespond(500)
    }
    equal(await updateFeedData(failed), 'https://two.social/ann.png')
    equal((await loadFeed(failed))!.url, 'https://one.social/@ann')

    for (let i = 0; i < 2; i++) {
      expectRequest(
        'https://one.social/api/v1/accounts/lookup?acct=ann'
      ).andRespond(200, old, 'application/json')
    }
    expectRequest(
      'https://two.social/api/v1/accounts/lookup?acct=ann'
    ).andRespond(200, JSON.stringify(moved), 'application/json')

    equal(await updateFeedData(feedId), 'https://two.social/ann.png')
    let feed = (await loadFeed(feedId))!
    deepEqual(
      [feed.url, feed.loaderData, feed.title, feed.avatar],
      [
        'https://two.social/@ann',
        '{"id":"ann-2"}',
        'Ann Two',
        'https://two.social/ann.png'
      ]
    )
  })

  test('does not update feed data in Save Data mode', async () => {
    let feedId = await addFeed(
      testFeed({ avatar: 'https://a.com/old.png', loader: 'rss' })
    )
    saveDataMode.set('on')
    equal(await updateFeedData(feedId), 'https://a.com/old.png')
  })

  test('prefers SVG icon from the site', async () => {
    let feedId = await addFeed(
      testFeed({ loader: 'rss', url: 'https://a.com/blog/rss' })
    )
    expectRequest('https://a.com/blog/rss').andRespond(
      200,
      '<rss><channel></channel></rss>',
      'application/rss+xml'
    )
    expectRequest('https://a.com/').andRespond(
      200,
      '<!DOCTYPE html><html><head>' +
        '<link rel="apple-touch-icon" href="/apple.png">' +
        '<link rel="shortcut icon" href="/icon.png">' +
        '<link rel="icon" href="/icon.svg?v=1">' +
        '</head></html>'
    )
    expectIcon('https://a.com/icon.svg?v=1')
    await updateFeedData(feedId)
    equal(await getAvatar(feedId), 'https://a.com/icon.svg?v=1')
  })

  test('picks the smallest sharp icon', async () => {
    let cases: [string, string][] = [
      [
        '<link rel="icon" sizes="16x16" href="/16.png">' +
          '<link rel="icon" sizes="192x192" href="/192.png">' +
          '<link rel="icon" sizes="512x512" href="/512.png">' +
          '<link rel="icon" sizes="152x152" href="/152.png">',
        '/152.png'
      ],
      [
        '<link rel="icon" sizes="16x16" href="/16.png">' +
          '<link rel="icon" sizes="32x32 48x48" href="/48.png">',
        '/48.png'
      ],
      [
        '<link rel="icon" sizes="512x512" href="/512.png">' +
          '<link rel="icon" sizes="any" href="/any.ico">',
        '/any.ico'
      ],
      [
        '<link rel="icon" href="/unknown.png">' +
          '<link rel="apple-touch-icon" href="/apple.png">',
        '/apple.png'
      ],
      [
        '<link rel="icon" href="/first.png">' +
          '<link rel="icon" sizes="wrong" href="/second.png">',
        '/first.png'
      ]
    ]
    for (let [index, [html, avatar]] of cases.entries()) {
      let feedId = await addFeed(
        testFeed({ loader: 'rss', url: `https://${index}.com/rss` })
      )
      expectRequest(`https://${index}.com/rss`).andRespond(
        200,
        '<rss version="2.0"><channel></channel></rss>',
        'application/rss+xml'
      )
      expectRequest(`https://${index}.com/`).andRespond(
        200,
        `<!DOCTYPE html><html><head>${html}</head></html>`
      )
      expectIcon(`https://${index}.com${avatar}`)
      await updateFeedData(feedId)
      equal(await getAvatar(feedId), `https://${index}.com${avatar}`)
    }
  })

  test('skips icons, which can’t be loaded', async () => {
    let feedId = await addFeed(
      testFeed({ loader: 'rss', url: 'https://a.com/feed/' })
    )
    expectRequest('https://a.com/feed/').andRespond(
      200,
      '<rss><channel><image><url>/logo.png</url></image></channel></rss>',
      'application/rss+xml'
    )
    expectRequest('https://a.com/logo.png').andRespond(404)
    expectRequest('https://a.com/').andRespond(
      200,
      '<!DOCTYPE html><html><head>' +
        '<link rel="icon" sizes="96x96" href="/96.png">' +
        '<link rel="icon" sizes="32x32" href="/32.png">' +
        '<link rel="icon" type="image/svg+xml" href="/icon.svg">' +
        '<link rel="apple-touch-icon" sizes="152x152" href="/apple.png">' +
        '</head></html>'
    )
    expectRequest('https://a.com/icon.svg').andRespond(404)
    expectRequest('https://a.com/apple.png').andRespond(200, '<html>')
    expectRequest('https://a.com/96.png').andFail()
    expectIcon('https://a.com/32.png')
    await updateFeedData(feedId)
    equal(await getAvatar(feedId), 'https://a.com/32.png')
  })

  test('falls back to favicon.ico', async () => {
    let feedId = await addFeed(
      testFeed({ loader: 'atom', url: 'https://a.com/atom' })
    )
    expectRequest('https://a.com/atom').andRespond(
      200,
      '<feed xmlns="http://www.w3.org/2005/Atom"></feed>',
      'application/atom+xml'
    )
    expectRequest('https://a.com/').andRespond(
      200,
      '<!DOCTYPE html><html><head><link rel="icon" href=""></head></html>'
    )
    expectRequest('https://a.com/favicon.ico').andRespond(
      200,
      'ICO',
      'image/x-icon'
    )
    await updateFeedData(feedId)
    equal(await getAvatar(feedId), 'https://a.com/favicon.ico')
  })

  test('removes missed avatar', async () => {
    let feedId = await addFeed(
      testFeed({
        avatar: 'https://a.com/old.png',
        loader: 'jsonFeed',
        url: 'https://a.com/feed.json'
      })
    )
    expectRequest('https://a.com/feed.json').andRespond(
      200,
      JSON.stringify({
        items: [],
        title: 'A',
        version: 'https://jsonfeed.org/version/1.1'
      }),
      'application/feed+json'
    )
    expectRequest('https://a.com/').andRespond(404)
    expectRequest('https://a.com/favicon.ico').andRespond(200, '<html>')
    await updateFeedData(feedId)
    equal(await getAvatar(feedId), null)
  })

  test('ignores deleted feed', async () => {
    let feedId = await addFeed(
      testFeed({ loader: 'rss', url: 'https://a.com/rss' })
    )
    let reply = expectRequest('https://a.com/rss').andWait()
    expectIcon('https://a.com/a.png')
    let updating = updateFeedData(feedId)
    await deleteFeed(feedId)
    await reply(
      200,
      '<rss><channel><image><url>/a.png</url></image></channel></rss>',
      'application/rss+xml'
    )
    await updating
    equal(await loadFeed(feedId), undefined)

    await updateFeedData('unknown')
  })

  test('updates feed data', async () => {
    let profile =
      'https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile' +
      '?actor=user.bsky.social'
    function bluesky(title: string, originTitle: string): Promise<string> {
      return addFeed(
        testFeed({
          loader: 'bluesky',
          originTitle,
          title,
          url: 'https://bsky.app/profile/user.bsky.social'
        })
      )
    }
    function respondProfile(): void {
      expectRequest(profile).andRespond(
        200,
        JSON.stringify({
          avatar: 'https://cdn.bsky.app/user.jpg',
          did: 'did:plc:user',
          displayName: 'New',
          handle: 'user.bsky.social'
        }),
        'application/json'
      )
    }

    let followed = await bluesky('Old', 'Old')
    respondProfile()
    equal(await updateFeedData(followed), 'https://cdn.bsky.app/user.jpg')
    let feed = await loadFeed(followed)
    equal(feed?.title, 'New')
    equal(feed?.originTitle, 'New')
    equal(await updateFeedData(followed), 'https://cdn.bsky.app/user.jpg')

    let renamed = await bluesky('Mine', 'Old')
    respondProfile()
    await updateFeedData(renamed)
    feed = await loadFeed(renamed)
    equal(feed?.title, 'Mine')
    equal(feed?.originTitle, 'New')

    let failed = await bluesky('Old', 'Old')
    expectRequest(profile).andRespond(500)
    equal(await updateFeedData(failed), undefined)
    equal((await loadFeed(failed))?.title, 'Old')

    let broken = await addFeed(
      testFeed({ loader: 'bluesky', url: 'https://bsky.app/' })
    )
    await expectWarning(async () => {
      await updateFeedData(broken)
    }, [new TypeError("Cannot read properties of null (reading '1')")])
  })
})

describe('findFeeds()', () => {
  let titles = new Map<string, string>()
  let reactions = 0

  beforeEach(() => {
    startClient()
  })

  afterEach(async () => {
    seenBuffer.set(null)
    titles.clear()
    await cleanClient()
  })

  function ago(days: number): number {
    return Math.round(Date.now() / 1000) - days * 86400
  }

  async function add(feed: Partial<FeedValue>): Promise<string> {
    let id = await addFeed(testFeed(feed))
    titles.set(id, feed.title ?? id)
    return id
  }

  async function find(
    query: string,
    sort?: string,
    page = 0
  ): Promise<string[]> {
    let result = await findFeeds(parseFeedQuery(query), sort, page)
    return result.ids.map(id => titles.get(id)!)
  }

  async function react(
    feedId: string,
    types: ('dislike' | 'like' | 'link' | 'open')[],
    at = ago(0)
  ): Promise<void> {
    await getTables().reactions.create(
      types.map(type => {
        reactions += 1
        return { at, feedId, id: `reaction${reactions}`, type }
      })
    )
  }

  async function view(
    feedId: string,
    count: number,
    day = Math.floor(Date.now() / 86_400_000)
  ): Promise<void> {
    await getTables().views.create({
      day,
      days: [{ count, day }],
      feedId,
      id: `${feedId}-${day}`
    })
  }

  test('works without statistics on empty database', async () => {
    deepEqual(await findFeeds(parseFeedQuery(''), undefined, 0), {
      all: 0,
      found: 0,
      ids: [],
      pages: 0
    })
    await add({ title: 'A' })
    deepEqual(await find('liked:<100 seen:<10'), [])
    deepEqual(await find('seen:<10', '-seen'), ['A'])
    deepEqual(await find('', 'liked'), ['A'])
  })

  test('filters by every field', async () => {
    let tech = await addCategory({ title: 'Tech' })
    let account = await addAccount(
      testAccount({ categoryId: tech, reading: 'slow' })
    )
    let other = await addAccount(
      testAccount({ handle: '@b@mastodon.social', reading: 'fast' })
    )
    await add({
      categoryId: tech,
      lastPublishedAt: ago(10),
      loader: 'atom',
      reading: 'slow',
      title: 'Atom'
    })
    await add({
      lastPublishedAt: ago(400),
      loader: 'rss',
      title: 'RSS',
      url: 'https://example.com/feed.xml'
    })
    await add({
      accountId: account,
      categoryId: null,
      lastPublishedAt: ago(1),
      loader: 'mastodon',
      reading: null,
      title: 'Inherited'
    })
    await add({
      accountId: other,
      categoryId: null,
      loader: 'mastodon',
      reading: 'slow',
      title: 'Own'
    })

    deepEqual(await find(''), ['Atom', 'Inherited', 'Own', 'RSS'])
    deepEqual(await find(`category:${tech}`), ['Atom', 'Inherited'])
    deepEqual(await find('category:general'), ['Own', 'RSS'])
    deepEqual(await find(`account:${account}`), ['Inherited'])
    deepEqual(await find('via:rss'), ['Atom', 'RSS'])
    deepEqual(await find('format:rss'), ['RSS'])
    deepEqual(await find('via:mastodon'), ['Inherited', 'Own'])
    deepEqual(await find('via:rss format:atom'), ['Atom'])
    deepEqual(await find('via:telegram format:atom'), [])
    let releases = await add({ loader: 'releases', title: 'New' })
    deepEqual(await find('via:rss'), ['Atom', 'New', 'RSS'])
    deepEqual(await find('format:atom'), ['Atom'])
    await deleteFeed(releases)
    deepEqual(await find('reading:useful'), ['Atom', 'Inherited', 'Own'])
    deepEqual(await find('reading:fun'), ['RSS'])
    deepEqual(await find('last:<30'), ['Atom', 'Inherited'])
    deepEqual(await find('last:>5'), ['Atom', 'RSS'])
    deepEqual(await find('last:>5 last:<30'), ['Atom'])
    deepEqual(
      await find(`category:${tech} reading:useful via:rss last:<30 atom`),
      ['Atom']
    )
  })

  test('searches text in title and URL', async () => {
    await add({ title: 'Хабрахабр', url: 'https://habr.com/rss' })
    await add({ title: 'Ölçü', url: 'https://example.com/a' })
    await add({
      originTitle: 'Origin',
      title: 'Renamed',
      url: 'https://example.com/b'
    })
    await add({ title: 'C++ [weekly]?', url: 'https://example.com/c' })
    await add({ title: 'Star*', url: 'https://example.com/d' })
    await add({ title: 'Smashing Magazine', url: 'https://example.com/e' })
    await add({
      title: 'Bluesky',
      url: 'https://bsky.app/profile/elcansky.bsky.social'
    })
    await add({ title: 'Mastodon', url: 'https://mastodon.social/@user' })
    await add({ title: 'Pleroma', url: 'https://pleroma.site/users/user' })
    await add({ title: 'Telegram', url: 'https://t.me/durov' })

    deepEqual(await find('ХАБРАХ'), ['Хабрахабр'])
    deepEqual(await find('habr.COM'), ['Хабрахабр'])
    deepEqual(await find('öLÇ'), ['Ölçü'])
    deepEqual(await find('origin'), ['Renamed'])
    deepEqual(await find('[weekly]?'), ['C++ [weekly]?'])
    deepEqual(await find('r*'), ['Star*'])
    deepEqual(await find('a?'), [])
    deepEqual(await find('https://example.com/e'), ['Smashing Magazine'])
    deepEqual(await find('"smashing magazine"'), ['Smashing Magazine'])
    deepEqual(await find('smashing zine'), ['Smashing Magazine'])
    deepEqual(await find('smashing habr'), [])
    deepEqual(await find('@elcansky.bsky.social'), ['Bluesky'])
    deepEqual(await find('@elcan'), ['Bluesky'])
    deepEqual(await find('@user@mastodon.social'), ['Mastodon'])
    deepEqual(await find('@user@pleroma.site'), ['Pleroma'])
    deepEqual(await find('@user'), ['Mastodon'])
    deepEqual(await find('@durov'), ['Telegram'])
  })

  test('sorts by every column', async () => {
    let a = await add({ frequency: 1, lastPublishedAt: ago(5), title: 'A' })
    let b = await add({ frequency: 3, lastPublishedAt: ago(1), title: 'B' })
    let c = await add({ title: 'C' })
    let d = await add({ frequency: 2, lastPublishedAt: ago(3), title: 'D' })
    await view(a, 10)
    await react(a, ['like', 'like', 'dislike'])
    await view(b, 4)
    await react(b, ['like', 'open', 'dislike', 'dislike'])
    await view(d, 200)
    await view(c, 0)

    deepEqual(await find('', 'unknown'), ['A', 'B', 'C', 'D'])
    deepEqual(await find('', 'title'), ['A', 'B', 'C', 'D'])
    deepEqual(await find('', '-title'), ['D', 'C', 'B', 'A'])
    deepEqual(await find('', 'liked'), ['B', 'A', 'D', 'C'])
    deepEqual(await find('', '-liked'), ['D', 'A', 'B', 'C'])
    deepEqual(await find('', 'disliked'), ['B', 'A', 'D', 'C'])
    deepEqual(await find('', '-disliked'), ['D', 'A', 'B', 'C'])
    deepEqual(await find('', 'seen'), ['D', 'A', 'B', 'C'])
    deepEqual(await find('', '-seen'), ['C', 'B', 'A', 'D'])
    deepEqual(await find('', 'frequency'), ['B', 'D', 'A', 'C'])
    deepEqual(await find('', '-frequency'), ['A', 'D', 'B', 'C'])
    deepEqual(await find('', 'last'), ['B', 'D', 'A', 'C'])
    deepEqual(await find('', '-last'), ['A', 'D', 'B', 'C'])
  })

  test('counts shares as feed statistics', async t => {
    let ids = await Promise.all(
      ['A', 'B', 'C', 'D', 'E'].map(title => add({ title }))
    )
    let [a, b, c, d, e] = ids as [string, string, string, string, string]
    await view(a, 100)
    await react(
      a,
      Array.from({ length: 29 }, () => 'like' as const)
    )
    await react(a, ['dislike', 'dislike', 'dislike'])
    await view(b, 11)
    await react(b, ['like'])
    await react(c, ['like', 'link', 'dislike'])
    await view(d, 200)
    await view(e, 1)
    await react(e, ['dislike'])

    let stats = getFeedStats(atom(ids))
    t.after(() => {
      cleanStores(stats)
    })
    stats.listen(() => {})
    await waitUntil(() => stats.get().get(c)?.liked === 1)
    let shown = Object.fromEntries(
      ids.map(id => {
        let bar = getFeedStatsBar(stats.get().get(id)!)
        return [
          titles.get(id)!,
          [
            bar.total,
            Math.round(bar.likedOrOpenedShare * 100),
            Math.round(bar.dislikedShare * 100)
          ]
        ]
      })
    )
    deepEqual(shown, {
      A: [100, 29, 3],
      B: [11, 9, 0],
      C: [3, 66, 33],
      D: [200, 0, 0],
      E: [1, 0, 100]
    })

    deepEqual(await find('liked:<10'), ['B', 'D', 'E'])
    deepEqual(await find('liked:<9'), ['D', 'E'])
    deepEqual(await find('liked:>28'), ['A', 'C'])
    deepEqual(await find('liked:>29'), ['C'])
    deepEqual(await find('liked:<29'), ['B', 'D', 'E'])
    deepEqual(await find('disliked:>3'), ['C', 'E'])
    deepEqual(await find('disliked:<3'), ['B', 'D'])
    deepEqual(await find('seen:>99'), ['A', 'D'])
    deepEqual(await find('seen:<3'), ['E'])
    deepEqual(await find('seen:<3 seen:>0'), ['E'])
    deepEqual(await find('', '-liked'), ['D', 'E', 'B', 'A', 'C'])
  })

  test('counts only the last 90 days and the seen buffer', async () => {
    let a = await add({ title: 'A' })
    let b = await add({ title: 'B' })
    let today = Math.floor(Date.now() / 86_400_000)
    await view(a, 50, today - 90)
    await view(a, 1, today - 89)
    await react(b, ['like', 'like'], ago(91))
    deepEqual(await find('seen:>0'), ['A'])
    deepEqual(await find('seen:>1'), [])
    deepEqual(await find('liked:>0'), [])

    trackSeen(b, 3)
    deepEqual(await find('seen:>2'), ['B'])
  })

  test('returns pages', async () => {
    await getTables().feeds.create(
      Array.from({ length: 205 }, (_, i) => {
        let title = `Feed ${String(i).padStart(3, '0')}`
        return testFeed({ id: `feed${i}`, title })
      })
    )
    let first = await findFeeds(parseFeedQuery(''), undefined, 0)
    equal(first.found, 205)
    equal(first.all, 205)
    equal(first.pages, 3)
    equal(first.ids.length, 100)
    equal(first.ids[0], 'feed0')
    let last = await findFeeds(parseFeedQuery(''), undefined, 2)
    deepEqual(last.ids, ['feed200', 'feed201', 'feed202', 'feed203', 'feed204'])
    let after = await findFeeds(parseFeedQuery(''), undefined, 3)
    deepEqual(after, { all: 205, found: 0, ids: [], pages: 0 })
    let filtered = await findFeeds(parseFeedQuery('"Feed 20"'), undefined, 0)
    equal(filtered.found, 5)
    equal(filtered.all, 205)
  })
})
