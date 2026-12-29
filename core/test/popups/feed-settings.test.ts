import { restoreAll, spyOn } from 'nanospy'
import { keepMount } from 'nanostores'
import { deepEqual, equal, match } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  addAccount,
  addFeed,
  addPost,
  changeFeed,
  closeLastPopup,
  COACH_FEED,
  commonMessages,
  createPostsList,
  HTTPStatusError,
  loaders,
  loadFeed,
  loadPostsByFeed,
  loadPost,
  robotsRecords,
  testAccount,
  testFeed,
  testPost,
  waitLoading
} from '../../index.ts'
import {
  checkAndRemoveRequestMock,
  checkLoadedPopup,
  cleanClient,
  expectRequest,
  getErrorText,
  mockRequest,
  openRoute,
  openTestPopup,
  setupNodeDom,
  startClient,
  waitUntil
} from '../utils.ts'

setupNodeDom()

describe('feed settings popup', () => {
  beforeEach(() => {
    startClient()
    openRoute({ params: {}, route: 'add' })
    mockRequest()
  })

  afterEach(async () => {
    await cleanClient()
    checkAndRemoveRequestMock()
  })

  test('shows 404 for unknown feed', async () => {
    let popup = openTestPopup('feedSettings', 'unknown')
    await waitLoading(popup.loading)
    equal(popup.notFound, true)
  })

  test('renames feed', async () => {
    let feedId = await addFeed(
      testFeed({
        originTitle: 'Origin',
        title: 'Mine',
        url: 'https://a.com/atom'
      })
    )
    let opened = openTestPopup('feedSettings', feedId)
    await waitLoading(opened.loading)
    let popup = checkLoadedPopup(opened)
    equal(popup.canExtract, true)
    equal(popup.canFilter, true)

    await popup.rename(' New ')
    await waitUntil(() => popup.feed.get().title === 'New')

    await popup.rename(' ')
    await waitUntil(() => popup.feed.get().title === 'Origin')
  })

  test('changes reader of the feed', async t => {
    let feedId = await addFeed(
      testFeed({ reader: 'list', url: 'https://a.com/atom' })
    )
    let opened = openTestPopup('feedSettings', feedId)
    await waitLoading(opened.loading)
    let popup = checkLoadedPopup(opened)
    t.after(popup.reader.listen(() => {}))
    equal(popup.reader.get(), 'list')

    await popup.changeReader('feed')
    await waitUntil(() => popup.reader.get() === 'feed')
    equal((await loadFeed(feedId))?.reader, 'feed')
  })

  test('downloads full posts only with site’s permission', async t => {
    t.after(() => {
      robotsRecords.set({})
    })
    let feedId = await addFeed(testFeed({ url: 'https://a.com/atom' }))
    let opened = openTestPopup('feedSettings', feedId)
    await waitLoading(opened.loading)
    let popup = checkLoadedPopup(opened)
    keepMount(popup.extract)
    keepMount(popup.extractStatus)
    equal(popup.canExtract, true)
    equal(popup.extract.get(), false)
    equal(popup.extractStatus.get(), undefined)

    expectRequest('https://a.com/robots.txt').andRespond(429)
    popup.extract.set(true)
    equal(popup.extract.get(), true)
    equal(popup.extractStatus.get(), 'checking')
    await waitUntil(() => popup.extractStatus.get() === 'enabled')
    equal(popup.extract.get(), true)
    equal((await loadFeed(feedId))?.extract, true)

    popup.extract.set(false)
    await waitUntil(() => !popup.extract.get())
    equal(popup.extractStatus.get(), undefined)
    equal((await loadFeed(feedId))?.extract, null)

    expectRequest('https://a.com/robots.txt').andRespond(
      200,
      'User-agent: SlowReader\nDisallow: /\n',
      'text/plain'
    )
    popup.extract.set(true)
    await waitUntil(() => popup.extractStatus.get() === 'blocked')
    equal(popup.extract.get(), false)
    equal((await loadFeed(feedId))?.extract, null)

    robotsRecords.set({})
    let robots = expectRequest('https://a.com/robots.txt').andWait()
    popup.extract.set(true)
    popup.extract.set(false)
    await robots(404)
    equal(popup.extract.get(), false)
    equal(popup.extractStatus.get(), undefined)
    equal((await loadFeed(feedId))?.extract, null)

    robotsRecords.set({})
    let request = expectRequest('https://a.com/robots.txt')
    let closed = request.andWait()
    popup.extract.set(true)
    await waitUntil(() => {
      try {
        return !!request.sent()
      } catch {
        return false
      }
    })
    closeLastPopup()
    equal(closed.aborted, true)
    await setTimeout(10)
    equal((await loadFeed(feedId))?.extract, null)
    deepEqual(robotsRecords.get(), {})
  })

  test('downloads full text of unread posts on turning on', async t => {
    t.after(() => {
      robotsRecords.set({})
    })
    let feedId = await addFeed(testFeed({ url: 'https://a.com/atom' }))
    await addPost([
      testPost({
        feedId,
        full: 'Feed 1',
        id: 'unread',
        intro: null,
        publishedAt: 2000,
        url: 'https://a.com/1'
      }),
      testPost({ feedId, id: 'read', read: 1, url: 'https://a.com/2' }),
      testPost({ feedId, id: 'failed', url: 'https://a.com/3' }),
      testPost({ id: 'other', url: 'https://a.com/4' }),
      testPost({
        feedId,
        full: '<div id="readability-page-1" class="page"><p>Done</p></div>',
        id: 'downloaded',
        url: 'https://a.com/5'
      })
    ])
    let opened = openTestPopup('feedSettings', feedId)
    await waitLoading(opened.loading)
    let popup = checkLoadedPopup(opened)
    keepMount(popup.extract)
    keepMount(popup.extractProgress)
    keepMount(popup.extractStatus)

    expectRequest('https://a.com/robots.txt').andRespond(404)
    let stopped = expectRequest('https://a.com/1').andWait()
    expectRequest('https://a.com/3').andWait()
    popup.extract.set(true)
    await waitUntil(() => popup.extractStatus.get() === 'downloading')
    equal(popup.extractProgress.get(), 0)
    popup.extract.set(false)
    await waitUntil(() => !popup.extract.get())
    equal(stopped.aborted, true)
    equal(popup.extractStatus.get(), undefined)
    equal((await loadPost('unread'))!.full, 'Feed 1')

    let text = 'Long paragraph of the article. '.repeat(40)
    expectRequest('https://a.com/1').andRespond(
      200,
      `<html><body><article><p>${text}</p>` +
        '<p><img src="/a.png"></p></article></body></html>',
      'text/html'
    )
    let failed = expectRequest('https://a.com/3').andWait()
    popup.extract.set(true)
    await waitUntil(() => popup.extractProgress.get() === 0.5)
    equal(popup.extractStatus.get(), 'downloading')
    closeLastPopup()
    await failed(404)
    await waitUntil(async () => (await loadPost('unread'))?.full !== 'Feed 1')

    let unread = await loadPost('unread')
    match(unread!.full!, /Long paragraph/)
    equal(unread!.intro, 'Feed 1')
    deepEqual(unread!.media, [
      { fromText: true, type: 'image', url: 'https://a.com/a.png' }
    ])
    let read = await loadPost('read')
    equal(read!.full, null)
    let failedPost = await loadPost('failed')
    equal(failedPost!.full, null)
  })
})

