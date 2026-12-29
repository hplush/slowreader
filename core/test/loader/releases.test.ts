import { deepEqual, equal, match } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'

import {
  addFeed,
  changeFeed,
  createDownloadTask,
  createTextResponse,
  loaders,
  loadFeed,
  locale,
  RELEASES_FEED,
  testFeed
} from '../../index.ts'
import {
  checkAndRemoveRequestMock,
  cleanClient,
  expectNotMine,
  expectRequest,
  loadedPostsValue,
  mockRequest,
  setTestTranslation,
  setupNodeDom,
  startClient,
  waitUntil
} from '../utils.ts'

setupNodeDom()

const RU_FEED = 'https://slowreader.app/ru/releases.atom'

function atom(): string {
  return `<?xml version="1.0" encoding="utf-8"?>
    <feed xmlns="http://www.w3.org/2005/Atom">
      <title>From the site</title>
      <icon>https://slowreader.app/icon.png</icon>
      <entry>
        <title>0.1</title>
        <id>https://slowreader.app/releases/0.1</id>
        <link href="https://slowreader.app/releases/0.1" />
        <updated>2026-01-01T00:00:00Z</updated>
      </entry>
    </feed>`
}

function expectFeed(url: string): void {
  expectRequest(url).andRespond(200, atom(), 'application/atom+xml')
}

function expectIcon(): void {
  expectRequest('https://slowreader.app/icon.png').andRespond(
    200,
    'IMAGE',
    'image/png'
  )
}

describe('releases loader', () => {
  beforeEach(() => {
    startClient()
    mockRequest()
  })

  afterEach(async () => {
    locale.set('en')
    checkAndRemoveRequestMock()
    await cleanClient()
  })

  test('is found only by its URL', async () => {
    let task = createDownloadTask()
    let response = createTextResponse(atom())
    equal(
      loaders.releases.isMineUrl(task, new URL('https://example.com/')),
      false
    )
    await expectNotMine(loaders.releases, response)
    deepEqual(loaders.releases.getMineLinksFromText(response), [])
    deepEqual(loaders.releases.getSuggestedLinksFromText(response), [])

    deepEqual(await loaders.releases.isMineUrl(task, new URL(RELEASES_FEED)), {
      title: 'Slow Reader releases',
      url: RELEASES_FEED
    })
  })

  test('uses the feed of the current language', async t => {
    let task = createDownloadTask()
    equal(loaders.releases.getOpmlUrl!(RELEASES_FEED), RELEASES_FEED)
    await setTestTranslation(t, { add: { releasesTitle: 'Версии' } })
    equal(loaders.releases.getOpmlUrl!(RELEASES_FEED), RU_FEED)

    expectFeed(RU_FEED)
    expectIcon()
    let data = await loaders.releases.loadFeedData(task, RELEASES_FEED)
    equal(data?.title, 'Версии')
    equal(data?.url, RELEASES_FEED)

    expectFeed(RU_FEED)
    deepEqual(
      await loadedPostsValue(loaders.releases.getPosts(task, RELEASES_FEED)),
      {
        error: undefined,
        hasNext: false,
        isLoading: false,
        list: [
          {
            full: undefined,
            intro: undefined,
            media: undefined,
            originId: 'https://slowreader.app/releases/0.1',
            publishedAt: 1767225600,
            title: '0.1',
            updatedAt: undefined,
            url: 'https://slowreader.app/releases/0.1'
          }
        ],
        unchanged: false
      }
    )

    expectFeed(RU_FEED)
    let source = await loaders.releases.getPostSource(
      testFeed({ url: RELEASES_FEED }),
      'https://slowreader.app/releases/0.1'
    )
    match(String(source), /<title>0\.1<\/title>/)

    let id = await addFeed(
      testFeed({
        loader: 'releases',
        originTitle: 'Версии',
        title: 'Версии',
        url: RELEASES_FEED
      })
    )
    expectFeed(RELEASES_FEED)
    expectIcon()
    locale.set('en')
    await waitUntil(
      async () => (await loadFeed(id))?.title === 'Slow Reader releases'
    )

    await changeFeed(id, { title: 'My' })
    expectFeed(RU_FEED)
    expectIcon()
    locale.set('ru')
    await waitUntil(async () => (await loadFeed(id))?.originTitle === 'Версии')
    equal((await loadFeed(id))?.title, 'My')
  })
})
