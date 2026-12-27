import { restoreAll, type Spy, spyOn } from 'nanospy'
import { deepEqual, equal, fail, ok } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  accountsMessages,
  type AccountValue,
  addAccount,
  addFeed,
  addFilter,
  addPost,
  autoRefresh,
  changeFeed,
  changePost,
  clock,
  COACH_FEED,
  createPostsList,
  DEFAULT_REFRESH_STATISTICS,
  deleteAccount,
  deleteFeed,
  deletePost,
  downloadingCloudData,
  fastPostsMaxAge,
  type FeedValue,
  GENERAL_CATEGORY,
  getClient,
  getPull,
  getTables,
  HTTPStatusError,
  isRefreshing,
  lastRefresh,
  loadAccount,
  type LoadedAuthor,
  loaders,
  loadFeed,
  loadFeeds,
  loadPosts,
  loadPostsByFeed,
  loadRecentPosts,
  moveToLater,
  NetworkError,
  nightLock,
  organizeMessages,
  type OriginPost,
  parseCoachMessage,
  type ParsedPost,
  ParseError,
  type PostsListResult,
  type PostValue,
  refreshErrors,
  refreshOrOpenPopup,
  refreshPosts,
  refreshProgress,
  refreshStatistics,
  refreshStatus,
  refreshTotalProgress,
  robotsRecords,
  router,
  saveDataMode,
  seenBuffer,
  setPostReaction,
  setRequestMethod,
  stopRefreshing,
  syncedSettingsLoading,
  testAccount,
  testFeed,
  testPost,
  trackSeen,
  waitLoading
} from '../index.ts'
import { createCoachFeed } from '../loader/coach.ts'
import type { AccountLoader } from '../loader/common.ts'
import {
  checkAndRemoveRequestMock,
  cleanClient,
  createPromise,
  startClient,
  expectRequest,
  expectWarning,
  mockRequest,
  setTestNetwork,
  setupNodeDom,
  throws,
  waitUntil
} from './utils.ts'

setupNodeDom()