describe('feed settings popup with accounts', () => {
  beforeEach(() => {
    startClient()
    openRoute({ params: {}, route: 'add' })
    mockRequest()
  })

  afterEach(async () => {
    await cleanClient()
    restoreAll()
    checkAndRemoveRequestMock()
  })

  let account = loaders.mastodon.account!
  let author = 'https://mastodon.social/@jane'

  test('changes account of the feed', async () => {
    spyOn(loaders.mastodon, 'getPosts', () => {
      return createPostsList(() =>
        Promise.resolve([
          [{ originId: 'recent', publishedAt: 5000 }],
          undefined
        ])
      )
    })
    let a = await addAccount(testAccount({ title: 'A' }))
    let b = await addAccount(testAccount({ title: 'B' }))
    let feedId = await addFeed(
      testFeed({ lastPublishedAt: 1000, loader: 'mastodon', url: author })
    )
    await changeFeed(feedId, { reading: 'slow' })
    let calls: string[] = []
    spyOn(account, 'follow', auth => {
      calls.push(`follow ${auth.account.id}`)
      return Promise.resolve()
    })
    spyOn(account, 'unfollow', auth => {
      calls.push(`unfollow ${auth.account.id}`)
      return Promise.resolve()
    })
    let opened = openTestPopup('feedSettings', feedId)
    await waitLoading(opened.loading)
    let popup = checkLoadedPopup(opened)
    deepEqual(
      popup.accounts.map(i => i.id),
      [a, b]
    )
    equal(popup.noAnonymous, false)

    await popup.changeAccount(a)
    equal((await loadFeed(feedId))!.accountId, a)
    deepEqual(calls, [`follow ${a}`])
    deepEqual(
      (await loadPostsByFeed(feedId)).map(i => i.originId),
      ['recent']
    )

    await popup.changeAccount(a)
    deepEqual(calls, [`follow ${a}`])

    await popup.changeAccount(b)
    equal((await loadFeed(feedId))!.accountId, b)
    deepEqual(calls, [`follow ${a}`, `follow ${b}`, `unfollow ${a}`])
    equal((await loadPostsByFeed(feedId)).length, 1)

    await popup.changeAccount(undefined)
    equal((await loadFeed(feedId))!.accountId, null)
    deepEqual(calls, [
      `follow ${a}`,
      `follow ${b}`,
      `unfollow ${a}`,
      `unfollow ${b}`
    ])
  })

  test('keeps account on unfollow error', async () => {
    let a = await addAccount(testAccount({ title: 'A' }))
    let b = await addAccount(testAccount({ title: 'B' }))
    let feedId = await addFeed(
      testFeed({ accountId: a, loader: 'mastodon', url: author })
    )
    spyOn(account, 'follow', () => Promise.resolve())
    spyOn(account, 'unfollow', () => {
      return Promise.reject(new HTTPStatusError(500, author, '', new Headers()))
    })
    let opened = openTestPopup('feedSettings', feedId)
    await waitLoading(opened.loading)
    let popup = checkLoadedPopup(opened)

    await popup.changeAccount(b)
    equal((await loadFeed(feedId))!.accountId, a)
    equal(getErrorText(popup.accountError), commonMessages.get().error5xx)
  })

  test('has no accounts for web feeds', async () => {
    await addAccount(testAccount())
    let feedId = await addFeed(testFeed({ url: 'https://a.com/atom' }))
    let opened = openTestPopup('feedSettings', feedId)
    await waitLoading(opened.loading)
    equal(checkLoadedPopup(opened).accounts.length, 0)
  })

  test('has no filters for coach feed', async () => {
    await addFeed(
      testFeed({ id: COACH_FEED, loader: 'coach', url: 'slowreader:coach' })
    )
    let opened = openTestPopup('feedSettings', COACH_FEED)
    await waitLoading(opened.loading)
    let popup = checkLoadedPopup(opened)
    equal(popup.canFilter, false)
    equal(popup.canExtract, false)
  })
})
