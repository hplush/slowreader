import { restoreAll, type Spy, spyOn } from 'nanospy'
import { atom } from 'nanostores'
import { deepEqual, equal, notEqual, ok } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  accountsNeedSignIn,
  addAccount,
  addFeed,
  addFilter,
  addPost,
  addRecentFollows,
  canUseAccount,
  changeAccount,
  deleteAccount,
  deviceSessions,
  downloadingCloudData,
  type FeedValue,
  getAccountAuth,
  getDatabase,
  getOpenLinksInAppSwitches,
  getOwnerToSignIn,
  getServicesWithoutAccount,
  getTables,
  getUserPostUrl,
  getUserPostUrls,
  hasAccountPostsBy,
  hasTelegram,
  HTTPStatusError,
  isAccountService,
  isSignInExpired,
  loadAccount,
  loadAccounts,
  type Loader,
  loaders,
  loadFeed,
  loadFeeds,
  loadFilters,
  loadPosts,
  type MovedFeed,
  needFollowsSync,
  needsDeviceSignIn,
  NetworkError,
  openedDatabase,
  openLinksInApp,
  redirectIfDeviceSignInNeeded,
  router,
  setDeviceSession,
  setupEnvironment,
  signInParams,
  syncFollows,
  testAccount,
  testFeed,
  testPost
} from '../index.ts'
import type { AccountLoader, FollowedAuthor } from '../loader/common.ts'
import { getTestEnvironment } from '../test.ts'
import {
  cleanClient,
  expectWarning,
  startClient,
  waitFor,
  waitUntil
} from './utils.ts'

