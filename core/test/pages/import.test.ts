import { SUBPROTOCOL } from '@slowreader/api'
import { restoreAll, spyOn } from 'nanospy'
import { deepEqual, equal } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  addAccount,
  addCategory,
  addFeed,
  addFilter,
  addPost,
  busy,
  cacheImages,
  customPostFont,
  disableHaptics,
  disableHotkeyHints,
  deleteCategory,
  deleteFeed,
  deleteFilter,
  deleteOrphanStats,
  deletePost,
  fastPostsMaxAge,
  generalReader,
  markReadOn,
  newFeedPosts,
  getTables,
  GENERAL_CATEGORY,
  isDemo,
  loadAccounts,
  loadCategories,
  loaders,
  loadFeeds,
  loadFilters,
  loadReactions,
  importMessages,
  loadPosts,
  type NewCategory,
  type NewFeed,
  type NewFilter,
  type NewPost,
  nightLock,
  openWarnings,
  removeTrackers,
  floatingMenu,
  showReadFeeds,
  postFont,
  postLineHeight,
  seenBuffer,
  setPostReaction,
  setRequestMethod,
  remindUseful,
  showUsageBalance,
  trackInterest,
  trackSeen,
  trackUsage,
  syncedSettingsLoading,
  testAccount,
  testFeed,
  testPost,
  textSize,
  theme,
  useQuietCursor,
  useReducedMotion,
  waitLoading
} from '../../index.ts'
import {
  checkAndRemoveRequestMock,
  cleanClient,
  startClient,
  expectRequest,
  mockRequest,
  openPage,
  setupNodeDom,
  waitUntil
} from '../utils.ts'

setupNodeDom()