describe('refresh', () => {
  beforeEach(async () => {
    mockRequest()
    startClient()
    await waitLoading(syncedSettingsLoading)
    fastPostsMaxAge.set(0)
  })

  afterEach(async () => {
    fastPostsMaxAge.set(604800)
    refreshStatus.set('no')
    refreshStatistics.set({ ...DEFAULT_REFRESH_STATISTICS })
    await cleanClient()
    restoreAll()
    checkAndRemoveRequestMock()
  })

  async function getPostKeys<Key extends keyof PostValue>(
    key: Key
  ): Promise<PostValue[Key][]> {
    let posts = await loadPosts()
    return posts
      .toSorted((a, b) => a.originId.localeCompare(b.originId))
      .map(post => post[key])
  }

  test('is ready to be stopped from the start', () => {
    stopRefreshing()
  })

  test('deletes statistics of missing feeds once a day', async t => {
    let seenFeeds = (): string[] => Object.keys(seenBuffer.get()!.feeds)
    async function addOrphans(): Promise<void> {
      await setPostReaction({ feedId: 'missing', id: 'post' }, 'like')
      trackSeen('missing', 1)
    }
    t.after(() => {
      downloadingCloudData.set(false)
      seenBuffer.set(null)
    })

    await addOrphans()
    lastRefresh.set(Date.now() - 2 * 86_400_000)
    downloadingCloudData.set(true)
    await refreshPosts()
    equal((await getTables().reactions.load()).length, 1)
    deepEqual(seenFeeds(), ['missing'])

    lastRefresh.set(Date.now() - 2 * 86_400_000)
    downloadingCloudData.set(false)
    await refreshPosts()
    equal((await getTables().reactions.load()).length, 0)
    deepEqual(seenFeeds(), [])

    await addOrphans()
    await refreshPosts()
    equal((await getTables().reactions.load()).length, 1)
    deepEqual(seenFeeds(), ['missing'])
  })

  test('saves coach messages as posts of a normal feed', async () => {
    let year = 365 * 86400
    await createCoachFeed(GENERAL_CATEGORY)
    await addFeed(
      testFeed({ lastPublishedAt: Math.round(Date.now() / 1000) - 2 * year })
    )
    spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() => [[], undefined])
    })
    await refreshPosts()
    let [post] = await loadPostsByFeed(COACH_FEED)
    equal(parseCoachMessage(post?.loaderData)?.type, 'deadFeeds')
    equal(refreshStatistics.get().totalFeeds, 2)

    await refreshPosts()
    equal((await loadPostsByFeed(COACH_FEED)).length, 1)
  })

  test('updates posts', async () => {
    let feedId1 = await addFeed(
      testFeed({
        lastOriginId: 'post1',
        loader: 'rss',
        reading: 'slow',
        url: 'https://one.com/'
      })
    )
    let feedId2 = await addFeed(
      testFeed({
        lastOriginId: 'post2',
        lastPublishedAt: 5000,
        loader: 'atom',
        reading: 'fast',
        url: 'https://two.com/'
      })
    )
    await addFilter({
      action: 'slow',
      feedId: feedId2,
      query: '"slow"'
    })
    await addFilter({
      action: 'delete',
      feedId: feedId2,
      query: '"delete"'
    })

    deepEqual(refreshErrors.get(), [])
    equal(refreshStatus.get(), 'no')
    equal(isRefreshing.get(), false)
    equal(refreshProgress.get(), 0)
    deepEqual(refreshStatistics.get(), {
      errorFeeds: 0,
      errorRequests: 0,
      foundFast: 0,
      foundSlow: 0,
      initializing: false,
      processedFeeds: 0,
      totalFeeds: 0
    })

    let rss1 = createPromise<PostsListResult>()
    let rssLoad = spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() => rss1.promise())
    })
    let atom1 = createPromise<PostsListResult>()
    let atomLoad = spyOn(loaders.atom, 'getPosts', () => {
      return createPostsList(() => atom1.promise())
    })

    let finished = false
    refreshPosts().then(() => {
      finished = true
    })
    equal(refreshStatus.get(), 'refreshing')
    equal(isRefreshing.get(), true)
    equal(refreshProgress.get(), 0)
    deepEqual(refreshStatistics.get(), {
      errorFeeds: 0,
      errorRequests: 0,
      foundFast: 0,
      foundSlow: 0,
      initializing: 'sync',
      processedFeeds: 0,
      totalFeeds: 0
    })

    await setTimeout(10)
    equal(refreshProgress.get(), 0)
    deepEqual(refreshStatistics.get(), {
      errorFeeds: 0,
      errorRequests: 0,
      foundFast: 0,
      foundSlow: 0,
      initializing: false,
      processedFeeds: 0,
      totalFeeds: 2
    })
    equal(finished, false)
    equal(rssLoad.calls.length, 1)
    equal(rssLoad.calls[0]![1], 'https://one.com/')
    equal(atomLoad.calls.length, 1)
    equal(atomLoad.calls[0]![1], 'https://two.com/')

    rss1.resolve([
      [
        { originId: 'post3', title: '3' },
        { originId: 'post2', title: '2' },
        { originId: 'post1', title: '1' },
        { originId: 'post0', title: '0' }
      ],
      undefined
    ])
    await setTimeout(10)
    equal(refreshProgress.get(), 0.5)
    deepEqual(refreshTotalProgress.get(), { stage: 'posts', value: 0.5 })
    deepEqual(refreshStatistics.get(), {
      errorFeeds: 0,
      errorRequests: 0,
      foundFast: 0,
      foundSlow: 2,
      initializing: false,
      processedFeeds: 1,
      totalFeeds: 2
    })
    deepEqual(await getPostKeys('title'), ['2', '3'])
    deepEqual(await getPostKeys('reading'), ['slow', 'slow'])
    deepEqual(await getPostKeys('feedId'), [feedId1, feedId1])
    let publishedAt = (await getPostKeys('publishedAt'))[0]!
    ok(Math.abs(publishedAt - Date.now() / 1000) < 2)
    deepEqual((await loadFeed(feedId1))!.lastOriginId, 'post3')
    deepEqual((await loadFeed(feedId1))!.lastPublishedAt, null)

    let atom2 = atom1.next()
    atom1.resolve([
      [
        { originId: 'post9', publishedAt: 9000, title: '9 delete' },
        { originId: 'post8', publishedAt: 8000, title: '8 slow' },
        { originId: 'post7', publishedAt: 7000, title: '7' }
      ],
      () => atom2.promise()
    ])
    await setTimeout(10)
    equal(finished, false)
    equal(refreshProgress.get(), 0.5)
    deepEqual(refreshStatistics.get(), {
      errorFeeds: 0,
      errorRequests: 0,
      foundFast: 0,
      foundSlow: 2,
      initializing: false,
      processedFeeds: 1,
      totalFeeds: 2
    })
    deepEqual(await getPostKeys('title'), ['2', '3'])
    deepEqual((await loadFeed(feedId2))!.lastOriginId, 'post2')
    deepEqual((await loadFeed(feedId2))!.lastPublishedAt, 5000)

    atom2.resolve([
      [
        { originId: 'post6', publishedAt: 6000, title: '6' },
        { originId: 'post5', publishedAt: 5000, title: '5' },
        { originId: 'post4', publishedAt: 4000, title: '4' }
      ],
      () => {
        fail()
      }
    ])
    await setTimeout(10)
    deepEqual(await getPostKeys('title'), ['2', '3', '6', '7', '8 slow'])
    deepEqual(await getPostKeys('reading'), [
      'slow',
      'slow',
      'fast',
      'fast',
      'slow'
    ])
    deepEqual((await loadFeed(feedId2))!.lastOriginId, 'post9')
    deepEqual((await loadFeed(feedId2))!.lastPublishedAt, 9000)
    equal(finished, true)
    deepEqual(refreshErrors.get(), [])
    equal(refreshStatus.get(), 'done')
    equal(isRefreshing.get(), false)
    equal(refreshProgress.get(), 1)
    deepEqual(refreshStatistics.get(), {
      errorFeeds: 0,
      errorRequests: 0,
      foundFast: 2,
      foundSlow: 3,
      initializing: false,
      processedFeeds: 2,
      totalFeeds: 2
    })

    restoreAll()
    spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() => {
        return Promise.resolve([[{ originId: 'post3', title: '3' }], undefined])
      })
    })
    spyOn(loaders.atom, 'getPosts', () => {
      return createPostsList(() => {
        return Promise.resolve([
          [{ originId: 'post9', publishedAt: 9000, title: '9 delete' }],
          undefined
        ])
      })
    })

    await setTimeout(1500)
    equal(refreshStatus.get(), 'no')

    refreshPosts()
    equal(refreshStatus.get(), 'refreshing')
    equal(refreshProgress.get(), 0)
    deepEqual(refreshStatistics.get(), {
      errorFeeds: 0,
      errorRequests: 0,
      foundFast: 0,
      foundSlow: 0,
      initializing: 'sync',
      processedFeeds: 0,
      totalFeeds: 0
    })
    await setTimeout(10)
    equal(refreshStatus.get(), 'done')
    equal(refreshProgress.get(), 1)
    deepEqual(await getPostKeys('title'), ['2', '3', '6', '7', '8 slow'])
  })

  test('is ready to feed deletion during refreshing', async () => {
    let feedId = await addFeed(
      testFeed({
        lastOriginId: 'post1',
        loader: 'rss',
        reading: 'slow'
      })
    )
    let rss1 = createPromise<PostsListResult>()
    spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() => rss1.promise())
    })

    refreshPosts()
    await setTimeout(10)

    let rss2 = rss1.next()
    rss1.resolve([
      [
        { originId: 'post6', title: '6' },
        { originId: 'post5', title: '5' },
        { originId: 'post4', title: '4' }
      ],
      () => rss2.promise()
    ])
    await setTimeout(10)
    deepEqual(await getPostKeys('title'), [])

    await deleteFeed(feedId)
    rss2.resolve([[{ originId: 'post3', title: '3' }], undefined])
    await setTimeout(10)
    equal(refreshStatus.get(), 'done')
    equal(await loadFeed(feedId), undefined)
    deepEqual(await getPostKeys('title'), [])
  })

  test('writes posts of all pages and feed marker together', async t => {
    let feedId = await addFeed(
      testFeed({
        lastOriginId: 'post1',
        loader: 'rss',
        reading: 'slow'
      })
    )
    let batches: string[][] = []
    t.after(
      getClient().log.on('batch', entries => {
        batches.push(entries.map(([action]) => action.type))
      })
    )

    let rss1 = createPromise<PostsListResult>()
    spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() => rss1.promise())
    })

    refreshPosts()
    await setTimeout(10)

    let rss2 = rss1.next()
    rss1.resolve([[{ originId: 'post4', title: '4' }], () => rss2.promise()])
    await setTimeout(10)
    deepEqual(await getPostKeys('title'), [])

    rss2.resolve([
      [
        { originId: 'post3', title: '3' },
        { originId: 'post1', title: '1' }
      ],
      undefined
    ])
    await setTimeout(10)

    deepEqual(await getPostKeys('title'), ['3', '4'])
    deepEqual(batches, [['posts/created', 'feeds/changed']])
    equal((await loadFeed(feedId))!.lastOriginId, 'post4')
  })

  test('saves frequency and refreshes frequent feeds first', async () => {
    let now = Math.round(Date.now() / 1000)
    function posts(url: string, count: number): ParsedPost[] {
      return Array.from({ length: count }, (_, i) => ({
        originId: `${url}${i}`,
        publishedAt: now - Math.round((i * 2 * 86400) / (count - 1))
      }))
    }
    let lists: Record<string, ParsedPost[]> = {
      'https://a.com/': [],
      'https://b.com/': posts('https://b.com/', 2),
      'https://c.com/': posts('https://c.com/', 20),
      'https://d.com/': posts('https://d.com/', 4)
    }
    function untouched(url: string): Partial<FeedValue> {
      return { lastOriginId: `${url}0`, lastPublishedAt: now, url }
    }
    let a = await addFeed(testFeed({ title: 'A', url: 'https://a.com/' }))
    let b = await addFeed(
      testFeed({ frequency: 0.5, title: 'B', ...untouched('https://b.com/') })
    )
    let c = await addFeed(
      testFeed({ frequency: 5, title: 'C', url: 'https://c.com/' })
    )
    let d = await addFeed(
      testFeed({ frequency: 2, title: 'D', ...untouched('https://d.com/') })
    )
    let load = spyOn(loaders.rss, 'getPosts', (task, url) => {
      return createPostsList(() => [lists[url]!, undefined])
    })

    await refreshPosts()
    deepEqual(
      load.calls.map(call => call[1]),
      ['https://c.com/', 'https://d.com/', 'https://b.com/', 'https://a.com/']
    )
    equal((await loadFeed(a))!.frequency, null)
    equal((await loadFeed(b))!.frequency, 1)
    equal((await loadFeed(c))!.frequency, 10)
    equal((await loadFeed(d))!.frequency, 2)
    equal((await loadFeed(a))!.refreshedAt, (await loadFeed(b))!.refreshedAt)
  })

  test('keeps future posts at the time of refresh', async () => {
    let now = Math.round(Date.now() / 1000)
    let feedId = await addFeed(testFeed({ lastPublishedAt: now - 100 }))
    let list: ParsedPost[] = [
      { originId: 'dec', publishedAt: now + 30 * 86400 },
      { originId: 'old', publishedAt: now - 200 }
    ]
    spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() => [list, undefined])
    })

    await refreshPosts()
    deepEqual(await getPostKeys('originId'), ['dec'])
    let added = (await loadPosts())[0]!
    equal(added.publishedAt, now + 30 * 86400)
    ok(added.sortedAt <= now + 1)
    ok((await loadFeed(feedId))!.lastPublishedAt! <= now + 1)
    await changePost(added.id, { read: 1, readAt: now })

    let later = Date.now() + 10_000
    spyOn(Date, 'now', () => later)
    list = [
      { originId: 'dec', publishedAt: now + 30 * 86400 },
      { originId: 'nov', publishedAt: now + 15 * 86400 },
      { originId: 'old', publishedAt: now - 200 }
    ]
    await refreshPosts()
    deepEqual(await getPostKeys('originId'), ['dec', 'nov'])
    deepEqual(await getPostKeys('read'), [1, 0])
  })

  test('does not add posts twice after a stopped refresh', async () => {
    await addFeed(
      testFeed({
        lastOriginId: 'post1',
        loader: 'rss',
        reading: 'slow'
      })
    )
    let rss2 = createPromise<PostsListResult>()
    spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() =>
        Promise.resolve([
          [
            { originId: 'post4', title: '4' },
            { originId: 'post3', title: '3' }
          ],
          () => rss2.promise()
        ])
      )
    })

    refreshPosts()
    await setTimeout(10)
    deepEqual(await getPostKeys('title'), [])
    stopRefreshing()

    refreshPosts()
    await setTimeout(10)
    rss2.resolve([[{ originId: 'post2', title: '2' }], undefined])
    await setTimeout(10)

    deepEqual(await getPostKeys('title'), ['2', '3', '4'])
    equal(refreshStatus.get(), 'done')
  })

  test('cancels refreshing', async () => {
    await addFeed(
      testFeed({
        lastOriginId: 'post1',
        url: 'https://one.com/'
      })
    )

    let rss = expectRequest('https://one.com/').andWait()
    refreshPosts()
    refreshPosts()
    refreshPosts()
    await setTimeout(10)

    stopRefreshing()
    equal(refreshStatus.get(), 'no')
    equal(rss.aborted, true)
    deepEqual(refreshStatistics.get(), {
      errorFeeds: 0,
      errorRequests: 0,
      foundFast: 0,
      foundSlow: 0,
      initializing: false,
      processedFeeds: 0,
      totalFeeds: 1
    })
    stopRefreshing()
    equal(refreshStatus.get(), 'no')
  })

  test('opens popup instead of the second refresh', async t => {
    await addFeed(testFeed({ url: 'https://one.com/' }))
    expectRequest('https://one.com/').andWait()
    t.after(() => {
      stopRefreshing()
    })

    refreshOrOpenPopup()
    await setTimeout(10)
    equal(refreshStatus.get(), 'refreshing')
    deepEqual(router.get().popups, [])

    refreshOrOpenPopup()
    refreshOrOpenPopup()
    deepEqual(router.get().popups, [{ param: '1', popup: 'refresh' }])
  })

  test('moves pulled icon like Android', () => {
    let start = { offset: 0, opacity: 0.3, ready: false, turn: 0 }
    deepEqual(getPull(-50), start)
    deepEqual(getPull(0), start)
    equal(getPull(64).offset, 32)
    equal(getPull(64).opacity, 0.3)
    equal(getPull(127).ready, false)
    equal(getPull(128).ready, true)
    equal(getPull(128).offset, 64)
    equal(getPull(128).opacity, 1)
    equal(getPull(128).turn, 1)
    equal(getPull(256).offset, 112)
    equal(getPull(384).offset, 128)
    equal(getPull(900).offset, 128)
  })

  test('is ready for network errors', async () => {
    await addFeed(
      testFeed({
        lastOriginId: 'post1',
        url: 'https://one.com/'
      })
    )
    let feed2 = await addFeed(
      testFeed({
        lastOriginId: 'post2',
        lastPublishedAt: 5000,
        loader: 'atom'
      })
    )

    let rssHadError = false
    spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(async () => {
        if (rssHadError) {
          return Promise.resolve([
            [{ originId: 'post1', title: '1' }],
            undefined
          ])
        } else {
          rssHadError = true
          throw new NetworkError(new TypeError('network error'))
        }
      })
    })
    let atomError = new HTTPStatusError(
      500,
      'server is down',
      '',
      new Headers()
    )
    spyOn(loaders.atom, 'getPosts', () => {
      return createPostsList(async () => {
        await setTimeout(1)
        throw atomError
      })
    })

    let icons: string[] = []
    refreshStatus.subscribe(icon => {
      icons.push(icon)
    })
    await expectWarning(async () => {
      refreshPosts()
      await setTimeout(50)
    }, [atomError])

    deepEqual(refreshStatistics.get(), {
      errorFeeds: 1,
      errorRequests: 4,
      foundFast: 0,
      foundSlow: 0,
      initializing: false,
      processedFeeds: 2,
      totalFeeds: 2
    })
    deepEqual(icons, ['no', 'refreshing', 'refreshingError', 'error'])
    deepEqual(
      refreshErrors.get().map(i => ['feed' in i && i.feed.id, i.error.name]),
      [[feed2, 'HTTPStatusError']]
    )

    await setTimeout(1500)
    equal(refreshStatus.get(), 'error')
  })

  test('is ready to not found previous ID and time', async () => {
    let feedId = await addFeed(
      testFeed({
        lastOriginId: 'post1',
        lastPublishedAt: 1000,
        url: 'https://one.com/'
      })
    )
    spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() => {
        return Promise.resolve([
          [
            { originId: 'post6', publishedAt: 6000, title: '6' },
            { originId: 'post5', publishedAt: 5000, title: '5' },
            { originId: 'post4', publishedAt: 4000, title: '4' }
          ],
          undefined
        ])
      })
    })

    refreshPosts()
    await setTimeout(50)
    equal(refreshStatus.get(), 'done')
    deepEqual(await getPostKeys('title'), ['4', '5', '6'])

    let feed = await loadFeed(feedId)
    deepEqual(feed!.lastOriginId, 'post6')
    deepEqual(feed!.lastPublishedAt, 6000)
  })

  test('fills empty last published time without new posts', async () => {
    let feedId = await addFeed(
      testFeed({ lastOriginId: 'post2', url: 'https://one.com/' })
    )
    spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() => {
        return Promise.resolve([
          [
            { originId: 'post1', publishedAt: 1000, title: '1' },
            { originId: 'post2', publishedAt: 2000, title: '2' }
          ],
          undefined
        ])
      })
    })

    refreshPosts()
    await setTimeout(10)
    equal(refreshStatus.get(), 'done')
    deepEqual(await getPostKeys('title'), [])

    let feed = await loadFeed(feedId)
    deepEqual(feed!.lastOriginId, 'post2')
    deepEqual(feed!.lastPublishedAt, 2000)
    ok(feed!.refreshedAt)
  })

  test('sorts posts', async () => {
    let feedId = await addFeed(
      testFeed({
        lastOriginId: 'post1',
        lastPublishedAt: 1000,
        url: 'https://one.com/'
      })
    )
    spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() => {
        return Promise.resolve([
          [
            { originId: 'post1', publishedAt: 1000, title: '1' },
            { originId: 'postY', title: 'Y' },
            { originId: 'post2', publishedAt: 2000, title: '2' },
            { originId: 'post4', publishedAt: 4000, title: '4' },
            { originId: 'post3', publishedAt: 3000, title: '3' },
            { originId: 'postX', title: 'X' }
          ],
          undefined
        ])
      })
    })

    refreshPosts()
    await setTimeout(10)
    equal(refreshStatus.get(), 'done')
    deepEqual(await getPostKeys('title'), ['2', '3', '4'])

    let feed = await loadFeed(feedId)
    deepEqual(feed!.lastOriginId, 'post4')
    deepEqual(feed!.lastPublishedAt, 4000)
  })

  test('adds parts of reposted thread', async () => {
    let bluesky = loaders.bluesky as Required<typeof loaders.bluesky>
    let feedId = await addFeed(
      testFeed({
        lastOriginId: 'post1',
        lastPublishedAt: 1000,
        loader: 'bluesky',
        url: 'https://bsky.app/profile/jane'
      })
    )
    let jane = { title: 'Jane' }
    spyOn(bluesky, 'getPosts', () => {
      return createPostsList(() => {
        return Promise.resolve([
          [
            {
              hasReplies: true,
              originId: 'start',
              publishedAt: 400,
              repostedBy: jane,
              sortedAt: 3000,
              title: 'start'
            },
            {
              originId: 'part2',
              publishedAt: 600,
              repostedBy: jane,
              repostedPart: true,
              sortedAt: 2500,
              title: 'part2'
            },
            {
              originId: 'single',
              publishedAt: 200,
              repostedBy: jane,
              sortedAt: 2000
            },
            { originId: 'post1', publishedAt: 1000, title: '1' }
          ],
          undefined
        ])
      })
    })
    let descendants = spyOn(bluesky, 'getThreadDescendants', () =>
      Promise.resolve([
        {
          hasReplies: true,
          originId: 'part1',
          publishedAt: 500,
          selfReplyTo: 'original',
          title: 'part1'
        },
        {
          originId: 'part2',
          publishedAt: 600,
          selfReplyTo: 'part1',
          title: 'part2'
        }
      ])
    )

    refreshPosts()
    await setTimeout(10)
    equal(refreshStatus.get(), 'done')
    deepEqual(
      descendants.calls.map(call => call[2]),
      ['start']
    )
    deepEqual(await getPostKeys('originId'), [
      'part1',
      'part2',
      'single',
      'start'
    ])
    deepEqual(await getPostKeys('threadId'), ['start', 'start', null, 'start'])
    deepEqual(await getPostKeys('merged'), [true, false, false, false])
    deepEqual(await getPostKeys('sortedAt'), [500, 2500, 2000, 3000])
    deepEqual(await getPostKeys('publishedAt'), [500, 600, 200, 400])
    deepEqual((await loadFeed(feedId))!.lastPublishedAt, 3000)
  })

  test('retries with some delay', async () => {
    await addFeed(testFeed({ url: 'https://a.com/' }))
    await addFeed(testFeed({ url: 'https://b.com/' }))
    await addFeed(testFeed({ url: 'https://c.com/' }))

    let aAttempts: number[] = []
    let bAttempts: number[] = []
    let cAttempts: number[] = []

    spyOn(loaders.rss, 'getPosts', (_, url) => {
      return createPostsList(() => {
        if (url === 'https://a.com/') {
          aAttempts.push(Date.now())
          if (aAttempts.length === 1) {
            let headers = new Headers()
            headers.set('Retry-After', '1')
            throw new HTTPStatusError(429, url, 'Rate limited', headers)
          } else {
            return [[{ originId: 'post1', title: '1' }], undefined]
          }
        } else if (url === 'https://b.com/') {
          bAttempts.push(Date.now())
          if (bAttempts.length === 1) {
            let futureTime = new Date(Date.now() + 2000).toUTCString()
            let headers = new Headers()
            headers.set('RateLimit-Reset', futureTime)
            throw new HTTPStatusError(429, url, 'Rate limited', headers)
          } else {
            return [[{ originId: 'post2', title: '2' }], undefined]
          }
        } else if (url === 'https://c.com/') {
          cAttempts.push(Date.now())
          if (cAttempts.length === 1) {
            let headers = new Headers()
            throw new HTTPStatusError(503, url, 'Service unavailable', headers)
          } else {
            return [[{ originId: 'post3', title: '3' }], undefined]
          }
        }
        return [[], undefined]
      })
    })

    refreshPosts()

    await setTimeout(10)
    equal(refreshStatistics.get().initializing, false)
    equal(aAttempts.length, 1)
    equal(bAttempts.length, 1)
    equal(cAttempts.length, 1)

    await waitLoading(isRefreshing)

    equal(aAttempts.length, 2)
    let aDiff = aAttempts[1]! - aAttempts[0]!
    // Milliseconds are truncated to seconds, so 1 second could be 900 ms
    ok(aDiff >= 900, `${aDiff}ms should be >= 900ms`)

    equal(bAttempts.length, 2)
    let bDiff = bAttempts[1]! - bAttempts[0]!
    ok(bDiff >= 900, `${bDiff}ms should be >= 900ms`)

    equal(cAttempts.length, 2)
    let cDiff = cAttempts[1]! - cAttempts[0]!
    ok(cDiff >= 900, `${cDiff}ms should be >= 900ms`)

    equal(refreshStatus.get(), 'done')
    deepEqual(refreshStatistics.get(), {
      errorFeeds: 0,
      errorRequests: 3,
      foundFast: 3,
      foundSlow: 0,
      initializing: false,
      processedFeeds: 3,
      totalFeeds: 3
    })
  })

  test('sends If-Modified-Since', async () => {
    await addFeed(testFeed())

    let requestCount = 0
    let capturedHeaders: Record<string, string>[] = []

    setRequestMethod((url, opts) => {
      capturedHeaders.push((opts?.headers ?? {}) as Record<string, string>)
      requestCount += 1
      if (requestCount === 1) {
        return Promise.resolve(
          new Response(
            `<?xml version="1.0"?>
            <rss><channel>
              <title>Feed</title>
              <item><link>https://example.com/1</link></item>
            </channel></rss>`,
            {
              headers: {
                'Content-Type': 'application/rss+xml',
                'Last-Modified': 'Thu, 01 Jan 2026 00:00:00 GMT'
              },
              status: 200
            }
          )
        )
      } else {
        return Promise.resolve(new Response(null, { status: 304 }))
      }
    })

    await refreshPosts()
    equal(requestCount, 1)
    equal(capturedHeaders[0]!['If-Modified-Since'], undefined)
    equal(refreshStatistics.get().errorRequests, 0)

    await refreshPosts()
    equal(requestCount, 2)
    equal(typeof capturedHeaders[1]!['If-Modified-Since'], 'string')
    equal(refreshStatistics.get().errorRequests, 0)
  })

  test('downloads full posts until site blocks robots', async t => {
    t.after(() => {
      robotsRecords.set({})
    })
    let feedId = await addFeed(
      testFeed({
        extract: true,
        lastOriginId: 'old',
        url: 'https://a.com/'
      })
    )
    let page: ParsedPost[] = [
      { full: 'Feed', intro: 'Intro', originId: '1', url: 'https://a.com/1' },
      { full: 'Old', originId: 'old', url: 'https://a.com/old' }
    ]
    spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() => Promise.resolve([page, undefined]))
    })
    let text = '<p>Long article text, which looks like a real one.</p>'
    expectRequest('https://a.com/robots.txt').andRespond(404)
    expectRequest('https://a.com/1').andRespond(
      200,
      `<!DOCTYPE html><html><body><article>${text.repeat(20)}</article>` +
        '<footer>Footer</footer></body></html>'
    )
    await refreshPosts()
    let posts = await loadPosts()
    ok(posts[0]!.full!.includes('Long article text'))
    ok(!posts[0]!.full!.includes('Footer'))
    equal(posts[0]!.intro, 'Intro')
    deepEqual(refreshErrors.get(), [])

    robotsRecords.set({
      'https://a.com': { checkedAt: 0, rules: [] }
    })
    page = [{ full: 'Feed', originId: '2', url: 'https://a.com/2' }, ...page]
    expectRequest('https://a.com/robots.txt').andRespond(
      200,
      'User-agent: *\nDisallow: /\n',
      'text/plain'
    )
    await refreshPosts()
    let blocked = (await loadPosts()).find(post => post.originId === '2')
    equal(blocked?.full, 'Feed')
    equal(blocked?.intro, null)
    equal((await loadFeed(feedId))?.extract, null)
    deepEqual(
      refreshErrors.get().map(i => ['feed' in i && i.feed.id, i.error.message]),
      [[feedId, organizeMessages.get().extractStopped]]
    )
    equal(refreshStatus.get(), 'error')

    page = [{ full: 'Feed', originId: '3', url: 'https://a.com/3' }, ...page]
    await refreshPosts()
    deepEqual(refreshErrors.get(), [])
  })

  test('keeps post in Read later when feed lists it again', async () => {
    let feedId = await addFeed(testFeed({ url: 'https://a.com/' }))
    spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() =>
        Promise.resolve([
          [{ full: 'Text', originId: '1', url: 'https://a.com/1' }],
          undefined
        ])
      )
    })
    await refreshPosts()
    let [saved] = await loadPosts()
    await moveToLater(saved!)

    await changeFeed(feedId, { lastOriginId: 'deleted' })
    await refreshPosts()
    let posts = await loadPosts()
    equal(posts.length, 1)
    equal(posts[0]!.feedId, null)
    ok(posts[0]!.later)
  })

  test('reports failed full post downloads', async t => {
    t.after(() => {
      robotsRecords.set({})
    })
    let feedId = await addFeed(
      testFeed({ extract: true, lastOriginId: 'old', url: 'https://a.com/' })
    )
    spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() =>
        Promise.resolve([
          [
            { full: 'Feed 1', originId: '1', url: 'https://a.com/1' },
            { full: 'Feed 2', originId: '2', url: 'https://a.com/2' },
            { full: 'Old', originId: 'old', url: 'https://a.com/old' }
          ],
          undefined
        ])
      )
    })
    expectRequest('https://a.com/robots.txt').andRespond(404)
    expectRequest('https://a.com/1').andRespond(200, '<html>Short</html>')
    expectRequest('https://a.com/2').andRespond(404)
    let noArticle = organizeMessages.get().extractNoArticle
    await expectWarning(() => refreshPosts(), [`UserFacingError: ${noArticle}`])
    deepEqual(
      (await loadPosts())
        .map(post => post.full)
        .toSorted((a, b) => String(a).localeCompare(String(b))),
      ['Feed 1', 'Feed 2']
    )
    equal((await loadFeed(feedId))?.extract, true)
    deepEqual(
      refreshErrors.get().map(i => ['feed' in i && i.feed.id, i.error.message]),
      [[feedId, noArticle]]
    )
    equal(refreshStatistics.get().errorRequests, 2)
    equal(refreshStatistics.get().errorFeeds, 1)
    equal(refreshStatus.get(), 'error')
  })

  test('deletes old fast posts before refresh', async () => {
    let now = Math.round(Date.now() / 1000)
    let day = 24 * 60 * 60
    await addPost([
      testPost({ feedId: null, originId: 'fast1', publishedAt: now - day }),
      testPost({ feedId: null, originId: 'fast3', publishedAt: now - 3 * day }),
      testPost({
        feedId: null,
        originId: 'fast10',
        publishedAt: now - 10 * day
      }),
      testPost({
        feedId: null,
        originId: 'slow10',
        publishedAt: now - 10 * day,
        reading: 'slow'
      })
    ])

    await refreshPosts()
    deepEqual(await getPostKeys('originId'), [
      'fast1',
      'fast10',
      'fast3',
      'slow10'
    ])

    fastPostsMaxAge.set(7 * day)
    await refreshPosts()
    deepEqual(await getPostKeys('originId'), ['fast1', 'fast3', 'slow10'])

    fastPostsMaxAge.set(2 * day)
    await refreshPosts()
    deepEqual(await getPostKeys('originId'), ['fast1', 'slow10'])
  })

  test('deletes expired posts and posts of deleted feeds', async () => {
    let now = Math.round(Date.now() / 1000)
    let feedId = await addFeed(
      testFeed({ lastOriginId: 'expired', loader: 'rss' })
    )
    spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() =>
        Promise.resolve([[{ originId: 'expired' }], undefined])
      )
    })
    await addPost([
      testPost({ expiresAt: now - 1, feedId, originId: 'expired' }),
      testPost({
        expiresAt: now - 1,
        feedId,
        originId: 'read',
        read: 1,
        readAt: now
      }),
      testPost({ expiresAt: now + 3600, feedId, originId: 'expiring' }),
      testPost({ feedId, originId: 'feed' }),
      testPost({ feedId: 'deleted', originId: 'orphan' }),
      testPost({ feedId: null, later: 1000, originId: 'later' }),
      testPost({ accountId: 'account', feedId: null, originId: 'account' })
    ])
    await refreshPosts()
    deepEqual(await getPostKeys('originId'), [
      'account',
      'expiring',
      'feed',
      'later'
    ])
  })

  test('deletes posts read more than a day ago before refresh', async () => {
    let now = Math.round(Date.now() / 1000)
    let day = 24 * 60 * 60
    await addPost([
      testPost({ feedId: null, originId: 'unread' }),
      testPost({ feedId: null, originId: 'returned', readAt: now - 2 * day }),
      testPost({ feedId: null, originId: 'shown', read: 1, readAt: now - 60 }),
      testPost({
        feedId: null,
        originId: 'today',
        read: 2,
        readAt: now - 3600
      }),
      testPost({
        feedId: null,
        originId: 'yesterday',
        read: 2,
        readAt: now - 2 * day
      }),
      testPost({
        feedId: null,
        merged: true,
        originId: 'part',
        read: 2,
        readAt: now - 2 * day,
        reading: 'slow'
      }),
      // Read in the old version, which had no time of reading
      testPost({ feedId: null, originId: 'legacy', read: 1 })
    ])

    await refreshPosts()
    deepEqual(await getPostKeys('originId'), [
      'returned',
      'shown',
      'today',
      'unread'
    ])
  })
})