describe('account', () => {
  let moves: Record<string, Error | MovedFeed> = {}
  let lastPosts: Record<string, Error | number> = {}
  let lastPostRequests: string[] = []

  beforeEach(() => {
    startClient()
    moves = {}
    lastPosts = {}
    lastPostRequests = []
    spyOn(loaders.mastodon as Required<Loader>, 'getMovedTo', url => {
      let moved = moves[url]
      if (moved instanceof Error) return Promise.reject(moved)
      return Promise.resolve(moved)
    })
    spyOn(
      loaders.bluesky.account as Required<AccountLoader>,
      'getLastPublishedAt',
      (task, feed) => {
        lastPostRequests.push(feed.url)
        let last = lastPosts[feed.url]
        if (last instanceof Error) return Promise.reject(last)
        return Promise.resolve(last)
      }
    )
  })

  afterEach(async () => {
    restoreAll()
    deviceSessions.set({})
    downloadingCloudData.set(false)
    hasTelegram.set(false)
    await cleanClient()
  })

  function spyEndedSessions(): string[] {
    let ended: string[] = []
    spyOn(
      loaders.telegram.account as Required<AccountLoader>,
      'endDeviceSession',
      device => {
        ended.push(device)
        return Promise.resolve()
      }
    )
    return ended
  }

  function feedsState(): Promise<[string, null | string][]> {
    return loadFeeds().then(feeds =>
      feeds
        .map((i): [string, null | string] => [i.url, i.accountId])
        .toSorted((a, b) => a[0].localeCompare(b[0]))
    )
  }

  function author(name: string): { title: string; url: string } {
    return { title: name, url: `https://${name}.social/@${name}` }
  }

  function profile(name: string): string {
    return author(name).url
  }

  function spyFollows(
    follows: Record<string, FollowedAuthor[] | Promise<FollowedAuthor[]>>
  ): Spy<NonNullable<typeof loaders.mastodon.account>['getFollows']> {
    return spyOn(loaders.mastodon.account!, 'getFollows', auth => {
      return Promise.resolve(follows[auth.account.id] ?? [])
    })
  }

  test('loads accounts by service', async () => {
    let mastodon = await addAccount(testAccount({ title: 'B' }))
    let bluesky = await addAccount(
      testAccount({ service: 'bluesky', title: 'A' })
    )
    deepEqual(
      (await loadAccounts()).map(i => i.id),
      [bluesky, mastodon]
    )
    deepEqual(
      (await loadAccounts('mastodon')).map(i => i.id),
      [mastodon]
    )
    equal(isAccountService('bluesky'), true)
    equal(isAccountService('rss'), false)
  })

  test('lists services without account and app links switches', async t => {
    let services = getServicesWithoutAccount()
    let switches = getOpenLinksInAppSwitches()
    let unbindServices = services.listen(() => {})
    let unbindSwitches = switches.listen(() => {})
    t.after(() => {
      unbindServices()
      unbindSwitches()
      openLinksInApp.set([])
    })
    await waitFor(services, value => value.length > 0)
    deepEqual(services.get(), ['mastodon', 'bluesky'])
    deepEqual(switches.get(), [])

    await addAccount(testAccount({ service: 'mastodon' }))
    await waitFor(services, value => value.length === 1)
    deepEqual(services.get(), ['bluesky'])

    hasTelegram.set(true)
    deepEqual(services.get(), ['bluesky', 'telegram'])

    await addAccount(testAccount({ service: 'telegram' }))
    await waitFor(switches, value => value.length === 1)
    let [name, store] = switches.get()[0]!
    equal(name, 'telegram')
    store.set(true)
    deepEqual(openLinksInApp.get(), ['telegram'])
    store.set(false)
    deepEqual(openLinksInApp.get(), [])
  })

  test('finds the same account by URL on the next sign in', async () => {
    let first = await addAccount(
      testAccount({ handle: 'Jane', url: 'tg://user?id=1' })
    )
    let renamed = await addAccount(
      testAccount({ handle: '@jane', title: 'Jane Doe', url: 'tg://user?id=1' })
    )
    equal(renamed, first)
    let another = await addAccount(
      testAccount({ handle: '@jane', url: 'tg://user?id=2' })
    )
    notEqual(another, first)
    equal((await loadAccounts()).length, 2)
    let saved = await loadAccount(first)
    equal(saved!.handle, '@jane')
    equal(saved!.title, 'Jane Doe')
  })

  test('deletes account with virtual feeds and posts', async () => {
    let accountId = await addAccount(testAccount())
    let virtual = await addFeed(testFeed({ accountId }))
    let normal = await addFeed(testFeed())
    await addPost([
      testPost({ feedId: virtual, originId: 'virtual' }),
      testPost({ feedId: normal, originId: 'normal' }),
      testPost({ accountId, feedId: null, originId: 'account' })
    ])

    await deleteAccount(accountId)
    equal(await loadAccount(accountId), undefined)
    deepEqual(
      (await loadFeeds()).map(i => i.id),
      [normal]
    )
    deepEqual(
      (await loadPosts()).map(i => i.originId),
      ['normal']
    )
  })

  test('syncs follows of all accounts of the service', async () => {
    let a = await addAccount(testAccount())
    let b = await addAccount(testAccount())
    let c = await addAccount(testAccount({ service: 'bluesky' }))
    let alice = await addFeed(testFeed({ accountId: a, url: profile('alice') }))
    let bob = await addFeed(testFeed({ accountId: a, url: profile('bob') }))
    await addFeed(testFeed({ accountId: a, url: profile('carol') }))
    await addFeed(testFeed({ accountId: b, url: profile('dave') }))
    await addFeed(testFeed({ url: profile('erin') }))
    await addFeed(testFeed({ accountId: c, url: profile('gina') }))
    await addPost([
      testPost({ feedId: alice, originId: 'alice' }),
      testPost({ feedId: bob, originId: 'bob' })
    ])
    let follows = spyFollows({
      [a]: [
        author('alice'),
        author('alice'),
        author('dave'),
        author('erin'),
        { avatar: 'https://frank.social/a.png', ...author('frank') },
        { title: 'No URL' }
      ],
      [b]: [author('carol'), author('dave')]
    })

    let account = (await loadAccount(a))!
    equal(needFollowsSync(account), true)
    let sync = syncFollows('mastodon')
    equal(syncFollows('mastodon'), sync)
    await sync
    equal(follows.callCount, 2)

    deepEqual(await feedsState(), [
      [profile('alice'), a],
      [profile('carol'), b],
      [profile('dave'), b],
      [profile('erin'), null],
      [profile('frank'), a],
      [profile('gina'), c]
    ])
    deepEqual(
      (await loadPosts()).map(i => i.originId),
      ['alice']
    )
    let frank = (await loadFeeds()).find(i => i.url === profile('frank'))!
    deepEqual(
      [
        frank.avatar,
        frank.categoryId,
        frank.loader,
        frank.reading,
        frank.title
      ],
      ['https://frank.social/a.png', null, 'mastodon', null, 'frank']
    )

    let synced = (await loadAccount(a))!
    equal(needFollowsSync(synced), false)
    equal(needFollowsSync((await loadAccount(b))!), false)
    equal(needFollowsSync((await loadAccount(c))!), true)
    equal(
      needFollowsSync({
        ...synced,
        followsSyncedAt: synced.followsSyncedAt! - 86400
      }),
      true
    )
    equal(needFollowsSync({ ...account, expired: true }), false)
  })

  test('adds feeds of recent follows', async () => {
    await addAccount(testAccount())
    let id = await addAccount(
      testAccount({
        credentials: null,
        followsSyncedAt: 500,
        service: 'telegram'
      })
    )
    await addFeed(
      testFeed({
        accountId: id,
        loader: 'telegram',
        loaderData: '{"id":"-1001"}',
        refreshedAt: 900,
        title: 'Renamed',
        url: 'https://t.me/old'
      })
    )
    await addFeed(testFeed({ title: 'By URL', url: 'https://t.me/url' }))
    let calls: unknown[] = []
    let found = spyOn(
      loaders.telegram.account! as Required<AccountLoader>,
      'getRecentFollows',
      (auth, since, feeds) => {
        calls.push([auth.account.id, since, feeds.map(feed => feed.loaderData)])
        return Promise.resolve([
          {
            loaderData: '{"id":"-1001"}',
            title: 'Known',
            url: 'https://t.me/renamed'
          },
          { title: 'Known', url: 'https://t.me/url' },
          { title: 'No URL' },
          {
            loaderData: '{"id":"-1002"}',
            title: 'New',
            url: 'https://t.me/new'
          }
        ])
      }
    )
    await addRecentFollows(await loadAccounts())
    deepEqual(calls, [[id, 900, ['{"id":"-1001"}']]])
    deepEqual(
      (await loadFeeds()).map(feed => [feed.accountId, feed.title, feed.url]),
      [
        [null, 'By URL', 'https://t.me/url'],
        [id, 'New', 'https://t.me/new'],
        [id, 'Renamed', 'https://t.me/old']
      ]
    )

    found.nextResult(Promise.reject(new NetworkError(new TypeError('off'))))
    await addRecentFollows(await loadAccounts())
    found.nextResult(Promise.reject(new Error('Bug')))
    await expectWarning(
      async () => addRecentFollows(await loadAccounts()),
      [new Error('Bug')]
    )
    equal((await loadFeeds()).length, 3)
  })

  test('keeps Bluesky feed after handle change', async () => {
    let accountId = await addAccount(
      testAccount({ service: 'bluesky', url: 'https://bsky.app/profile/me' })
    )
    let alice = await addFeed(
      testFeed({
        accountId,
        categoryId: 'people',
        loader: 'bluesky',
        loaderData: '{"did":"did:plc:alice"}',
        originTitle: 'Alice',
        reading: 'slow',
        title: 'Alice',
        url: 'https://bsky.app/profile/alice.old'
      })
    )
    let bob = await addFeed(
      testFeed({
        accountId,
        loader: 'bluesky',
        originTitle: 'Bob',
        title: 'My Bob',
        url: 'https://bsky.app/profile/bob'
      })
    )
    await addPost(testPost({ feedId: alice, originId: 'a1' }))
    await addFilter({ action: 'delete', feedId: alice, query: 'spam' })
    spyOn(loaders.bluesky.account!, 'getFollows', () => {
      return Promise.resolve([
        {
          loaderData: '{"did":"did:plc:alice"}',
          title: 'Alice New',
          url: 'https://bsky.app/profile/alice.new'
        },
        {
          loaderData: '{"did":"did:plc:bob"}',
          title: 'Bob',
          url: 'https://bsky.app/profile/bob'
        }
      ])
    })

    await syncFollows('bluesky')
    deepEqual(
      (await loadFeeds())
        .toSorted((a, b) => a.url.localeCompare(b.url))
        .map(i => [
          i.id,
          i.url,
          i.title,
          i.originTitle,
          i.loaderData,
          i.categoryId,
          i.reading
        ]),
      [
        [
          alice,
          'https://bsky.app/profile/alice.new',
          'Alice New',
          'Alice New',
          '{"did":"did:plc:alice"}',
          'people',
          'slow'
        ],
        [
          bob,
          'https://bsky.app/profile/bob',
          'My Bob',
          'Bob',
          '{"did":"did:plc:bob"}',
          '__general',
          'fast'
        ]
      ]
    )
    deepEqual(
      (await loadPosts()).map(i => [i.originId, i.feedId]),
      [['a1', alice]]
    )
    deepEqual(
      (await loadFilters()).map(i => i.feedId),
      [alice]
    )
  })

  test('saves time of the last post of followed authors', async () => {
    let mastodon = await addAccount(testAccount())
    let bluesky = await addAccount(
      testAccount({ service: 'bluesky', url: 'https://bsky.app/profile/me' })
    )
    await addFeed([
      testFeed({
        accountId: mastodon,
        lastPublishedAt: 200,
        loader: 'mastodon',
        url: profile('old')
      }),
      testFeed({
        accountId: mastodon,
        lastPublishedAt: 50,
        loader: 'mastodon',
        url: profile('fresh')
      }),
      testFeed({
        accountId: bluesky,
        lastPublishedAt: 50,
        loader: 'bluesky',
        url: 'https://bsky.app/profile/dave'
      })
    ])
    spyFollows({
      [mastodon]: [
        { ...author('old'), lastPublishedAt: 100 },
        { ...author('fresh'), lastPublishedAt: 100 },
        { ...author('new'), lastPublishedAt: 100 },
        author('silent')
      ]
    })
    let blueskyAuthors = ['alice', 'bob', 'carol', 'dave'].map(name => ({
      title: name,
      url: `https://bsky.app/profile/${name}`
    }))
    spyOn(loaders.bluesky.account!, 'getFollows', () => {
      return Promise.resolve(blueskyAuthors)
    })
    lastPosts = {
      'https://bsky.app/profile/alice': 300,
      'https://bsky.app/profile/carol': new NetworkError(
        new TypeError('Failed to fetch')
      )
    }

    await syncFollows('mastodon')
    await syncFollows('bluesky')
    deepEqual(
      (await loadFeeds())
        .map(i => [i.url, i.lastPublishedAt])
        .toSorted((a, b) => String(a[0]).localeCompare(String(b[0]))),
      [
        ['https://bsky.app/profile/alice', 300],
        ['https://bsky.app/profile/bob', null],
        ['https://bsky.app/profile/carol', null],
        ['https://bsky.app/profile/dave', 50],
        [profile('fresh'), 100],
        [profile('new'), 100],
        [profile('old'), 200],
        [profile('silent'), null]
      ]
    )
    deepEqual(lastPostRequests.toSorted(), [
      'https://bsky.app/profile/alice',
      'https://bsky.app/profile/bob',
      'https://bsky.app/profile/carol',
      'https://bsky.app/profile/carol',
      'https://bsky.app/profile/carol'
    ])
  })

  test('saves changes of all followed authors by one write', async () => {
    let accountId = await addAccount(testAccount())
    let names = ['ann', 'bob', 'carol', 'dave', 'eve']
    await addFeed(
      names.map(name => {
        return testFeed({
          accountId,
          lastPublishedAt: 50,
          loader: 'mastodon',
          url: profile(name)
        })
      })
    )
    spyFollows({
      [accountId]: names.map(name => ({
        ...author(name),
        lastPublishedAt: 100
      }))
    })
    let transaction = spyOn(getDatabase().driver, 'transaction')

    await syncFollows('mastodon')
    ok(transaction.callCount < names.length, `${transaction.callCount} writes`)
    deepEqual(
      (await loadFeeds()).map(i => i.lastPublishedAt),
      [100, 100, 100, 100, 100]
    )
  })

  test('keeps feed of moved author', async () => {
    let accountId = await addAccount(testAccount())
    let ann = await addFeed(
      testFeed({
        accountId,
        categoryId: 'people',
        loader: 'mastodon',
        originTitle: 'ann',
        reading: 'slow',
        title: 'ann',
        url: profile('ann')
      })
    )
    await addPost(testPost({ feedId: ann, originId: 'a1' }))
    spyFollows({ [accountId]: [author('ann2'), author('bob')] })
    moves = {
      [profile('ann')]: {
        avatar: 'https://ann2.social/a.png',
        loaderData: '{"id":"2"}',
        title: 'Ann',
        url: profile('ann2')
      }
    }

    await syncFollows('mastodon')
    deepEqual(await feedsState(), [
      [profile('ann2'), accountId],
      [profile('bob'), accountId]
    ])
    let feed = (await loadFeeds()).find(i => i.id === ann)!
    deepEqual(
      [
        feed.avatar,
        feed.categoryId,
        feed.loaderData,
        feed.originTitle,
        feed.reading,
        feed.title
      ],
      [
        'https://ann2.social/a.png',
        'people',
        '{"id":"2"}',
        'Ann',
        'slow',
        'Ann'
      ]
    )
    deepEqual(
      (await loadPosts()).map(i => [i.originId, i.feedId]),
      [['a1', ann]]
    )
  })

  test('merges feed of moved author with feed from timeline', async () => {
    let accountId = await addAccount(testAccount())
    let old = await addFeed(
      testFeed({
        accountId,
        categoryId: 'people',
        loader: 'mastodon',
        originTitle: 'ann',
        reading: 'slow',
        title: 'Ann',
        url: profile('ann')
      })
    )
    let timeline = await addFeed(
      testFeed({
        accountId,
        loader: 'mastodon',
        reading: null,
        url: profile('ann2')
      })
    )
    await addPost([
      testPost({ feedId: old, originId: 'old' }),
      testPost({ feedId: timeline, originId: 'new' })
    ])
    await addFilter({ action: 'delete', feedId: old, query: 'spam' })
    spyFollows({ [accountId]: [author('ann2')] })
    moves = { [profile('ann')]: author('ann2') }

    await syncFollows('mastodon')
    let feeds = await loadFeeds()
    deepEqual(
      feeds.map(i => [i.id, i.url, i.categoryId, i.reading, i.title]),
      [[timeline, profile('ann2'), 'people', 'slow', 'Ann']]
    )
    deepEqual(
      (await loadPosts())
        .toSorted((a, b) => a.originId.localeCompare(b.originId))
        .map(i => [i.originId, i.feedId]),
      [
        ['new', timeline],
        ['old', timeline]
      ]
    )
    deepEqual(
      (await loadFilters()).map(i => i.feedId),
      [timeline]
    )
  })

  test('keeps feed if move check failed', async () => {
    let accountId = await addAccount(testAccount())
    await addFeed(
      testFeed({ accountId, loader: 'mastodon', url: profile('ann') })
    )
    await addFeed(
      testFeed({ accountId, loader: 'mastodon', url: profile('dan') })
    )
    await addFeed(
      testFeed({ accountId, loader: 'mastodon', url: profile('eve') })
    )
    spyFollows({ [accountId]: [author('bob')] })
    moves = {
      [profile('ann')]: new HTTPStatusError(
        500,
        profile('ann'),
        '',
        new Headers()
      ),
      [profile('dan')]: new HTTPStatusError(
        404,
        profile('dan'),
        '',
        new Headers()
      ),
      [profile('eve')]: author('moved-unfollowed')
    }

    await syncFollows('mastodon')
    deepEqual(await feedsState(), [
      [profile('ann'), accountId],
      [profile('bob'), accountId]
    ])
  })

  test('keeps feeds if follows of some account are unknown', async () => {
    let a = await addAccount(testAccount())
    let b = await addAccount(testAccount())
    let expired = await addAccount(testAccount({ expired: true }))
    await addFeed(testFeed({ accountId: a, url: profile('alice') }))
    await addFeed(testFeed({ accountId: b, url: profile('bob') }))
    let state = await feedsState()

    spyFollows({ [a]: [author('carol')], [b]: [] })
    await syncFollows('mastodon')
    deepEqual(await feedsState(), [...state, [profile('carol'), a]])
    equal((await loadAccount(a))!.followsSyncedAt === null, false)
    equal((await loadAccount(b))!.followsSyncedAt, null)
    equal((await loadAccount(expired))!.followsSyncedAt, null)

    restoreAll()
    await changeAccount(expired, { expired: false })
    let follows = spyFollows({ [a]: [author('carol')] })
    follows.nextResult(
      Promise.reject(new NetworkError(new TypeError('offline')))
    )
    await syncFollows('mastodon')
    equal((await loadFeeds()).length, 3)

    let bug = new Error('bug')
    follows.nextResult(Promise.reject(bug))
    await expectWarning(() => syncFollows('mastodon'), [bug])
  })

  test('gives feeds of deleted account to another account', async () => {
    let a = await addAccount(testAccount())
    let b = await addAccount(testAccount())
    await addAccount(testAccount({ service: 'bluesky' }))
    let alice = await addFeed(testFeed({ accountId: a, url: profile('alice') }))
    let bob = await addFeed(testFeed({ accountId: a, url: profile('bob') }))
    await addPost([
      testPost({ feedId: alice, originId: 'alice' }),
      testPost({ feedId: bob, originId: 'bob' }),
      testPost({ accountId: a, feedId: null, originId: 'own' })
    ])
    spyFollows({
      [a]: [author('alice'), author('bob')],
      [b]: [author('alice')]
    })

    await deleteAccount(a)
    equal(await loadAccount(a), undefined)
    deepEqual(await feedsState(), [[profile('alice'), b]])
    deepEqual(
      (await loadPosts()).map(i => i.originId),
      ['alice']
    )
  })

  test('finds account posts by author', async () => {
    let accountId = await addAccount(testAccount())
    let url = 'https://bob.social/@bob'
    await addPost([
      testPost({
        accountId,
        author: { title: 'Bob', url },
        feedId: null,
        originId: 'own'
      }),
      testPost({
        accountId,
        author: { title: 'Dave', url: 'https://dave.social/@dave' },
        feedId: null,
        originId: 'repost',
        repostedBy: { title: 'Bob', url }
      }),
      testPost({
        accountId,
        author: { title: 'Dave', url: 'https://dave.social/@dave' },
        feedId: null,
        originId: 'other'
      })
    ])
    equal(await hasAccountPostsBy(accountId, url), true)
    equal(await hasAccountPostsBy('other', url), false)
  })

  test('saves and reloads tokens', async () => {
    let accountId = await addAccount(testAccount())
    let auth = getAccountAuth((await loadAccount(accountId))!)
    let credentials = {
      ...auth.account.credentials!,
      accessToken: 'new',
      refreshToken: 'refresh1'
    }
    await auth.save(credentials)
    deepEqual((await loadAccount(accountId))!.credentials, credentials)

    auth.account = { ...auth.account, credentials }
    equal(await auth.reload(), undefined)

    let fromOtherDevice = { ...credentials, refreshToken: 'refresh2' }
    await changeAccount(accountId, { credentials: fromOtherDevice })
    deepEqual(await auth.reload(), fromOtherDevice)

    await auth.expire()
    equal((await loadAccount(accountId))!.expired, true)
    await addAccount({ ...auth.account, expired: true })
    equal((await loadAccount(accountId))!.expired, false)

    await deleteAccount(accountId)
    equal(await auth.reload(), undefined)
  })

  test('keeps session of device-only account', async t => {
    let ended = spyEndedSessions()
    let accountId = await addAccount(
      testAccount({ credentials: null, service: 'telegram' })
    )
    let account = (await loadAccount(accountId))!
    equal(needsDeviceSignIn(account, deviceSessions.get()), true)
    equal(needsDeviceSignIn(testAccount(), {}), false)
    equal(getAccountAuth(account).device, undefined)
    equal(await getAccountAuth(account).reload(), undefined)

    await setDeviceSession(accountId, { device: 'one', service: 'telegram' })
    equal(needsDeviceSignIn(account, deviceSessions.get()), false)
    equal(getAccountAuth(account).device, 'one')
    deepEqual(ended, [])

    await setDeviceSession(accountId, { device: 'two', service: 'telegram' })
    equal(getAccountAuth(account).device, 'two')
    deepEqual(ended, ['one'])

    await deleteAccount(accountId)
    deepEqual(ended, ['one', 'two'])
    deepEqual(deviceSessions.get(), {})

    setupEnvironment({ ...getTestEnvironment(), tokensOnlyOnDevice: true })
    t.after(accountsNeedSignIn.listen(() => {}))
    let { credentials, ...fields } = testAccount({ expired: true })
    let old = { ...credentials!, refreshToken: 'synced' }
    accountId = await getTables().accounts.create({
      ...fields,
      credentials: old
    })
    account = (await loadAccount(accountId))!
    equal(account.credentials, null)
    equal(canUseAccount(account), false)
    await waitUntil(() => accountsNeedSignIn.get())

    let own = { ...credentials!, refreshToken: 'own' }
    equal(await addAccount({ ...fields, credentials: own }), accountId)
    let row = (await getTables().accounts.get(accountId))!
    equal(row.credentials!.refreshToken, 'synced')
    equal(row.expired, true)
    equal(isSignInExpired(row, deviceSessions.get()), false)
    equal(accountsNeedSignIn.get(), false)
    account = (await loadAccounts('mastodon'))[0]!
    equal(account.credentials!.refreshToken, 'own')
    equal(canUseAccount(account), true)

    let auth = getAccountAuth(row)
    equal(auth.account.credentials!.refreshToken, 'own')
    equal(await auth.reload(), undefined)
    await auth.save({ ...own, refreshToken: 'next' })
    equal((await auth.reload())!.refreshToken, 'next')
    row = (await getTables().accounts.get(accountId))!
    equal(row.credentials!.refreshToken, 'synced')

    await auth.expire()
    equal(isSignInExpired(row, deviceSessions.get()), true)
    equal(needsDeviceSignIn(row, deviceSessions.get()), false)
    equal((await loadAccount(accountId))!.expired, true)
    await addAccount({ ...fields, credentials: own })
    equal(isSignInExpired(row, deviceSessions.get()), false)
    await deleteAccount(accountId)
    deepEqual(deviceSessions.get(), {})

    let other = await addAccount(testAccount({ credentials: own }))
    equal((await getTables().accounts.get(other))!.credentials, null)
    equal((await loadAccount(other))!.credentials!.refreshToken, 'own')
    await deleteAccount(other)
    deepEqual(deviceSessions.get(), {})
  })

  test('does not sync follows without session on this device', async () => {
    let calls = 0
    spyOn(loaders.telegram.account!, 'getFollows', () => {
      calls += 1
      return Promise.resolve([])
    })
    let accountId = await addAccount(
      testAccount({ credentials: null, service: 'telegram' })
    )
    let account = (await loadAccount(accountId))!
    equal(needFollowsSync(account), false)
    await syncFollows('telegram')
    equal(calls, 0)
    equal((await loadAccount(accountId))!.followsSyncedAt, null)

    await setDeviceSession(accountId, { device: 'one', service: 'telegram' })
    equal(needFollowsSync(account), true)
    await syncFollows('telegram')
    equal(calls, 1)
  })

  test('ends sessions of accounts deleted on other devices', async () => {
    let ended = spyEndedSessions()
    let kept = await addAccount(
      testAccount({ credentials: null, service: 'telegram' })
    )
    deviceSessions.set({
      deleted: { device: 'deleted', service: 'telegram' },
      [kept]: { device: 'kept', service: 'telegram' }
    })
    let db = openedDatabase.get()

    downloadingCloudData.set(true)
    openedDatabase.set(undefined)
    openedDatabase.set(db)
    await setTimeout(10)
    deepEqual(ended, [])

    downloadingCloudData.set(false)
    openedDatabase.set(undefined)
    openedDatabase.set(db)
    await waitUntil(() => ended.length > 0)
    deepEqual(ended, ['deleted'])
    deepEqual(deviceSessions.get(), {
      [kept]: { device: 'kept', service: 'telegram' }
    })
  })

  test('finds how to sign in after the cloud download', async t => {
    t.after(signInParams.listen(() => {}))
    await addAccount(testAccount())
    let telegram = await addAccount(
      testAccount({ credentials: null, service: 'telegram' })
    )
    downloadingCloudData.set(true)
    deepEqual(signInParams.get(), { status: 'loading' })

    downloadingCloudData.set(false)
    await waitFor(signInParams, params => params.status === 'ready')
    deepEqual(signInParams.get(), {
      status: 'ready',
      value: { service: 'telegram' }
    })

    deviceSessions.set({ [telegram]: { device: 'a', service: 'telegram' } })
    deepEqual(signInParams.get(), { status: 'ready', value: undefined })

    await addAccount(testAccount({ credentials: null }))
    await waitFor(signInParams, i => i.status === 'ready' && !!i.value)
    deepEqual(signInParams.get(), { status: 'ready', value: {} })
    deviceSessions.set({})
    deepEqual(signInParams.get(), { status: 'ready', value: {} })
  })

  test('redirects to device sign in after the cloud download', async t => {
    await addAccount(testAccount())
    await waitFor(signInParams, params => params.status === 'ready')
    let opened: string[] = []
    t.after(
      router.listen(route => {
        opened.push(`${route.route} ${JSON.stringify(route.params)}`)
      })
    )
    redirectIfDeviceSignInNeeded()

    await addAccount(testAccount({ credentials: null, service: 'telegram' }))
    downloadingCloudData.set(true)
    redirectIfDeviceSignInNeeded()
    await setTimeout(10)
    deepEqual(opened, [])

    downloadingCloudData.set(false)
    await waitUntil(() => opened.length > 0)
    equal(opened[0], 'accounts {"service":"telegram"}')
  })

  test('marks accounts, which need sign in', async t => {
    let $feed = atom<FeedValue | undefined>()
    let $owner = getOwnerToSignIn($feed)
    t.after(accountsNeedSignIn.listen(() => {}))
    t.after($owner.listen(() => {}))
    let mastodon = await addAccount(testAccount())
    let telegram = await addAccount(
      testAccount({ credentials: null, service: 'telegram' })
    )
    let feedId = await addFeed(
      testFeed({ accountId: telegram, loader: 'telegram' })
    )
    $feed.set(await loadFeed(feedId))
    await waitUntil(() => accountsNeedSignIn.get())
    equal($owner.get()?.id, telegram)

    await setDeviceSession(telegram, { device: 'phone', service: 'telegram' })
    equal(accountsNeedSignIn.get(), false)
    equal($owner.get(), undefined)

    let waiting = await addAccount(testAccount({ credentials: null }))
    let other = await addFeed(testFeed({ accountId: waiting }))
    $feed.set(await loadFeed(other))
    await waitUntil(() => accountsNeedSignIn.get())
    equal($owner.get(), undefined)
    await deleteAccount(waiting)
    await waitUntil(() => !accountsNeedSignIn.get())

    await changeAccount(mastodon, { expired: true })
    await waitUntil(() => accountsNeedSignIn.get())
  })

  test('opens post on user server', () => {
    let url = 'https://other.social/@jane/1'
    let redirect =
      '/authorize_interaction?uri=https%3A%2F%2Fother.social%2F%40jane%2F1'
    let bluesky = testAccount({
      server: 'https://bsky.social',
      service: 'bluesky'
    })
    let first = testAccount({ server: 'https://first.social' })
    let second = testAccount({ server: 'https://second.social' })
    let all = { status: 'ready' as const, value: [bluesky, first, second] }
    equal(getUserPostUrl({ url }, { status: 'loading' }), url)
    equal(getUserPostUrl({ url: null }, all), undefined)
    equal(getUserPostUrl({ url }, { status: 'ready', value: [bluesky] }), url)
    equal(getUserPostUrl({ url }, all), `https://first.social${redirect}`)
    equal(
      getUserPostUrl({ accountId: second.id, url }, all),
      `https://second.social${redirect}`
    )
    equal(
      getUserPostUrl(
        { url },
        {
          status: 'ready',
          value: [testAccount({ server: 'https://other.social' })]
        }
      ),
      url
    )
    equal(
      getUserPostUrl({ url: 'https://blog.example.com/post' }, all),
      'https://blog.example.com/post'
    )
    let skeet = 'https://bsky.app/profile/jane.bsky.social/post/3abc'
    equal(getUserPostUrl({ url: skeet }, all), skeet)
    equal(getUserPostUrl({ url: 'not a URL' }, all), 'not a URL')
  })

  test('has user post URLs store', async () => {
    await addAccount(testAccount({ server: 'https://first.social' }))
    let $userPostUrl = getUserPostUrls()
    let url = 'https://other.social/@jane/1'
    equal($userPostUrl.get()({ url }), url)
    await waitFor($userPostUrl, get => get({ url }) !== url)
    equal(
      $userPostUrl.get()({ url }),
      'https://first.social/authorize_interaction' +
        '?uri=https%3A%2F%2Fother.social%2F%40jane%2F1'
    )
  })
})
