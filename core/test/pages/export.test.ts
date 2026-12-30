import { SUBPROTOCOL } from '@slowreader/api'
import { deepEqual, equal } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  addAccount,
  addCategory,
  addFeed,
  COACH_FEED,
  addFilter,
  addPost,
  GENERAL_CATEGORY,
  getTables,
  seenBuffer,
  setPostReaction,
  testAccount,
  testFeed,
  testPost,
  trackInterest,
  trackSeen,
  waitLoading
} from '../../index.ts'
import { cleanClient, startClient, openPage, waitUntil } from '../utils.ts'

describe('export page', () => {
  let saved: { content: Blob; filename: string } | undefined

  beforeEach(() => {
    saved = undefined
    startClient({
      saveFile(filename, content) {
        saved = { content, filename }
      }
    })
  })

  afterEach(async () => {
    await cleanClient()
  })

  test('export OPML', async () => {
    let idA = await addCategory({ title: 'A' })
    let idB = await addCategory({ title: 'B' })
    await addFeed(testFeed({ categoryId: idA, title: '1' }))
    await addFeed(testFeed({ categoryId: idA, title: '2' }))
    await addFeed(testFeed({ categoryId: idB, title: '3' }))
    await addFeed(testFeed({ categoryId: GENERAL_CATEGORY, title: '4' }))
    await addFeed(
      testFeed({ categoryId: idA, id: COACH_FEED, loader: 'coach', title: '0' })
    )
    await addFeed(
      testFeed({
        categoryId: idB,
        loader: 'mastodon',
        title: '5',
        url: 'https://mastodon.social/@a'
      })
    )
    await addFeed(
      testFeed({
        categoryId: idB,
        loader: 'bluesky',
        title: '6',
        url: 'https://bsky.app/profile/b.bsky.social'
      })
    )
    await addFeed(
      testFeed({
        categoryId: idB,
        loader: 'telegram',
        title: '7',
        url: 'https://t.me/c'
      })
    )

    let page = openPage({
      params: {},
      route: 'export'
    })

    page.exportOpml()
    equal(page.exportingOpml.get(), true)
    equal(page.exportingBackup.get(), false)

    await waitLoading(page.exportingOpml)
    let filename = saved?.filename ?? ''
    equal(filename.startsWith('slowreader-rss-feeds-'), true)
    equal(filename.endsWith('.opml'), true)
    let xml = await saved!.content.text()
    equal(
      xml.replace(/ {4}<dateCreated>[^<]*<\/dateCreated>\n/, ''),
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<opml version="2.0">\n' +
        '  <head>\n' +
        '    <title>SlowReader Feeds</title>\n' +
        '  </head>\n' +
        '  <body>\n' +
        '    <outline text="4" type="rss" xmlUrl="http://example.com/4" />\n' +
        '    <outline text="A">\n' +
        '      <outline text="1" type="rss" xmlUrl="http://example.com/1" />\n' +
        '      <outline text="2" type="rss" xmlUrl="http://example.com/2" />\n' +
        '    </outline>\n' +
        '    <outline text="B">\n' +
        '      <outline text="3" type="rss" xmlUrl="http://example.com/3" />\n' +
        '      <outline text="5" type="rss" ' +
        'xmlUrl="https://mastodon.social/@a.rss" />\n' +
        '      <outline text="6" type="rss" ' +
        'xmlUrl="https://bsky.app/profile/b.bsky.social/rss" />\n' +
        '    </outline>\n' +
        '  </body>\n' +
        '</opml>\n'
    )
  })

  test('export state JSON', async () => {
    let category = await addCategory({ title: 'A' })
    let account = testAccount({ categoryId: category })
    await addAccount(account)
    let feed = await addFeed(
      testFeed({ categoryId: category, createdAt: 1000, title: '1' })
    )
    let filter = await addFilter({
      action: 'slow',
      feedId: feed,
      query: 'include(text)'
    })
    let post = await addPost(testPost({ feedId: feed }))
    await addPost(testPost({ expiresAt: 9999999999, feedId: feed }))
    await setPostReaction(
      { feedId: feed, id: post, url: 'http://a.com/1' },
      'dislike'
    )
    trackInterest({ feedId: feed, id: 'opened' }, 'open')
    await waitUntil(async () => {
      return (await getTables().reactions.load()).length === 2
    })
    trackSeen(feed, 2)

    let page = openPage({
      params: {},
      route: 'export'
    })

    page.exportBackup()
    equal(page.exportingOpml.get(), false)
    equal(page.exportingBackup.get(), true)

    await waitLoading(page.exportingBackup)
    let filename = saved?.filename ?? ''
    equal(filename.startsWith('slowreader-'), true)
    equal(filename.endsWith('.json'), true)
    let json = JSON.parse(await saved!.content.text())
    json.reactions.sort((a: { id: string }, b: { id: string }) => {
      return a.id.localeCompare(b.id)
    })
    equal(typeof json.filters[0].changedAt, 'number')
    deepEqual(json, {
      accounts: [account],
      categories: [
        {
          id: category,
          reader: null,
          title: 'A'
        }
      ],
      feeds: [
        {
          accountId: null,
          avatar: null,
          categoryId: category,
          createdAt: 1000,
          extract: null,
          frequency: null,
          id: feed,
          keptAt: null,
          lastOriginId: null,
          lastPublishedAt: null,
          loader: 'rss',
          loaderData: null,
          originTitle: null,
          protected: null,
          reading: 'fast',
          refreshedAt: null,
          reader: null,
          title: '1',
          url: 'http://example.com/9'
        }
      ],
      filters: [
        {
          action: 'slow',
          changedAt: json.filters[0].changedAt,
          feedId: feed,
          id: filter,
          priority: 100,
          query: 'include(text)'
        }
      ],
      posts: [
        {
          accountId: null,
          author: null,
          expiresAt: null,
          feedId: feed,
          full: null,
          id: post,
          intro: 'Post 1',
          lang: null,
          later: null,
          loaderData: null,
          media: null,
          mediaSizes: null,
          merged: false,
          originId: 'test-1',
          paid: null,
          poll: null,
          preview: null,
          publishedAt: 1000,
          quoted: null,
          read: 0,
          readAt: null,
          reading: 'fast',
          replied: null,
          repostedBy: null,
          signals: null,
          sortedAt: 1000,
          story: null,
          threadId: null,
          title: null,
          unsupported: null,
          updatedAt: null,
          url: 'http://example.com/1',
          warning: null
        }
      ],
      reactions: [
        {
          at: json.reactions[0].at,
          feedId: feed,
          id: 'opened',
          type: 'open',
          url: null
        },
        {
          at: json.reactions[1].at,
          feedId: feed,
          id: post,
          type: 'dislike',
          url: 'http://a.com/1'
        }
      ],
      samples: [{ id: post, post: { intro: 'Post 1' } }],
      settings: {
        customPostFont: '',
        disableHaptics: false,
        disableHotkeyHints: false,
        fastPostsMaxAge: 604800,
        floatingMenu: true,
        generalReader: 'feed',
        markReadOn: 'open',
        newFeedPosts: 10,
        nightLock: { enabled: false, from: 23, to: 4 },
        openWarnings: false,
        postFont: 'default',
        postLineHeight: 'normal',
        remindUseful: true,
        removeTrackers: true,
        showReadFeeds: false,
        showSensitiveMedia: false,
        showUsageBalance: false,
        textSize: 100,
        theme: 'system',
        trackUsage: true,
        useQuietCursor: false,
        useReducedMotion: false
      },
      subprotocol: SUBPROTOCOL,
      views: [
        {
          day: Math.floor(Date.now() / 86_400_000),
          days: [{ count: 2, day: Math.floor(Date.now() / 86_400_000) }],
          feedId: feed,
          id: `${seenBuffer.get()!.device}:${feed}`
        }
      ]
    })
  })

  test('exports big state by blob parts', async () => {
    let feed = await addFeed(testFeed({ title: '1' }))
    await addPost(
      Array.from({ length: 120 }, () =>
        testPost({ feedId: feed, full: 'a'.repeat(1000) })
      )
    )

    let page = openPage({
      params: {},
      route: 'export'
    })

    page.exportBackup()
    await waitLoading(page.exportingBackup)
    let json = JSON.parse(await saved!.content.text()) as { posts: unknown[] }
    equal(json.posts.length, 120)
  })

  test('cancels export', async () => {
    let category = await addCategory({ title: 'A' })
    let feed = await addFeed(testFeed({ categoryId: category, title: '1' }))
    await addPost(testPost({ feedId: feed }))

    let page = openPage({
      params: {},
      route: 'export'
    })

    page.exportOpml()
    page.exportBackup()

    equal(page.exportingOpml.get(), true)
    equal(page.exportingBackup.get(), true)

    openPage({
      params: {},
      route: 'welcome'
    })
    await setTimeout(10)
    equal(saved, undefined)
  })
})