describe('import page', () => {
  let MIME_TYPES = {
    json: 'application/json',
    opml: 'application/xml',
    txt: 'text/plain',
    xml: 'application/xml'
  }

  let CATEGORY = { id: 'c1', title: 'A' } satisfies NewCategory
  let FEED = {
    categoryId: CATEGORY.id,
    createdAt: 1000,
    id: 'f1',
    loader: 'atom',
    reading: 'slow',
    title: 'F1',
    url: 'https://example.com/feed'
  } satisfies NewFeed
  let FILTER = {
    action: 'fast',
    feedId: FEED.id,
    id: 'filter1',
    priority: 1,
    query: 'include(text)'
  } satisfies NewFilter
  let POST = {
    feedId: FEED.id,
    id: 'p1',
    originId: 'test-1',
    publishedAt: 1000,
    reading: 'fast',
    sortedAt: 1000,
    title: 'Post 1'
  } satisfies NewPost

  function file(format: keyof typeof MIME_TYPES, content: string): File {
    return new File([content], `feeds.${format}`, {
      type: MIME_TYPES[format]
    })
  }

  let exportedBlob: Blob | undefined

  beforeEach(() => {
    exportedBlob = undefined
    startClient({
      saveFile(filename, content) {
        exportedBlob = content
      }
    })
    mockRequest()
    for (let loader of [loaders.atom, loaders.rss]) {
      spyOn(loader, 'loadFeedData', (task, url) => {
        return Promise.resolve({ title: '', url })
      })
    }
  })

  afterEach(async () => {
    generalReader.set('feed')
    markReadOn.set('open')
    newFeedPosts.set(10)
    removeTrackers.set(true)
    floatingMenu.set(true)
    showReadFeeds.set(false)
    await cleanClient()
    restoreAll()
    checkAndRemoveRequestMock()
  })

  test('imports state JSON', async () => {
    await addCategory(CATEGORY)
    await addFeed(FEED)
    await addFilter(FILTER)
    await addPost(POST)
    await setPostReaction({ feedId: FEED.id, id: POST.id }, 'like')
    await setPostReaction({ feedId: 'missing', id: 'p2' }, 'like')
    await getTables().samples.create({ id: 'p2', post: { title: 'Missing' } })
    trackInterest({ feedId: FEED.id, id: 'opened' }, 'open')
    await waitUntil(async () => (await loadReactions()).length === 3)
    trackSeen(FEED.id, 3)
    trackSeen('missing', 1)
    await waitLoading(syncedSettingsLoading)
    theme.set('light')
    cacheImages.set('never')
    nightLock.set({ enabled: true, from: 22, to: 6 })
    openWarnings.set(true)
    removeTrackers.set(false)
    floatingMenu.set(false)
    showReadFeeds.set(true)
    remindUseful.set(false)
    showUsageBalance.set(false)
    trackUsage.set(false)
    generalReader.set('list')
    markReadOn.set('none')
    newFeedPosts.set(0)
    textSize.set(150)
    postFont.set('custom')
    postLineHeight.set('relaxed')
    customPostFont.set('Comic Sans MS')
    disableHaptics.set(true)
    disableHotkeyHints.set(true)
    useQuietCursor.set(true)
    useReducedMotion.set(true)

    let exportPage = openPage({
      params: {},
      route: 'export'
    })
    exportPage.exportBackup()
    await waitLoading(exportPage.exportingBackup)
    if (!exportedBlob) {
      throw new Error('Failed to export state')
    }
    let changedAt = (await loadFilters())[0]!.changedAt
    await deletePost(POST.id)
    await deleteFilter(FILTER.id)
    await deleteFeed(FEED.id)
    await deleteOrphanStats()
    // File is imported on another device
    let device = seenBuffer.get()!.device
    seenBuffer.set(null)
    deepEqual(await getTables().views.load(), [])
    await deleteCategory(CATEGORY.id)
    theme.set('system')
    cacheImages.set('always')
    nightLock.set({ enabled: false, from: 23, to: 7 })
    openWarnings.set(false)
    removeTrackers.set(true)
    floatingMenu.set(true)
    showReadFeeds.set(false)
    remindUseful.set(true)
    showUsageBalance.set(true)
    trackUsage.set(true)
    generalReader.set('feed')
    markReadOn.set('open')
    newFeedPosts.set(10)
    textSize.set(100)
    postFont.set('default')
    postLineHeight.set('normal')
    customPostFont.set('')
    disableHaptics.set(false)
    disableHotkeyHints.set(false)
    useQuietCursor.set(false)
    useReducedMotion.set(false)

    let page = openPage({
      params: {},
      route: 'import'
    })
    equal(busy.get(), false)
    equal(page.fileError.get(), false)
    deepEqual(page.feedErrors.get(), [])
    equal(page.done.get(), false)

    page.importFile(file('json', await exportedBlob.text()))
    deepEqual(busy.get(), {
      blocking: true,
      label: importMessages.get().importing,
      progress: undefined
    })
    await waitLoading(busy)
    await setTimeout(100)
    equal(page.fileError.get(), false)
    deepEqual(page.feedErrors.get(), [])
    equal(page.done.get(), 1)
    equal(theme.get(), 'light')
    equal(cacheImages.get(), 'always')
    deepEqual(nightLock.get(), { enabled: true, from: 22, to: 6 })
    equal(openWarnings.get(), true)
    equal(removeTrackers.get(), false)
    equal(floatingMenu.get(), false)
    equal(showReadFeeds.get(), true)
    equal(remindUseful.get(), false)
    equal(showUsageBalance.get(), false)
    equal(trackUsage.get(), false)
    equal(generalReader.get(), 'list')
    equal(markReadOn.get(), 'none')
    equal(newFeedPosts.get(), 0)
    equal(textSize.get(), 150)
    equal(postFont.get(), 'custom')
    equal(postLineHeight.get(), 'relaxed')
    equal(customPostFont.get(), 'Comic Sans MS')
    equal(disableHaptics.get(), true)
    equal(disableHotkeyHints.get(), true)
    equal(useQuietCursor.get(), true)
    equal(useReducedMotion.get(), true)
    deepEqual(await loadCategories(), [{ ...CATEGORY, reader: null }])
    deepEqual(await loadFeeds(), [
      {
        ...FEED,
        accountId: null,
        avatar: null,
        extract: null,
        frequency: null,
        keptAt: null,
        lastOriginId: null,
        lastPublishedAt: null,
        loaderData: null,
        originTitle: null,
        protected: null,
        refreshedAt: null,
        reader: null
      }
    ])
    deepEqual(await loadFilters(), [{ ...FILTER, changedAt }])
    deepEqual(await loadPosts(), [
      {
        ...POST,
        accountId: null,
        author: null,
        expiresAt: null,
        full: null,
        intro: null,
        lang: null,
        later: null,
        loaderData: null,
        media: null,
        mediaSizes: null,
        merged: false,
        paid: null,
        poll: null,
        preview: null,
        quoted: null,
        read: 0,
        readAt: null,
        replied: null,
        repostedBy: null,
        signals: null,
        story: null,
        threadId: null,
        unsupported: null,
        updatedAt: null,
        url: null,
        warning: null
      }
    ])
    deepEqual((await loadReactions()).map(reaction => reaction.id).toSorted(), [
      'opened',
      POST.id
    ])
    deepEqual(await getTables().samples.load(), [
      { id: POST.id, post: { title: 'Post 1' } }
    ])
    deepEqual(
      (await getTables().views.load()).map(row => [row.id, row.days[0]!.count]),
      [[`${device}:${FEED.id}`, 3]]
    )
  })

  test('imports accounts', async () => {
    let signedIn = await addAccount(
      testAccount({
        handle: '@me@mastodon.social',
        id: 'current',
        url: 'https://mastodon.social/@me'
      })
    )
    let backup = {
      accounts: [
        testAccount({
          handle: '@me@mastodon.social',
          id: 'a1',
          url: 'https://mastodon.social/@me'
        }),
        testAccount({ handle: '@work@mastodon.social', id: 'a2' })
      ],
      categories: [],
      feeds: [testFeed({ accountId: 'a1', id: 'virtual' })],
      filters: [],
      posts: [
        testPost({ accountId: 'a2', feedId: null, id: 'p1' }),
        testPost({ feedId: 'virtual', id: 'p2' })
      ],
      settings: { preloadImages: 'always', theme: 'system' },
      subprotocol: SUBPROTOCOL
    }
    await waitLoading(syncedSettingsLoading)
    openWarnings.set(true)
    let page = openPage({ params: {}, route: 'import' })
    page.importFile(file('json', JSON.stringify(backup)))
    await waitLoading(busy)
    await setTimeout(100)
    equal(page.fileError.get(), false)
    // The old backup does not have newer settings
    equal(openWarnings.get(), true)
    equal(fastPostsMaxAge.get(), 604800)

    deepEqual(
      (await loadAccounts()).map(i => [i.id, i.handle]),
      [
        [signedIn, '@me@mastodon.social'],
        ['a2', '@work@mastodon.social']
      ]
    )
    deepEqual(
      (await loadFeeds()).map(i => [i.id, i.accountId]),
      [['virtual', signedIn]]
    )
    deepEqual(
      (await loadPosts()).map(i => [i.id, i.feedId, i.accountId]),
      [
        ['p1', null, 'a2'],
        ['p2', 'virtual', null]
      ]
    )
  })

  test('imports OPML from the app', async () => {
    let FEED2 = testFeed({ url: 'https://a.com/atom' })
    await addCategory(CATEGORY)
    await addFeed(FEED)
    await addFeed(FEED2)
    let feed3 = await addFeed(testFeed({ url: 'https://broken.com/' }))
    let feed4 = await addFeed(testFeed({ url: 'https://unknown.com/' }))

    let exportPage = openPage({
      params: {},
      route: 'export'
    })
    exportPage.exportOpml()
    await waitLoading(exportPage.exportingOpml)
    if (!exportedBlob) {
      throw new Error('Failed to export OPML')
    }
    await deleteFeed(FEED.id)
    await deleteFeed(FEED2.id)
    await deleteFeed(feed3)
    await deleteFeed(feed4)
    await deleteCategory(CATEGORY.id)

    let page = openPage({
      params: {},
      route: 'import'
    })
    expectRequest(FEED2.url).andRespond(200, '<feed></feed>')
    expectRequest('https://broken.com/').andRespond(404)
    expectRequest('https://unknown.com/').andRespond(200, '<html></html>')
    expectRequest(
      'https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile' +
        '?actor=unknown.com'
    ).andRespond(400)
    expectRequest(FEED.url).andRespond(200, '<rss></rss>')
    page.importFile(file('opml', await exportedBlob.text()))
    await waitLoading(busy)
    equal(page.fileError.get(), false)
    deepEqual(page.feedErrors.get(), [
      ['https://broken.com/', 'unloadable'],
      ['https://unknown.com/', 'unknown']
    ])
    equal(page.done.get(), 2)

    let categories = await loadCategories()
    deepEqual(
      categories.map(i => i.title),
      ['A']
    )
    deepEqual(
      (await loadFeeds()).map(i => ({
        categoryId: i.categoryId,
        loader: i.loader,
        title: i.title
      })),
      [
        { categoryId: categories[0]?.id, loader: 'rss', title: FEED.title },
        { categoryId: GENERAL_CATEGORY, loader: 'atom', title: FEED2.title }
      ]
    )
  })

  test('replaces the demo feeds', async () => {
    let DEMO_FEED = testFeed({ title: 'Demo', url: 'https://demo.com/feed' })
    await addCategory(CATEGORY)
    await addFeed(FEED)

    let exportPage = openPage({ params: {}, route: 'export' })
    exportPage.exportOpml()
    await waitLoading(exportPage.exportingOpml)
    if (!exportedBlob) {
      throw new Error('Failed to export OPML')
    }
    await deleteFeed(FEED.id)
    await deleteCategory(CATEGORY.id)
    await addFeed(DEMO_FEED)
    isDemo.set(true)

    let page = openPage({ params: {}, route: 'import' })
    expectRequest(FEED.url).andRespond(200, '<rss></rss>')
    page.importFile(file('opml', await exportedBlob.text()))
    await waitLoading(busy)

    equal(isDemo.get(), false)
    equal(page.done.get(), 1)
    deepEqual(
      (await loadFeeds()).map(i => i.title),
      [FEED.title]
    )
  })

  test('is ready for unknown files', async () => {
    let page = openPage({
      params: {},
      route: 'import'
    })
    page.importFile(file('txt', ''))
    await waitLoading(busy)
    equal(page.fileError.get(), 'unknownFormat')
    deepEqual(page.feedErrors.get(), [])
    equal(page.done.get(), false)
  })

  test('is ready for broken JSON', async () => {
    let page = openPage({
      params: {},
      route: 'import'
    })
    page.importFile(file('json', '{'))
    await waitLoading(busy)
    equal(page.fileError.get(), 'brokenFile')
    deepEqual(page.feedErrors.get(), [])
    equal(page.done.get(), false)
  })

  test('is ready for broken XML', async () => {
    let page = openPage({
      params: {},
      route: 'import'
    })
    page.importFile(file('opml', '<'))
    await waitLoading(busy)
    equal(page.fileError.get(), 'brokenFile')
    deepEqual(page.feedErrors.get(), [])
    equal(page.done.get(), false)
  })

  test('is ready for unknown XML', async () => {
    let page = openPage({
      params: {},
      route: 'import'
    })
    page.importFile(file('opml', '<html></html>'))
    await waitLoading(busy)
    equal(page.fileError.get(), 'brokenFile')
    deepEqual(page.feedErrors.get(), [])
    equal(page.done.get(), false)
  })

  test('is ready for OPML without feeds', async () => {
    let page = openPage({
      params: {},
      route: 'import'
    })
    let emptyOpml =
      '<?xml version="1.0" encoding="UTF-8"?>' +
      '<opml version="2.0"><body></body></opml>'
    page.importFile(file('opml', emptyOpml))
    await waitLoading(busy)
    equal(page.fileError.get(), 'noFeeds')
    deepEqual(page.feedErrors.get(), [])
    equal(page.done.get(), false)
  })

  test('tracks done count after state JSON import', async () => {
    let FEED2 = testFeed({ url: 'https://a.com/atom' })
    await addCategory(CATEGORY)
    await addFeed(FEED)
    await addFeed(FEED2)

    let exportPage = openPage({
      params: {},
      route: 'export'
    })
    exportPage.exportBackup()
    await waitLoading(exportPage.exportingBackup)
    if (!exportedBlob) {
      throw new Error('Failed to export state')
    }
    await deleteFeed(FEED.id)
    await deleteFeed(FEED2.id)
    await deleteCategory(CATEGORY.id)

    let page = openPage({
      params: {},
      route: 'import'
    })
    equal(page.done.get(), false)
    page.importFile(file('json', await exportedBlob.text()))
    await waitLoading(busy)
    equal(page.done.get(), 2)
  })

  test('tracks done count after OPML import', async () => {
    let FEED2 = testFeed({ url: 'https://a.com/atom' })
    await addCategory(CATEGORY)
    await addFeed(FEED)
    await addFeed(FEED2)

    let exportPage = openPage({
      params: {},
      route: 'export'
    })
    exportPage.exportOpml()
    await waitLoading(exportPage.exportingOpml)
    if (!exportedBlob) {
      throw new Error('Failed to export OPML')
    }
    await deleteFeed(FEED.id)
    await deleteFeed(FEED2.id)
    await deleteCategory(CATEGORY.id)

    let page = openPage({
      params: {},
      route: 'import'
    })
    equal(page.done.get(), false)
    expectRequest(FEED2.url).andRespond(200, '<feed></feed>')
    expectRequest(FEED.url).andRespond(200, '<rss></rss>')
    page.importFile(file('opml', await exportedBlob.text()))
    await waitLoading(busy)
    equal(page.done.get(), 2)
  })

  test('done count is zero for failed import', async () => {
    let page = openPage({
      params: {},
      route: 'import'
    })
    equal(page.done.get(), false)
    page.importFile(file('json', '{'))
    await waitLoading(busy)
    equal(page.done.get(), false)
    equal(page.fileError.get(), 'brokenFile')
  })

  test('done is set to zero when import succeeds with no feeds', async () => {
    let page = openPage({
      params: {},
      route: 'import'
    })
    equal(page.done.get(), false)
    let emptyJson = JSON.stringify({
      accounts: [],
      categories: [],
      feeds: [],
      filters: [],
      posts: [],
      settings: { preloadImages: 'always', theme: 'system' },
      subprotocol: SUBPROTOCOL
    })
    page.importFile(file('json', emptyJson))
    await waitLoading(busy)
    equal(page.done.get(), 0)
    equal(page.fileError.get(), false)
    deepEqual(page.feedErrors.get(), [])
  })

  test('imports backups with removed columns', async () => {
    let backup = {
      accounts: [],
      categories: [{ ...CATEGORY, fastReader: 'list', slowReader: null }],
      feeds: [{ ...testFeed({ id: 'old' }), slowReader: 'list' }],
      filters: [],
      posts: [],
      settings: { generalFastReader: 'list' },
      subprotocol: SUBPROTOCOL
    }
    await waitLoading(syncedSettingsLoading)
    let page = openPage({ params: {}, route: 'import' })
    page.importFile(file('json', JSON.stringify(backup)))
    await waitLoading(busy)
    await setTimeout(100)
    equal(page.fileError.get(), false)
    deepEqual(await loadCategories(), [{ ...CATEGORY, reader: null }])
    deepEqual(
      (await loadFeeds()).map(i => [i.id, i.reader]),
      [['old', null]]
    )
    equal(generalReader.get(), 'feed')
  })

  test('rejects backups from other versions', async () => {
    let page = openPage({
      params: {},
      route: 'import'
    })
    let backup = {
      accounts: [],
      categories: [],
      feeds: [{ ...FEED, title: 'Old' }],
      filters: [],
      posts: [],
      settings: { preloadImages: 'always', theme: 'system' }
    }

    page.importFile(file('json', JSON.stringify(backup)))
    await waitLoading(busy)
    equal(page.fileError.get(), 'oldBackup')
    equal(page.done.get(), false)

    page.importFile(
      file('json', JSON.stringify({ ...backup, subprotocol: SUBPROTOCOL - 1 }))
    )
    await waitLoading(busy)
    equal(page.fileError.get(), 'oldBackup')

    page.importFile(
      file('json', JSON.stringify({ ...backup, subprotocol: SUBPROTOCOL + 1 }))
    )
    await waitLoading(busy)
    equal(page.fileError.get(), 'newBackup')
    equal(page.done.get(), false)
    deepEqual(await loadFeeds(), [])
  })

  test('imports old feeds from backups without creation time', async () => {
    let page = openPage({ params: {}, route: 'import' })
    let backup = {
      accounts: [],
      categories: [],
      feeds: [{ ...FEED, createdAt: undefined }],
      filters: [],
      posts: [],
      settings: {},
      subprotocol: SUBPROTOCOL
    }
    page.importFile(file('json', JSON.stringify(backup)))
    await waitLoading(busy)
    deepEqual(
      (await loadFeeds()).map(i => i.createdAt),
      [null]
    )
  })

  test('prevents importing duplicate feeds from OPML', async () => {
    let FEED2 = testFeed({ url: 'https://a.com/atom' })
    await addCategory(CATEGORY)
    await addFeed(FEED)
    await addFeed(FEED2)

    let exportPage = openPage({
      params: {},
      route: 'export'
    })
    exportPage.exportOpml()
    await waitLoading(exportPage.exportingOpml)
    if (!exportedBlob) {
      throw new Error('Failed to export OPML')
    }

    let page = openPage({
      params: {},
      route: 'import'
    })
    page.importFile(file('opml', await exportedBlob.text()))
    await waitLoading(busy)
    equal(page.fileError.get(), false)
    deepEqual(page.feedErrors.get(), [
      [FEED2.url, 'exists'],
      [FEED.url, 'exists']
    ])
    equal(page.done.get(), 0)
  })

  test('imports OPML with special characters in titles and URLs', async () => {
    let url = 'https://example.com/feed?a=1&b=2'
    await addCategory({ id: 'c2', title: 'A & B' })
    await addFeed(
      testFeed({ categoryId: 'c2', title: 'Tom & <Jerry> "Show"', url })
    )

    let exportPage = openPage({
      params: {},
      route: 'export'
    })
    exportPage.exportOpml()
    await waitLoading(exportPage.exportingOpml)
    if (!exportedBlob) {
      throw new Error('Failed to export OPML')
    }
    await deleteFeed((await loadFeeds())[0]!.id)
    await deleteCategory('c2')

    let page = openPage({
      params: {},
      route: 'import'
    })
    expectRequest(url).andRespond(200, '<rss></rss>')
    page.importFile(file('opml', await exportedBlob.text()))
    await waitLoading(busy)
    equal(page.fileError.get(), false)
    equal(page.done.get(), 1)
    deepEqual(
      (await loadCategories()).map(i => i.title),
      ['A & B']
    )
    deepEqual(
      (await loadFeeds()).map(i => [i.title, i.url]),
      [['Tom & <Jerry> "Show"', url]]
    )
  })

  test('does not import the part of OPML parsed before the error', async () => {
    let page = openPage({
      params: {},
      route: 'import'
    })
    page.importFile(
      file(
        'opml',
        '<opml version="2.0"><body>' +
          `<outline text="F1" type="rss" xmlUrl="${FEED.url}" />` +
          '<parsererror>Broken</parsererror>' +
          '</body></opml>'
      )
    )
    await waitLoading(busy)
    equal(page.fileError.get(), 'brokenFile')
    equal(page.done.get(), false)
    deepEqual(await loadFeeds(), [])
  })

  test('reuses categories when the same OPML is imported twice', async () => {
    let opml =
      '<opml version="2.0"><body>' +
      '<outline text="A">' +
      `<outline text="F1" type="rss" xmlUrl="${FEED.url}" />` +
      '</outline></body></opml>'

    let page = openPage({
      params: {},
      route: 'import'
    })
    expectRequest(FEED.url).andRespond(200, '<rss></rss>')
    page.importFile(file('opml', opml))
    await waitLoading(busy)
    equal(page.done.get(), 1)
    deepEqual(
      (await loadCategories()).map(i => i.title),
      ['A']
    )

    page.importFile(file('opml', opml))
    await waitLoading(busy)
    equal(page.done.get(), 0)
    deepEqual(page.feedErrors.get(), [[FEED.url, 'exists']])
    deepEqual(
      (await loadCategories()).map(i => i.title),
      ['A']
    )
    equal((await loadFeeds()).length, 1)
  })

  test('does not add old posts from OPML feeds', async () => {
    let page = openPage({
      params: {},
      route: 'import'
    })
    expectRequest(FEED.url).andRespond(
      200,
      '<rss><channel><item><guid>1</guid><title>Old</title></item>' +
        '</channel></rss>',
      'application/rss+xml'
    )
    page.importFile(
      file(
        'opml',
        '<opml version="2.0"><body>' +
          `<outline text="F1" type="rss" xmlUrl="${FEED.url}" />` +
          '</body></opml>'
      )
    )
    await waitLoading(busy)
    equal(page.done.get(), 1)
    deepEqual(await loadPosts(), [])
    deepEqual(
      (await loadFeeds()).map(i => i.lastOriginId),
      ['1']
    )
  })

  test('finds the feed moved by a redirect', async () => {
    let opml =
      '<opml version="2.0"><body>' +
      `<outline text="F1" type="rss" xmlUrl="${FEED.url}" />` +
      '</body></opml>'
    setRequestMethod(() => {
      let response = new Response('<rss></rss>', {
        headers: { 'Content-Type': 'application/xml' },
        status: 200
      })
      Object.defineProperty(response, 'url', {
        value: 'https://example.com/rss'
      })
      return Promise.resolve(response)
    })

    let page = openPage({
      params: {},
      route: 'import'
    })
    page.importFile(file('opml', opml))
    await waitLoading(busy)
    equal(page.done.get(), 1)
    deepEqual(
      (await loadFeeds()).map(i => i.url),
      ['https://example.com/rss']
    )

    page.importFile(file('opml', opml))
    await waitLoading(busy)
    equal(page.done.get(), 0)
    deepEqual(page.feedErrors.get(), [[FEED.url, 'exists']])
    equal((await loadFeeds()).length, 1)
  })

  test('prevents importing duplicate feeds from state JSON', async () => {
    let FEED2 = testFeed({ url: 'https://a.com/atom' })
    await addCategory(CATEGORY)
    await addFeed(FEED)
    await addFeed(FEED2)

    let exportPage = openPage({
      params: {},
      route: 'export'
    })
    exportPage.exportBackup()
    await waitLoading(exportPage.exportingBackup)
    if (!exportedBlob) {
      throw new Error('Failed to export state')
    }

    let page = openPage({
      params: {},
      route: 'import'
    })
    page.importFile(file('json', await exportedBlob.text()))
    await waitLoading(busy)
    equal(page.fileError.get(), false)
    deepEqual(page.feedErrors.get(), [])
    equal(page.done.get(), 0)

    equal((await loadFeeds()).length, 2)
  })

  test('imports OPML with .xml extension', async () => {
    await addCategory(CATEGORY)
    await addFeed(FEED)

    let exportPage = openPage({
      params: {},
      route: 'export'
    })
    exportPage.exportOpml()
    await waitLoading(exportPage.exportingOpml)
    if (!exportedBlob) {
      throw new Error('Failed to export OPML')
    }
    await deleteFeed(FEED.id)

    let page = openPage({
      params: {},
      route: 'import'
    })
    expectRequest(FEED.url).andRespond(200, '<rss></rss>')
    let xmlFile = new File([await exportedBlob.text()], 'feeds.xml', {
      type: 'application/xml'
    })
    page.importFile(xmlFile)
    await waitLoading(busy)
    equal(page.fileError.get(), false)
    equal(page.done.get(), 1)

    deepEqual(
      (await loadFeeds()).map(i => ({
        loader: i.loader,
        title: i.title
      })),
      [{ loader: 'rss', title: FEED.title }]
    )
  })
  test('upgrades OPML feeds to HTTPS when it is available', async () => {
    let opml =
      '<opml version="2.0"><body>' +
      '<outline text="A" type="rss" xmlUrl="http://a.com/feed" />' +
      '<outline text="B" type="rss" xmlUrl="http://b.com/feed" />' +
      '<outline text="C" type="rss" xmlUrl="http://c.com/feed" />' +
      '</body></opml>'
    let page = openPage({
      params: {},
      route: 'import'
    })
    expectRequest('https://a.com/feed').andRespond(200, '<rss></rss>')
    expectRequest('https://b.com/feed').andRespond(404)
    expectRequest('http://b.com/feed').andRespond(200, '<rss></rss>')
    expectRequest('https://c.com/feed').andRespond(200, '<html></html>')
    expectRequest('http://c.com/feed').andRespond(200, '<rss></rss>')
    page.importFile(file('opml', opml))
    await waitLoading(busy)
    deepEqual(page.feedErrors.get(), [])
    deepEqual((await loadFeeds()).map(i => i.url).toSorted(), [
      'http://b.com/feed',
      'http://c.com/feed',
      'https://a.com/feed'
    ])
  })

  test('does not download the page of a social profile', async () => {
    let page = openPage({
      params: {},
      route: 'import'
    })
    expectRequest(
      'https://mastodon.social/api/v1/accounts/lookup?acct=jane'
    ).andRespond(404)
    page.importFile(
      file(
        'opml',
        '<opml version="2.0"><body>' +
          '<outline text="A" type="rss" xmlUrl="https://mastodon.social/@jane" />' +
          '</body></opml>'
      )
    )
    await waitLoading(busy)
    deepEqual(page.feedErrors.get(), [
      ['https://mastodon.social/@jane', 'unloadable']
    ])
  })
})