const BOB = 'https://bob.social/@bob'

const NEWS = { title: '#news', url: 'https://mastodon.social/tags/news' }

describe('refresh of accounts', () => {
  beforeEach(async () => {
    mockRequest()
    startClient()
    await waitLoading(syncedSettingsLoading)
    fastPostsMaxAge.set(0)
  })

  afterEach(async () => {
    fastPostsMaxAge.set(604800)
    await cleanClient()
    restoreAll()
    checkAndRemoveRequestMock()
  })

  let signedIn = loaders.mastodon.account! as Required<AccountLoader>

  function syncedAccount(account: Partial<AccountValue> = {}): AccountValue {
    return testAccount({
      followsSyncedAt: Math.round(Date.now() / 1000),
      ...account
    })
  }

  function by(
    name: string,
    originId: string,
    fields: Partial<OriginPost> = {}
  ): OriginPost {
    return {
      author: { title: name, url: `https://${name}.social/@${name}` },
      id: originId,
      originId,
      ...fields
    }
  }

  function spyTimeline(
    ...pages: OriginPost[][]
  ): Spy<typeof signedIn.getTimeline> {
    return spyOn(signedIn, 'getTimeline', () => {
      function load(index: number): Promise<PostsListResult> {
        return Promise.resolve([
          pages[index]!,
          pages[index + 1] ? () => load(index + 1) : undefined
        ])
      }
      return createPostsList(() => load(0))
    })
  }

  async function loadSorted(): Promise<PostValue[]> {
    return (await loadPosts()).toSorted((a, b) => {
      return a.originId.localeCompare(b.originId)
    })
  }

  test('puts home timeline posts to feeds and account', async t => {
    let accountId = await addAccount(
      syncedAccount({
        lastPublishedAt: 100,
        reading: 'fast',
        refreshedAt: 10,
        url: 'https://me.social/@me'
      })
    )
    let virtual = await addFeed(
      testFeed({
        accountId,
        loader: 'mastodon',
        reading: 'slow',
        url: BOB
      })
    )
    await addFilter({
      action: 'delete',
      feedId: virtual,
      query: '"spam"'
    })
    await addFeed(
      testFeed({ loader: 'rss', url: 'https://carol.social/@carol' })
    )
    await addFeed(
      testFeed({
        accountId: 'other',
        loader: 'mastodon',
        url: 'https://erin.social/@erin'
      })
    )
    let rss = spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() => Promise.resolve([[], undefined]))
    })
    let mastodonFeeds = spyOn(loaders.mastodon, 'getPosts', () => {
      return createPostsList(() => Promise.resolve([[], undefined]))
    })
    let mastodon = loaders.mastodon as Required<typeof loaders.mastodon>
    spyOn(mastodon, 'getThreadAncestors', () =>
      Promise.resolve([{ full: 'Start', originId: 'd0', publishedAt: 240 }])
    )
    let timeline = spyTimeline([
      by('bob', 'b1', { full: 'Hi', publishedAt: 300 }),
      by('bob', 'b2', { full: 'spam', publishedAt: 290 }),
      by('carol', 'c1', { publishedAt: 280 }),
      by('erin', 'e1', { publishedAt: 275 }),
      by('gina', 'g1', { followedTag: NEWS, publishedAt: 274 }),
      by('bob', 'b3', { followedTag: NEWS, publishedAt: 273 }),
      by('me', 'm1', { followedTag: NEWS, publishedAt: 272 }),
      by('dave', 'd1', { publishedAt: 250, selfReplyTo: 'd0' }),
      by('frank', 'f1', {
        publishedAt: 100,
        repostedBy: { title: 'bob', url: BOB },
        sortedAt: 270
      }),
      by('dave', 'old', { publishedAt: 50 })
    ])
    let batches: string[][] = []
    t.after(
      getClient().log.on('batch', entries => {
        batches.push(entries.map(([action]) => action.type))
      })
    )

    await refreshPosts()
    deepEqual(
      batches.filter(types => types.includes('accounts/changed')),
      [
        [
          'posts/created',
          'accounts/changed',
          'feeds/changed',
          'feeds/changed',
          'feeds/changed'
        ]
      ]
    )
    equal(timeline.calls[0]![1].account.id, accountId)
    equal(timeline.calls[0]![2]!.refreshedAt, 10)
    equal(rss.calls.length, 1)
    equal(mastodonFeeds.calls.length, 0)

    let feeds = await loadFeeds()
    let dave = feeds.find(i => i.url === 'https://dave.social/@dave')!
    deepEqual(
      {
        accountId: dave.accountId,
        categoryId: dave.categoryId,
        loader: dave.loader,
        reading: dave.reading,
        title: dave.title
      },
      {
        accountId,
        categoryId: null,
        loader: 'mastodon',
        reading: null,
        title: 'dave'
      }
    )
    let news = feeds.find(i => i.url === NEWS.url)!
    deepEqual(
      [news.accountId, news.categoryId, news.reading, news.title],
      [accountId, null, null, '#news']
    )
    equal(feeds.length, 5)

    let posts = await loadSorted()
    deepEqual(
      posts.map(i => [
        i.originId,
        i.feedId,
        i.accountId,
        i.reading,
        i.author?.title ?? null,
        i.threadId
      ]),
      [
        ['b1', virtual, null, 'slow', null, null],
        ['b3', virtual, null, 'slow', null, null],
        ['d0', dave.id, null, 'fast', null, 'd0'],
        ['d1', dave.id, null, 'fast', null, 'd0'],
        ['f1', virtual, null, 'slow', 'frank', null],
        ['g1', news.id, null, 'fast', 'gina', null],
        ['m1', null, accountId, 'fast', 'me', null]
      ]
    )

    let account = await loadAccount(accountId)
    equal(account!.lastOriginId, 'b1')
    equal(account!.lastPublishedAt, 300)
    let feed = await loadFeed(virtual)
    equal(feed!.lastOriginId, 'b1')
    equal(feed!.lastPublishedAt, 300)
  })

  test('adds stories outside of the feed’s order', async t => {
    let now = Math.round(Date.now() / 1000)
    let accountId = await addAccount(syncedAccount({ lastPublishedAt: now }))
    let feedId = await addFeed(
      testFeed({
        accountId,
        lastOriginId: '5',
        lastPublishedAt: now,
        loader: 'mastodon',
        reading: 'slow'
      })
    )
    await addFilter({ action: 'delete', query: 'is:story and "spam"' })
    await addFilter({ action: 'slow', query: 'is:story and "useful"' })
    spyTimeline([])
    t.after(() => {
      delete loaders.mastodon.account!.getStories
    })
    let texts = ['fun', 'spam', 'useful']
    signedIn.getStories = (auth, feeds) => {
      equal(auth.account.id, accountId)
      deepEqual(
        feeds.map(feed => feed.id),
        [feedId]
      )
      if (feeds[0]!.loaderData === 'last') return Promise.resolve(new Map())
      return Promise.resolve(
        new Map([
          [
            feedId,
            {
              loaderData: 'last',
              posts: texts.map(full => ({
                full,
                originId: `story/${full}`,
                publishedAt: now - 3600,
                story: true
              }))
            }
          ]
        ])
      )
    }

    async function getReadings(): Promise<string[]> {
      return (await loadSorted()).map(i => `${i.originId} ${i.reading}`)
    }
    await refreshPosts()
    deepEqual(await getReadings(), ['story/fun fast', 'story/useful slow'])
    equal(refreshStatistics.get().foundFast, 1)
    equal(refreshStatistics.get().foundSlow, 1)

    await deletePost((await loadPosts()).map(post => post.id))
    await refreshPosts()
    equal((await loadPosts()).length, 0)
    equal(refreshStatistics.get().foundFast, 0)
    equal((await loadFeed(feedId))!.lastOriginId, '5')
    equal((await loadFeed(feedId))!.lastPublishedAt, now)

    signedIn.getStories = () => Promise.reject(new Error('No stories'))
    await expectWarning(() => refreshPosts(), [new Error('No stories')])
    equal(refreshStatus.get(), 'done')
    deepEqual(refreshErrors.get(), [])

    signedIn.getStories = () => {
      stopRefreshing()
      return Promise.resolve(
        new Map([
          [
            feedId,
            { loaderData: 'stopped', posts: [{ originId: 'story/stopped' }] }
          ]
        ])
      )
    }
    await refreshPosts()
    equal((await loadPosts()).length, 0)
    equal((await loadFeed(feedId))!.loaderData, 'last')
  })

  test('applies feed and global filters to the timeline', async () => {
    let accountId = await addAccount(
      syncedAccount({ lastPublishedAt: 100, url: 'https://me.social/@me' })
    )
    let bob = await addFeed(
      testFeed({ accountId, loader: 'mastodon', reading: 'fast', url: BOB })
    )
    await addFilter({ action: 'slow', feedId: bob, query: '"ad"' })
    await addFilter({ action: 'delete', query: '"ad" or "long"' })
    await addFilter({ action: 'delete', query: '"spam"' })
    spyTimeline([
      by('bob', 'b1', { full: 'ad', publishedAt: 300 }),
      by('bob', 'b2', { full: 'long', publishedAt: 290 }),
      by('bob', 'b3', { full: 'spam', publishedAt: 280 }),
      by('me', 'm1', { full: 'mine', publishedAt: 270 }),
      by('me', 'm2', { full: 'spam', publishedAt: 260 }),
      by('me', 'm3', { full: 'ad', publishedAt: 250 })
    ])

    await refreshPosts()
    deepEqual(
      (await loadSorted()).map(i => [i.originId, i.reading]),
      [
        ['b1', 'slow'],
        ['m1', 'fast']
      ]
    )
  })

  test('keeps reading of repost and its original separate', async () => {
    let accountId = await addAccount(syncedAccount({ reading: 'fast' }))
    let bob = await addFeed(
      testFeed({ accountId, loader: 'mastodon', reading: 'slow', url: BOB })
    )
    let dave = await addFeed(
      testFeed({
        accountId,
        loader: 'mastodon',
        url: 'https://dave.social/@dave'
      })
    )
    spyTimeline([
      by('dave', 'd1', {
        publishedAt: 100,
        repostedBy: { title: 'bob', url: BOB },
        sortedAt: 300
      }),
      by('dave', 'd1', { publishedAt: 100 })
    ])

    await refreshPosts()
    let posts = await loadPosts()
    deepEqual(Object.fromEntries(posts.map(i => [i.feedId, i.reading])), {
      [bob]: 'slow',
      [dave]: 'fast'
    })
  })

  test('sorts timeline by repost time', async () => {
    let accountId = await addAccount(syncedAccount({ lastPublishedAt: 200 }))
    spyTimeline([
      by('dave', 'new', { publishedAt: 210 }),
      by('dave', 'reposted', {
        publishedAt: 100,
        repostedBy: { title: 'erin', url: 'https://erin.social/@erin' },
        sortedAt: 300
      }),
      by('dave', 'old', { publishedAt: 150 })
    ])

    await refreshPosts()
    deepEqual(
      (await loadSorted()).map(i => [i.originId, i.sortedAt]),
      [
        ['new', 210],
        ['reposted', 300]
      ]
    )
    let account = await loadAccount(accountId)
    equal(account!.lastOriginId, 'reposted')
    equal(account!.lastPublishedAt, 300)
  })

  test('finds Bluesky feed by DID after handle change', async () => {
    let accountId = await addAccount(
      syncedAccount({ service: 'bluesky', url: 'https://bsky.app/profile/me' })
    )
    let alice = await addFeed(
      testFeed({
        accountId,
        loader: 'bluesky',
        loaderData: '{"did":"did:plc:alice"}',
        url: 'https://bsky.app/profile/alice.old'
      })
    )
    let renamed = {
      loaderData: '{"did":"did:plc:alice"}',
      title: 'Alice',
      url: 'https://bsky.app/profile/alice.new'
    }
    let bob = {
      loaderData: '{"did":"did:plc:bob"}',
      title: 'Bob',
      url: 'https://bsky.app/profile/bob'
    }
    spyOn(
      loaders.bluesky.account! as Required<AccountLoader>,
      'getTimeline',
      () => {
        return createPostsList(() =>
          Promise.resolve([
            [
              { author: renamed, originId: 'a1', publishedAt: 300 },
              {
                author: bob,
                originId: 'b1',
                publishedAt: 100,
                repostedBy: renamed,
                sortedAt: 290
              },
              { author: bob, originId: 'b2', publishedAt: 280 }
            ],
            undefined
          ])
        )
      }
    )

    await refreshPosts()
    let feeds = await loadFeeds()
    let created = feeds.find(i => i.url === bob.url)!
    deepEqual(
      feeds
        .toSorted((a, b) => a.id.localeCompare(b.id))
        .map(i => [i.id, i.url, i.loaderData]),
      [
        [
          alice,
          'https://bsky.app/profile/alice.old',
          '{"did":"did:plc:alice"}'
        ],
        [created.id, bob.url, bob.loaderData]
      ].toSorted((a, b) => a[0]!.localeCompare(b[0]!))
    )
    deepEqual(
      (await loadSorted()).map(i => [i.originId, i.feedId, i.author]),
      [
        ['a1', alice, null],
        ['b1', alice, { title: 'Bob', url: bob.url }],
        ['b2', created.id, null]
      ]
    )
  })

  test('loads every timeline page', async () => {
    let accountId = await addAccount(syncedAccount({ lastPublishedAt: 100 }))
    spyTimeline(
      [by('dave', '3', { publishedAt: 300 })],
      [
        by('dave', '2', { publishedAt: 200 }),
        by('dave', '3', { publishedAt: 300 })
      ],
      [by('dave', '1', { publishedAt: 50 })]
    )
    await refreshPosts()
    deepEqual(
      (await loadSorted()).map(i => i.originId),
      ['2', '3']
    )
    equal((await loadAccount(accountId))!.lastOriginId, '3')
  })

  test('loads retry and next timeline page before feeds', async () => {
    await addAccount(syncedAccount({ lastPublishedAt: 100 }))
    for (let i = 1; i <= 7; i++) {
      await addFeed(testFeed({ title: `${i}`, url: `https://${i}.com/` }))
    }
    let calls: string[] = []
    spyOn(signedIn, 'getTimeline', () => {
      return createPostsList(() => {
        calls.push('timeline 1')
        if (calls.length === 1) {
          let headers = new Headers({ 'Retry-After': '0' })
          throw new HTTPStatusError(429, 'timeline', 'Rate limited', headers)
        }
        return Promise.resolve([
          [by('dave', '2', { publishedAt: 200 })],
          () => {
            calls.push('timeline 2')
            return Promise.resolve([
              [by('dave', '1', { publishedAt: 150 })],
              undefined
            ])
          }
        ])
      })
    })
    spyOn(loaders.rss, 'getPosts', (task, url) => {
      calls.push(url)
      return createPostsList(async () => {
        await setTimeout(10)
        return [[], undefined]
      })
    })
    await refreshPosts()
    deepEqual(calls, [
      'timeline 1',
      'https://1.com/',
      'https://2.com/',
      'https://3.com/',
      'https://4.com/',
      'https://5.com/',
      'timeline 1',
      'timeline 2',
      'https://6.com/',
      'https://7.com/'
    ])
  })

  test('retries internal server error after other feeds', async () => {
    for (let i = 1; i <= 8; i++) {
      await addFeed(testFeed({ title: `${i}`, url: `https://${i}.com/` }))
    }
    let calls: string[] = []
    let failed = false
    spyOn(loaders.rss, 'getPosts', (task, url) => {
      calls.push(url)
      return createPostsList(async () => {
        await setTimeout(10)
        if (url === 'https://1.com/' && !failed) {
          failed = true
          throw new HTTPStatusError(500, url, 'Error', new Headers())
        }
        return [[], undefined]
      })
    })
    await refreshPosts()
    deepEqual(calls, [
      'https://1.com/',
      'https://2.com/',
      'https://3.com/',
      'https://4.com/',
      'https://5.com/',
      'https://6.com/',
      'https://7.com/',
      'https://8.com/',
      'https://1.com/'
    ])
    equal(refreshStatus.get(), 'done')
  })

  test('loads only the newest timeline page on the first refresh', async () => {
    let accountId = await addAccount(syncedAccount())
    let timeline = spyTimeline(
      [by('dave', '2', { publishedAt: 200 })],
      [by('dave', '1', { publishedAt: 100 })]
    )
    await refreshPosts()
    deepEqual(
      (await loadSorted()).map(i => i.originId),
      ['2']
    )
    let account = await loadAccount(accountId)
    equal(account!.lastOriginId, '2')
    equal(account!.lastPublishedAt, 200)

    timeline.restore()
    spyTimeline(
      [by('dave', '4', { publishedAt: 400 })],
      [by('dave', '3', { publishedAt: 300 })],
      [by('dave', '2', { publishedAt: 200 })]
    )
    await refreshPosts()
    deepEqual(
      (await loadSorted()).map(i => i.originId),
      ['2', '3', '4']
    )
  })

  test('marks account without new posts', async () => {
    let accountId = await addAccount(
      syncedAccount({ lastOriginId: 'old', lastPublishedAt: 100 })
    )
    spyTimeline([by('dave', 'old', { publishedAt: 100 })])
    await refreshPosts()
    let account = await loadAccount(accountId)
    equal(account!.lastOriginId, 'old')
    equal(typeof account!.refreshedAt, 'number')
    deepEqual(await loadPosts(), [])
  })

  test('is ready to account deletion during refreshing', async () => {
    let accountId = await addAccount(syncedAccount())
    spyOn(signedIn, 'getTimeline', () => {
      return createPostsList(async () => {
        await deleteAccount(accountId)
        return [[by('dave', '1', { publishedAt: 100 })], undefined]
      })
    })
    await refreshPosts()
    deepEqual(await loadPosts(), [])
  })

  test('shows account errors', async () => {
    let accountId = await addAccount(
      syncedAccount({
        handle: '@me@mastodon.social',
        url: 'https://mastodon.social/@me'
      })
    )
    let error = new ParseError('broken')
    spyOn(signedIn, 'getTimeline', () => {
      return createPostsList(() => Promise.reject(error))
    })
    await expectWarning(() => refreshPosts(), [error])
    deepEqual(refreshErrors.get(), [
      {
        account: {
          handle: '@me@mastodon.social',
          id: accountId,
          service: 'mastodon'
        },
        error
      }
    ])
  })

  test('does not ask service by expired account', async () => {
    let accountId = await addAccount(
      syncedAccount({
        expired: true,
        handle: '@me@mastodon.social',
        url: 'https://mastodon.social/@me'
      })
    )
    let timeline = spyTimeline([])
    await refreshPosts()
    equal(timeline.callCount, 0)
    equal(refreshStatus.get(), 'error')
    deepEqual(
      refreshErrors
        .get()
        .map(i => ['account' in i && i.account.id, i.error.message]),
      [[accountId, accountsMessages.get().signInExpired]]
    )
  })

  test('syncs follows once a day before loading posts', async () => {
    let accountId = await addAccount(testAccount())
    spyTimeline([])
    let follows = spyOn(signedIn, 'getFollows', () => {
      return Promise.resolve([{ title: 'Bob', url: BOB }])
    })

    await refreshPosts()
    equal(follows.callCount, 1)
    deepEqual(
      (await loadFeeds()).map(feed => feed.url),
      [BOB]
    )
    equal(typeof (await loadAccount(accountId))!.followsSyncedAt, 'number')

    await refreshPosts()
    equal(follows.callCount, 1)
  })

  test('uses refresh token once for follows sync and timeline', async () => {
    let pair = await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify']
    )
    let jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
    let used: (null | string)[] = []
    setRequestMethod((url, opts) => {
      let body: object = { feed: [], follows: [] }
      if (url === 'https://bsky.example.com/token') {
        used.push((opts!.body as URLSearchParams).get('refresh_token'))
        body = { access_token: 'new', expires_in: 3600, refresh_token: 'new' }
      }
      return Promise.resolve(Response.json(body))
    })
    await addAccount(
      testAccount({
        credentials: {
          accessToken: 'old',
          clientId: 'client',
          clientSecret: null,
          dpopKey: {
            crv: jwk.crv!,
            d: jwk.d!,
            kty: jwk.kty!,
            x: jwk.x!,
            y: jwk.y!
          },
          expiresAt: 1,
          refreshToken: 'old',
          tokenUrl: 'https://bsky.example.com/token'
        },
        server: 'https://bsky.example.com',
        service: 'bluesky',
        url: 'https://bsky.app/profile/did:plc:me'
      })
    )

    await refreshPosts()
    deepEqual(used, ['old'])
    deepEqual(refreshErrors.get(), [])
  })

  test('is ready to be stopped during the sync of follows', async () => {
    await addAccount(testAccount())
    let timeline = spyTimeline([])
    let follows = Promise.withResolvers<LoadedAuthor[]>()
    spyOn(signedIn, 'getFollows', () => follows.promise)

    let refreshing = refreshPosts()
    await setTimeout(10)
    equal(refreshStatistics.get().initializing, 'follows')
    stopRefreshing()
    follows.resolve([])
    await refreshing
    equal(timeline.callCount, 0)
    equal(refreshStatus.get(), 'no')
  })

  test('does not continue stopped refresh after the next start', async () => {
    await addAccount(testAccount())
    let timeline = spyTimeline([])
    let follows = Promise.withResolvers<LoadedAuthor[]>()
    spyOn(signedIn, 'getFollows', () => follows.promise)

    let stopped = refreshPosts()
    await setTimeout(10)
    stopRefreshing()
    let refreshing = refreshPosts()
    await setTimeout(10)
    follows.resolve([])
    await Promise.all([stopped, refreshing])
    equal(timeline.callCount, 1)
    equal(refreshStatistics.get().processedFeeds, 1)
    equal(refreshStatus.get(), 'done')
  })

  test('loads recent posts of the feed', async () => {
    let feedId = await addFeed(
      testFeed({ lastPublishedAt: 100, loader: 'mastodon', url: BOB })
    )
    spyOn(loaders.mastodon, 'getPosts', () => {
      return createPostsList(() =>
        Promise.resolve([
          [
            { originId: 'old', publishedAt: 50 },
            { originId: 'new', publishedAt: 200 }
          ],
          undefined
        ])
      )
    })
    await loadRecentPosts(feedId)
    deepEqual(
      (await loadPosts()).map(i => i.originId),
      ['new']
    )
    let feed = await loadFeed(feedId)
    equal(feed!.lastOriginId, 'new')
    equal(feed!.lastPublishedAt, 200)

    await loadRecentPosts(feedId)
    equal((await loadPosts()).length, 1)

    await loadRecentPosts('unknown')

    let error = new ParseError('broken')
    spyOn(loaders.mastodon, 'getPosts', () => {
      return createPostsList(() => Promise.reject(error))
    })
    equal(await throws(() => loadRecentPosts(feedId)), error)
  })
})

