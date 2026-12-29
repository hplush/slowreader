import { restoreAll, spyOn } from 'nanospy'
import { keepMount } from 'nanostores'
import { deepEqual, equal, notEqual } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  addAccount,
  addMessages,
  closeLastPopup,
  deviceSessions,
  type FeedLoader,
  HTTPStatusError,
  type Loader,
  loaders,
  openedPopups,
  router,
  setLayoutType,
  setRequestMethod,
  testAccount,
  waitLoading
} from '../../index.ts'
import {
  checkAndRemoveRequestMock,
  cleanClient,
  getErrorText,
  startClient,
  expectRequest,
  getPopup,
  mockRequest,
  openPage,
  openRoute,
  setupNodeDom,
  testHistory
} from '../utils.ts'

setupNodeDom()

let detectBluesky = loaders.bluesky.detectFeedInPage

describe('add page', () => {
  beforeEach(() => {
    startClient({
      warn(e) {
        if (!HTTPStatusError.is(e)) {
          throw e
        }
      }
    })
    mockRequest()
    // Domain handle check sends a request for every site
    spyOn(loaders.bluesky, 'detectFeedInPage', (task, text, url) => {
      if (new URL(url).hostname !== 'bsky.app') return false
      return detectBluesky(task, text, url)
    })
  })

  afterEach(async () => {
    restoreAll()
    await cleanClient()
    checkAndRemoveRequestMock()
  })

  function expectMastodonLookup(name: string): void {
    expectRequest(
      `https://mastodon.social/api/v1/accounts/lookup?acct=${name}`
    ).andRespond(
      200,
      JSON.stringify({ acct: name, display_name: 'Jane', id: '1' }),
      'application/json'
    )
  }

  function equalWithText(a: FeedLoader[], b: FeedLoader[]): void {
    equal(a.length, b.length)
    for (let i = 0; i < a.length; i++) {
      let aFix = { ...a[i], text: undefined }
      let bFix = { ...b[i], text: undefined }
      deepEqual(aFix, bFix)
    }
  }

  test('empty from beginning', () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    equal(page.route, 'add')
    keepMount(page.error)
    keepMount(page.searching)
    keepMount(page.candidates)

    equal(page.error.get(), undefined)
    equal(page.searching.get(), false)
    deepEqual(page.candidates.get(), [])
  })

  test('validates URL', () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.error)

    page.search('mailto:user@example.com')
    equal(getErrorText(page.error), addMessages.get().invalidUrl)

    page.search('http://a b')
    equal(getErrorText(page.error), addMessages.get().invalidUrl)

    page.search('not URL')
    equal(getErrorText(page.error), addMessages.get().invalidUrl)

    equal(page.noResults.get(), false)
  })

  test('cleans state', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.error)
    keepMount(page.candidates)

    let reply = expectRequest('https://example.com').andWait()
    page.search('https://example.com')
    await setTimeout(10)
    openPage({
      params: {},
      route: 'welcome'
    })
    equal(page.error.get(), undefined)
    deepEqual(page.candidates.get(), [])
    equal(reply.aborted, true)

    page.search('https://other.com')
    equal(page.searching.get(), false)

    let page2 = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page2.error)
    keepMount(page2.candidates)
    notEqual(page2, page)

    page2.search('not URL')
    openPage({
      params: {},
      route: 'welcome'
    })
    equal(page2.error.get(), undefined)
    deepEqual(page2.candidates.get(), [])
  })

  test('is ready for network errors', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.searching)
    keepMount(page.error)

    let reply = expectRequest('https://example.com').andWait()
    page.search('https://example.com')
    equal(page.searching.get(), true)
    equal(page.error.get(), undefined)
    equal(page.noResults.get(), false)

    await reply(404)
    equal(page.searching.get(), false)
    equal(getErrorText(page.error), addMessages.get().unloadable)
    equal(page.noResults.get(), false)

    page.search('')
    equal(page.searching.get(), false)
    equal(page.error.get(), undefined)
    equal(page.noResults.get(), false)
  })

  test('asks for account of service without anonymous access', async t => {
    t.after(() => {
      deviceSessions.set({})
    })
    let page = openPage({ params: {}, route: 'add' })
    keepMount(page.needAccount)
    keepMount(page.noResults)

    page.search('https://t.me/news')
    await waitLoading(page.searching)
    equal(page.needAccount.get(), 'telegram')
    equal(page.error.get(), undefined)
    equal(page.noResults.get(), false)

    page.search('')
    equal(page.needAccount.get(), undefined)

    let accountId = await addAccount(
      testAccount({ credentials: null, service: 'telegram' })
    )
    page.search('https://t.me/news')
    await waitLoading(page.searching)
    equal(page.needAccount.get(), 'telegram')

    deviceSessions.set({ [accountId]: { device: 'one', service: 'telegram' } })
    spyOn(loaders.telegram, 'isMineUrl', () => {
      return Promise.resolve({ title: 'News' })
    })
    page.search('')
    page.search('https://t.me/news')
    await waitLoading(page.searching)
    equal(page.needAccount.get(), undefined)
    deepEqual(
      page.candidates.get().map(i => i.url),
      ['https://t.me/news']
    )
  })

  test('aborts all HTTP requests on URL change', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    let reply1 = expectRequest('https://example.com').andWait()
    page.search('https://example.com')

    page.search('')
    await setTimeout(10)
    equal(reply1.aborted, true)

    let reply2 = expectRequest('https://other.com').andWait()
    page.search('https://other.com')

    openPage({
      params: {},
      route: 'welcome'
    })
    await setTimeout(10)
    equal(reply2.aborted, true)
  })

  test('detects RSS links', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.searching)
    keepMount(page.error)
    keepMount(page.candidates)

    let loadingChanges: boolean[] = []
    page.searching.subscribe(() => {
      loadingChanges.push(page.searching.get())
    })

    let replyHtml = expectRequest('https://example.com').andWait()
    page.search('https://example.com')
    equal(page.searching.get(), true)
    equal(page.error.get(), undefined)
    deepEqual(page.candidates.get(), [])
    equal(page.noResults.get(), false)

    let replyRss = expectRequest('https://example.com/news').andWait()
    replyHtml(
      200,
      '<!DOCTYPE html><html><head>' +
        '<link rel="alternate" type="application/rss+xml" href="/news">' +
        '</head></html>'
    )
    await setTimeout(10)
    equal(page.searching.get(), true)
    equal(page.error.get(), undefined)
    deepEqual(page.candidates.get(), [])
    equal(page.noResults.get(), false)

    let rss = '<rss><channel><title> News </title></channel></rss>'
    replyRss(200, rss, 'application/rss+xml')
    await waitLoading(page.searching)
    equal(page.error.get(), undefined)
    deepEqual(loadingChanges, [false, true, false])
    equalWithText(page.candidates.get(), [
      {
        loader: loaders.rss,
        name: 'rss',
        title: 'News',
        url: 'https://example.com/news'
      }
    ])
    equal(page.noResults.get(), false)
  })

  test('uses Mastodon profile instead of its RSS', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.searching)
    keepMount(page.candidates)

    expectRequest('https://mastodon.social/@jane/1').andRespond(
      200,
      '<!DOCTYPE html><html><head>' +
        '<link href="https://mastodon.social/@jane.rss" rel="alternate" ' +
        'type="application/rss+xml">' +
        '<link href="https://mastodon.social/users/jane" rel="alternate" ' +
        'type="application/activity+json">' +
        '<meta content="Jane (@jane@mastodon.social)" property="og:title">' +
        '</head></html>'
    )
    expectMastodonLookup('jane')
    page.search('https://mastodon.social/@jane/1')
    await waitLoading(page.searching)
    equalWithText(page.candidates.get(), [
      {
        loader: loaders.mastodon,
        name: 'mastodon',
        title: 'Jane',
        url: 'https://mastodon.social/@jane'
      }
    ])
  })

  test('finds Mastodon profile by handle', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.searching)
    keepMount(page.candidates)

    expectRequest(
      'https://mastodon.social/.well-known/webfinger' +
        '?resource=acct%3Ajane%40mastodon.social'
    ).andRespond(404)
    expectMastodonLookup('jane')
    page.search('@jane@mastodon.social')
    equal(page.params.url.get(), '@jane@mastodon.social')
    await waitLoading(page.searching)
    equal(page.params.url.get(), '@jane@mastodon.social')
    equal(page.error.get(), undefined)
    equalWithText(page.candidates.get(), [
      {
        loader: loaders.mastodon,
        name: 'mastodon',
        title: 'Jane',
        url: 'https://mastodon.social/@jane'
      }
    ])
  })

  test('finds Bluesky profile by handle', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.searching)
    keepMount(page.candidates)

    expectRequest(
      'https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile' +
        '?actor=jane.bsky.social'
    ).andRespond(
      200,
      JSON.stringify({
        did: 'did:plc:jane',
        displayName: 'Jane',
        handle: 'jane.bsky.social'
      }),
      'application/json'
    )
    page.search('@jane.bsky.social')
    await waitLoading(page.searching)
    equal(page.error.get(), undefined)
    equalWithText(page.candidates.get(), [
      {
        loader: loaders.bluesky,
        name: 'bluesky',
        title: 'Jane',
        url: 'https://bsky.app/profile/jane.bsky.social'
      }
    ])
  })

  test('finds Bluesky profile by domain handle', async () => {
    restoreAll()
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.searching)
    keepMount(page.candidates)

    expectRequest('https://jane.example.com').andRespond(
      200,
      '<html><head><link rel="alternate" type="application/rss+xml" ' +
        'href="https://example.com/rss"></head></html>'
    )
    expectRequest(
      'https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile' +
        '?actor=jane.example.com'
    ).andRespond(
      200,
      JSON.stringify({
        did: 'did:plc:jane',
        displayName: 'Jane',
        handle: 'jane.example.com'
      }),
      'application/json'
    )
    expectRequest('https://example.com/rss').andRespond(
      200,
      '<rss version="2.0"><channel><title>Blog</title></channel></rss>',
      'application/rss+xml'
    )
    page.search('jane.example.com')
    await waitLoading(page.searching)
    equal(page.error.get(), undefined)
    equalWithText(page.candidates.get(), [
      {
        loader: loaders.rss,
        name: 'rss',
        title: 'Blog',
        url: 'https://example.com/rss'
      },
      {
        loader: loaders.bluesky,
        name: 'bluesky',
        title: 'Jane',
        url: 'https://bsky.app/profile/jane.example.com'
      }
    ])
  })

  test('loads remote Mastodon profile from API', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.searching)
    keepMount(page.candidates)

    expectRequest(
      'https://mastodon.social/api/v1/accounts/lookup' +
        '?acct=kyva%40meetiko.org'
    ).andRespond(
      200,
      JSON.stringify({
        acct: 'kyva@meetiko.org',
        display_name: '⁂ Kyva',
        id: '1',
        username: 'kyva'
      }),
      'application/json'
    )
    page.search('https://mastodon.social/@kyva@meetiko.org/')
    await waitLoading(page.searching)
    equalWithText(page.candidates.get(), [
      {
        loader: loaders.mastodon,
        name: 'mastodon',
        title: '⁂ Kyva',
        url: 'https://mastodon.social/@kyva@meetiko.org'
      }
    ])
  })

  test('shows unknown handle', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.searching)
    keepMount(page.error)

    page.search('@jane')
    await waitLoading(page.searching)
    equal(page.params.url.get(), '@jane')
    equal(getErrorText(page.error), addMessages.get().unknownHandle)
  })

  test('hides broken profile if handle has another one', async () => {
    let page = openPage({ params: {}, route: 'add' })
    keepMount(page.searching)
    keepMount(page.candidates)

    spyOn(loaders.telegram as Required<Loader>, 'getProfilesByHandle', () => {
      return Promise.resolve(['https://a.com/news', 'https://b.com/news'])
    })
    expectRequest('https://a.com/news').andRespond(404)
    expectRequest('https://b.com/news').andRespond(
      200,
      '<rss><channel><title>News</title></channel></rss>',
      'application/rss+xml'
    )
    page.search('@news')
    await waitLoading(page.searching)
    equal(page.error.get(), undefined)
    deepEqual(
      page.candidates.get().map(i => i.url),
      ['https://b.com/news']
    )
  })

  test('ignores handle results after URL change', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.searching)
    keepMount(page.error)

    let finger = expectRequest(
      'https://mastodon.social/.well-known/webfinger' +
        '?resource=acct%3Ajane%40mastodon.social'
    ).andWait()
    page.search('@jane@mastodon.social')
    page.search('@jane')
    await waitLoading(page.searching)
    equal(finger.aborted, true)
    equal(getErrorText(page.error), addMessages.get().unknownHandle)

    expectRequest(
      'https://mastodon.social/.well-known/webfinger' +
        '?resource=acct%3Ajohn%40mastodon.social'
    ).andRespond(404)
    let profile = expectRequest(
      'https://mastodon.social/api/v1/accounts/lookup?acct=john'
    ).andWait()
    page.search('@john@mastodon.social')
    await setTimeout(10)
    page.search('@jane')
    await waitLoading(page.searching)
    equal(profile.aborted, true)
    equal(getErrorText(page.error), addMessages.get().unknownHandle)
  })

  test('shows network error of sure loader', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.searching)
    keepMount(page.error)

    expectRequest(
      'https://mastodon.social/api/v1/accounts/lookup?acct=jane'
    ).andRespond(404)
    page.search('https://mastodon.social/@jane')
    await waitLoading(page.searching)
    equal(getErrorText(page.error), addMessages.get().unloadable)
  })

  test('does not download URL of sure loader', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.searching)
    keepMount(page.candidates)

    expectMastodonLookup('jane')
    page.search('https://mastodon.social/@jane')
    await waitLoading(page.searching)
    equalWithText(page.candidates.get(), [
      {
        loader: loaders.mastodon,
        name: 'mastodon',
        title: 'Jane',
        url: 'https://mastodon.social/@jane'
      }
    ])
  })

  test('is ready for empty title', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.searching)
    keepMount(page.error)
    keepMount(page.candidates)

    expectRequest('https://example.com').andRespond(
      200,
      `<html>
        <link type="application/atom+xml" href="https://other.com/atom">
      </html>`
    )
    let atom = '<feed><title></title></feed>'
    expectRequest('https://other.com/atom').andRespond(200, atom, 'text/xml')

    page.search('https://example.com')
    await waitLoading(page.searching)
    equal(page.error.get(), undefined)
    equalWithText(page.candidates.get(), [
      {
        loader: loaders.atom,
        name: 'atom',
        title: 'other.com',
        url: 'https://other.com/atom'
      }
    ])
  })

  test('ignores duplicate links', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.searching)
    keepMount(page.error)
    keepMount(page.candidates)

    expectRequest('https://example.com').andRespond(
      200,
      `<html>
        <link type="application/atom+xml" href="https://other.com/atom">
        <a href="https://other.com/atom">Feed</a>
      </html>`
    )
    let rss = '<feed><title>Feed</title></feed>'
    expectRequest('https://other.com/atom').andRespond(200, rss, 'text/xml')

    page.search('https://example.com')
    await waitLoading(page.searching)
    equal(page.error.get(), undefined)
    equalWithText(page.candidates.get(), [
      {
        loader: loaders.atom,
        name: 'atom',
        title: 'Feed',
        url: 'https://other.com/atom'
      }
    ])
  })

  test('looks for popular RSS, Atom and JsonFeed places', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.searching)
    keepMount(page.error)
    keepMount(page.candidates)

    expectRequest('https://example.com').andRespond(200, '<html>Nothing</html>')
    let atom = '<feed><title></title></feed>'
    expectRequest('https://example.com/feed').andRespond(404)
    expectRequest('https://example.com/atom').andRespond(200, atom, 'text/xml')
    expectRequest('https://example.com/feed.json').andRespond(404)
    expectRequest('https://example.com/rss').andRespond(404)

    page.search('https://example.com')
    await waitLoading(page.searching)
    equal(page.error.get(), undefined)
    equalWithText(page.candidates.get(), [
      {
        loader: loaders.atom,
        name: 'atom',
        title: 'example.com',
        url: 'https://example.com/atom'
      }
    ])
  })

  test('shows if unknown URL', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.searching)
    keepMount(page.error)
    keepMount(page.candidates)
    keepMount(page.noResults)

    expectRequest('https://example.com').andRespond(200, '<html>Nothing</html>')
    expectRequest('https://example.com/feed').andRespond(404)
    expectRequest('https://example.com/atom').andRespond(404)
    expectRequest('https://example.com/feed.json').andRespond(404)
    expectRequest('https://example.com/rss').andRespond(404)

    page.search('https://example.com')
    await waitLoading(page.searching)
    equal(page.error.get(), undefined)
    deepEqual(page.candidates.get(), [])
    equal(page.noResults.get(), true)
  })

  test('always keep the same order of candidates', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.candidates)
    expectRequest('https://example.com').andRespond(200, '<html>Nothing</html>')
    expectRequest('https://example.com/feed').andRespond(404)
    expectRequest('https://example.com/atom').andRespond(
      200,
      '<feed><title>Atom</title></feed>',
      'application/rss+xml'
    )
    expectRequest('https://example.com/feed.json').andRespond(
      200,
      '{ "version": "https://jsonfeed.org/version/1.1", "title": "JsonFeed", "items": [] }',
      'application/json'
    )
    expectRequest('https://example.com/rss').andRespond(
      200,
      '<rss><channel><title>RSS</title></channel></rss>',
      'application/rss+xml'
    )
    page.search('https://example.com')
    await waitLoading(page.searching)
    deepEqual(
      page.candidates.get().map(i => i.title),
      ['Atom', 'JsonFeed', 'RSS']
    )

    openPage({
      params: {},
      route: 'welcome'
    })
    page = openPage({
      params: {},
      route: 'add'
    })
    expectRequest('https://example.com').andRespond(200, '<html>Nothing</html>')
    expectRequest('https://example.com/feed').andRespond(404)
    let atom = expectRequest('https://example.com/atom').andWait()
    let jsonFeed = expectRequest('https://example.com/feed.json').andWait()
    expectRequest('https://example.com/rss').andRespond(
      200,
      '<rss><channel><title>RSS</title></channel></rss>',
      'application/rss+xml'
    )
    // The page opens the popup with the first candidate
    expectRequest('https://example.com/atom').andRespond(
      200,
      '<feed><title>Atom</title></feed>',
      'application/rss+xml'
    )
    page.search('https://example.com')
    await setTimeout(10)
    atom(200, '<feed><title>Atom</title></feed>', 'application/rss+xml')
    jsonFeed(
      200,
      '{ "version": "https://jsonfeed.org/version/1.1", "title": "JsonFeed", "items": [] }',
      'application/json'
    )

    await waitLoading(page.searching)
    deepEqual(
      page.candidates.get().map(i => i.title),
      ['Atom', 'JsonFeed', 'RSS']
    )
  })

  test('changes URL during typing in the field', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    equal(page.params.url.get(), undefined)

    page.search('')
    equal(page.params.url.get(), undefined)

    expectRequest('https://example.com').andRespond(200, '<html>Nothing</html>')
    expectRequest('https://example.com/feed').andRespond(404)
    expectRequest('https://example.com/atom').andRespond(404)
    expectRequest('https://example.com/feed.json').andRespond(404)
    expectRequest('https://example.com/rss').andRespond(404)
    page.search('example.com')
    equal(page.params.url.get(), 'https://example.com')
    await setTimeout(10)

    page.inputUrl('other')
    equal(page.params.url.get(), 'https://example.com')

    page.inputUrl('other.')
    equal(page.params.url.get(), 'https://example.com')

    expectRequest('https://other.net').andRespond(200, '<html>Nothing</html>')
    expectRequest('https://other.net/feed').andRespond(404)
    expectRequest('https://other.net/atom').andRespond(404)
    expectRequest('https://other.net/feed.json').andRespond(404)
    expectRequest('https://other.net/rss').andRespond(404)
    page.inputUrl('other.net')
    await setTimeout(500)
    equal(page.params.url.get(), 'https://other.net')

    expectRequest('https://example.com').andRespond(200, '<html>Nothing</html>')
    expectRequest('https://example.com/feed').andRespond(404)
    expectRequest('https://example.com/atom').andRespond(404)
    expectRequest('https://example.com/feed.json').andRespond(404)
    expectRequest('https://example.com/rss').andRespond(404)
    page.inputUrl('other.net/some')
    page.search('example.com')
    await setTimeout(500)
    equal(page.params.url.get(), 'https://example.com')

    page.inputUrl('')
    await setTimeout(500)
    equal(page.params.url.get(), undefined)
  })

  test('starts from HTTPS and then try HTTP', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.searching)
    keepMount(page.error)
    keepMount(page.candidates)

    expectRequest('https://example.com/feed').andRespond(500)
    expectRequest('https://example.com/feed').andRespond(500)
    expectRequest('https://example.com/feed').andRespond(500)
    expectRequest('http://example.com/feed').andRespond(
      200,
      '<feed><title></title></feed>'
    )
    page.search('example.com/feed')
    await waitLoading(page.searching)
    equal(page.searching.get(), false)
    equal(page.error.get(), undefined)
    equalWithText(page.candidates.get(), [
      {
        loader: loaders.atom,
        name: 'atom',
        title: 'example.com',
        url: 'http://example.com/feed'
      }
    ])

    expectRequest('https://example.com/feed').andRespond(500)
    expectRequest('https://example.com/feed').andRespond(500)
    expectRequest('https://example.com/feed').andRespond(500)
    page.search('https://example.com/feed')
    await waitLoading(page.searching)
    equal(page.searching.get(), false)
    equal(getErrorText(page.error), addMessages.get().unloadable)
  })

  test('syncs feed URL with app URL', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })

    expectRequest('https://a.com').andRespond(200, '<html>Nothing</html>')
    expectRequest('https://a.com/feed').andRespond(404)
    expectRequest('https://a.com/atom').andRespond(404)
    expectRequest('https://a.com/feed.json').andRespond(404)
    expectRequest('https://a.com/rss').andRespond(404)
    page.search('https://a.com')
    equal(page.params.url.get(), 'https://a.com')
    deepEqual(router.get().params, {
      url: 'https://a.com'
    })
    await waitLoading(page.searching)

    expectRequest('https://b.com').andRespond(200, '<html>Nothing</html>')
    expectRequest('https://b.com/feed').andRespond(404)
    expectRequest('https://b.com/atom').andRespond(404)
    expectRequest('https://b.com/feed.json').andRespond(404)
    expectRequest('https://b.com/rss').andRespond(404)
    openRoute({ params: { url: 'https://b.com' }, route: 'add' })
    equal(page.params.url.get(), 'https://b.com')
    await waitLoading(page.searching)
  })

  test('opens first candidate', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    equal(page.opened.get(), undefined)

    expectRequest('https://example.com').andRespond(200, '<html>Nothing</html>')
    expectRequest('https://example.com/feed').andRespond(404)
    expectRequest('https://example.com/atom').andRespond(
      200,
      '<feed><title>Atom</title></feed>',
      'application/rss+xml'
    )
    expectRequest('https://example.com/feed.json').andRespond(404)
    expectRequest('https://example.com/rss').andRespond(
      200,
      '<rss><channel><title>RSS</title></channel></rss>',
      'application/rss+xml'
    )
    page.search('https://example.com')
    await waitLoading(page.searching)

    equal(page.opened.get(), 'https://example.com/atom')
    equal(openedPopups.get().length, 1)
    let popup = getPopup('feed')
    await setTimeout(1)
    equal(popup.param, 'https://example.com/atom')
    equal(popup.loading.get(), false)
    equal(popup.notFound, false)

    page.search('')
    equal(page.opened.get(), undefined)
    equal(openedPopups.get().length, 0)

    setLayoutType('mobile')
    expectRequest('https://other.com').andRespond(200, '<html>Nothing</html>')
    expectRequest('https://other.com/feed').andRespond(404)
    expectRequest('https://other.com/atom').andRespond(
      200,
      '<feed><title>Atom</title></feed>',
      'application/rss+xml'
    )
    expectRequest('https://other.com/feed.json').andRespond(404)
    expectRequest('https://other.com/rss').andRespond(
      200,
      '<rss><channel><title>RSS</title></channel></rss>',
      'application/rss+xml'
    )
    page.search('https://other.com')
    await waitLoading(page.searching)
    equal(openedPopups.get().length, 0)
    equal(page.opened.get(), undefined)
  })

  test('closes popups on URL change', async () => {
    expectRequest('https://a.com').andRespond(
      200,
      '<rss><channel><title>A</title></channel></rss>',
      'application/rss+xml'
    )
    let page = openPage({
      params: { url: 'https://a.com' },
      popups: [{ param: 'https://a.com', popup: 'feed' }],
      route: 'add'
    })
    await waitLoading(page.searching)
    await setTimeout(10)

    expectRequest('https://b.com').andRespond(
      200,
      '<rss><channel><title>B</title></channel></rss>',
      'application/rss+xml'
    )
    page.inputUrl('b.com')
    await setTimeout(600)
    deepEqual(router.get().params, { url: 'https://b.com' })
    deepEqual(router.get().popups, [])
    await waitLoading(page.searching)

    openRoute({
      hash: 'post=id%3A1',
      params: { url: 'https://b.com' },
      route: 'add'
    })
    page.inputUrl('')
    await setTimeout(600)
    deepEqual(router.get().popups, [])
  })

  test('does not return closed popups', async () => {
    let rss = '<rss><channel><title>A</title></channel></rss>'
    expectRequest('https://a.com').andRespond(200, rss, 'application/rss+xml')
    let page = openPage({
      params: { url: 'https://a.com' },
      popups: [{ param: 'https://a.com', popup: 'feed' }],
      route: 'add'
    })
    deepEqual(router.get().popups, [{ param: 'https://a.com', popup: 'feed' }])
    await waitLoading(page.searching)

    closeLastPopup()
    await setTimeout(10)
    deepEqual(router.get().popups, [])

    expectRequest('https://b.com').andRespond(200, rss, 'application/rss+xml')
    page.search('b.com')
    deepEqual(router.get(), {
      params: { url: 'https://b.com' },
      popups: [],
      route: 'add'
    })
    deepEqual(testHistory.slice(-2), [
      { hash: '', params: { url: 'https://a.com' }, route: 'add' },
      { hash: '', params: { url: 'https://b.com' }, route: 'add' }
    ])
    await waitLoading(page.searching)
    await setTimeout(10)
    deepEqual(router.get().popups, [])
  })

  test('supports links with query parameters', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.candidates)

    expectRequest('https://example.com').andRespond(
      200,
      '<!DOCTYPE html><html><head>' +
        '<link rel="alternate" type="application/rss+xml" ' +
        'href="/news?format=rss">' +
        '</head></html>'
    )
    let rss = '<rss><channel><title>News Feed</title></channel></rss>'
    expectRequest('https://example.com/news?format=rss').andRespond(
      200,
      rss,
      'application/rss+xml'
    )

    page.search('example.com')
    await waitLoading(page.searching)
    equal(page.error.get(), undefined)
    equalWithText(page.candidates.get(), [
      {
        loader: loaders.rss,
        name: 'rss',
        title: 'News Feed',
        url: 'https://example.com/news?format=rss'
      }
    ])
    equal(page.opened.get(), 'https://example.com/news?format=rss')

    let popup = getPopup('feed')
    await waitLoading(popup.loading)
    equal(popup.notFound, false)
    equal(popup.param, 'https://example.com/news?format=rss')
  })

  test('deduplicates feed links differing only by protocol', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })

    expectRequest('http://example.com').andRespond(
      200,
      `<html>
        <link type="application/atom+xml" href="https://example.com/feed.atom">
        <body>
          <a href="/feed.atom"> subscribe </a>
        </body>
      </html>`
    )

    let rss = '<feed><title>Feed</title></feed>'
    expectRequest('https://example.com/feed.atom').andRespond(
      200,
      rss,
      'text/xml'
    )

    page.search('http://example.com')
    await waitLoading(page.searching)

    let popup = getPopup('feed')
    await waitLoading(popup.loading)

    equal(page.candidates.get().length, 1)
    equalWithText(page.candidates.get(), [
      {
        loader: loaders.atom,
        name: 'atom',
        title: 'Feed',
        url: 'https://example.com/feed.atom'
      }
    ])
  })

  test('shows redirected feed with a link to itself once', async () => {
    let page = openPage({
      params: {},
      route: 'add'
    })
    setRequestMethod(() => {
      let response = new Response(
        `<?xml version="1.0"?>
        <rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
          <channel>
            <title>Feed</title>
            <atom:link href="https://example.com/feed/" rel="self"
              type="application/rss+xml" />
          </channel>
        </rss>`,
        { headers: { 'Content-Type': 'application/rss+xml' } }
      )
      Object.defineProperty(response, 'url', {
        value: 'https://example.com/feed/'
      })
      return Promise.resolve(response)
    })

    page.search('http://example.com/feed/')
    await waitLoading(page.searching)
    await waitLoading(getPopup('feed').loading)

    deepEqual(
      page.candidates.get().map(i => i.url),
      ['https://example.com/feed/']
    )
  })

  test('loads avatars of candidates', async () => {
    setLayoutType('mobile')
    let page = openPage({
      params: {},
      route: 'add'
    })
    keepMount(page.avatars)

    expectRequest('https://example.com').andRespond(
      200,
      '<link type="application/atom+xml" href="/feed.atom">'
    )
    expectRequest('https://example.com/feed.atom').andRespond(
      200,
      '<feed><title>Feed</title><icon>/icon.png</icon></feed>',
      'text/xml'
    )
    expectRequest('https://example.com/icon.png').andRespond(
      200,
      'IMAGE',
      'image/png'
    )

    page.search('https://example.com')
    await waitLoading(page.searching)
    await setTimeout(10)
    deepEqual(page.avatars.get(), {
      'https://example.com/feed.atom': 'https://example.com/icon.png'
    })
  })
})