describe('auto refresh', () => {
  beforeEach(async () => {
    // Refresh of the previous test is too recent for the auto refresh
    lastRefresh.set(0)
    mockRequest()
    startClient()
    await waitLoading(syncedSettingsLoading)
    fastPostsMaxAge.set(0)
  })

  afterEach(async () => {
    fastPostsMaxAge.set(604800)
    autoRefresh.set('never')
    clock.set(new Date())
    saveDataMode.set('auto')
    lastRefresh.set(0)
    nightLock.set({ enabled: false, from: 23, to: 4 })
    refreshStatistics.set({ ...DEFAULT_REFRESH_STATISTICS })
    await cleanClient()
    restoreAll()
    checkAndRemoveRequestMock()
  })

  test('refreshes on start only by user setting', async () => {
    await addFeed(testFeed({ loader: 'rss', url: 'https://one.com/' }))
    let load = spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() => Promise.resolve([[], undefined]))
    })

    autoRefresh.set('never')
    await refreshPosts({ auto: 'start' })
    equal(load.callCount, 0)

    autoRefresh.set('always')
    await refreshPosts({ auto: 'start' })
    equal(load.callCount, 1)
    ok(Date.now() - lastRefresh.get() < 1000)
  })

  test('respects network type on auto refresh', async () => {
    setTestNetwork({ saveData: false, type: 'paid' })
    await addFeed(testFeed({ loader: 'rss', url: 'https://one.com/' }))
    let load = spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() => Promise.resolve([[], undefined]))
    })
    autoRefresh.set('free')

    await refreshPosts({ auto: 'start' })
    equal(load.callCount, 0)

    setTestNetwork({ saveData: false, type: 'free' })
    await refreshPosts({ auto: 'start' })
    equal(load.callCount, 1)
  })

  test('does not auto refresh in Save Data mode', async () => {
    await addFeed(testFeed({ loader: 'rss', url: 'https://one.com/' }))
    let load = spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() => Promise.resolve([[], undefined]))
    })
    autoRefresh.set('always')
    saveDataMode.set('on')

    await refreshPosts({ auto: 'start' })
    equal(load.callCount, 0)

    await refreshPosts()
    equal(load.callCount, 1)
  })

  test('does not auto refresh too often', async () => {
    await addFeed(testFeed({ loader: 'rss', url: 'https://one.com/' }))
    let load = spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() => Promise.resolve([[], undefined]))
    })
    autoRefresh.set('always')

    lastRefresh.set(Date.now() - 60_000)
    await refreshPosts({ auto: 'start' })
    equal(load.callCount, 0)

    lastRefresh.set(Date.now() - 600_000)
    await refreshPosts({ auto: 'start' })
    equal(load.callCount, 1)
    ok(Date.now() - lastRefresh.get() < 1000)

    await refreshPosts({ auto: 'start' })
    equal(load.callCount, 1)
  })

  test('does not auto refresh without feeds or at night', async () => {
    autoRefresh.set('always')
    await refreshPosts({ auto: 'start' })
    equal(refreshStatus.get(), 'no')

    await addFeed(testFeed({ loader: 'rss', url: 'https://one.com/' }))
    let load = spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() => Promise.resolve([[], undefined]))
    })
    await addAccount(testAccount())
    let follows = spyOn(loaders.mastodon.account!, 'getFollows', () => {
      return Promise.resolve([])
    })
    nightLock.set({ enabled: true, from: 0, to: 24 })
    // Only the night lock must stop it, not the refresh above
    lastRefresh.set(0)
    await refreshPosts({ auto: 'start' })
    equal(refreshStatus.get(), 'no')
    equal(load.callCount, 0)
    equal(follows.callCount, 0)
  })

  test('refreshes every 15 minutes by user setting', async () => {
    let feedId = await addFeed(
      testFeed({ loader: 'rss', url: 'https://one.com/' })
    )
    await addPost(testPost({ expiresAt: 1, feedId }))
    let load = spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() => Promise.resolve([[], undefined]))
    })
    let now = Date.now()
    spyOn(Date, 'now', () => now)
    function passMinutes(minutes: number): void {
      now += minutes * 60_000
      clock.set(new Date(now))
    }

    passMinutes(16)
    equal(load.callCount, 0)

    autoRefresh.set('always')
    lastRefresh.set(now)
    passMinutes(14)
    equal(isRefreshing.get(), false)

    passMinutes(2)
    equal(isRefreshing.get(), true)
    await waitUntil(() => !isRefreshing.get())
    equal(load.callCount, 1)

    passMinutes(14)
    equal(isRefreshing.get(), false)

    saveDataMode.set('on')
    passMinutes(2)
    equal(isRefreshing.get(), false)
    equal(load.callCount, 1)

    equal((await loadPosts()).length, 1)
    saveDataMode.set('auto')
    await refreshPosts({ auto: 'start' })
    equal((await loadPosts()).length, 0)
  })

  test('stops refresh after long freeze', async () => {
    await addFeed(testFeed({ loader: 'rss', url: 'https://one.com/' }))
    let loading = createPromise<PostsListResult>()
    let load = spyOn(loaders.rss, 'getPosts', () => {
      return createPostsList(() => loading.promise())
    })
    let now = Date.now()
    spyOn(Date, 'now', () => now)
    function passMinutes(minutes: number): void {
      now += minutes * 60_000
      clock.set(new Date(now))
    }

    let refreshing = refreshPosts()
    await waitUntil(() => load.callCount === 1)
    passMinutes(1)
    passMinutes(2)
    equal(refreshStatus.get(), 'refreshing')

    passMinutes(6)
    equal(refreshStatus.get(), 'no')
    loading.resolve([[], undefined])
    await refreshing
    equal(refreshStatus.get(), 'no')
  })
})
