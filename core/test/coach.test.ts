import { restoreAll, spyOn } from 'nanospy'
import { deepEqual, equal, notEqual, ok } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'

import {
  addAccount,
  addFeed,
  addFilter,
  changeFeed,
  COACH_FEED,
  COACH_URL,
  type CoachMessage,
  type CoachRows,
  commonMessages,
  createDownloadTask,
  currentTime,
  type FeedValue,
  getCoachRows,
  GENERAL_CATEGORY,
  getDeadFeed,
  hasCloud,
  HTTPStatusError,
  type LastRefresh,
  loaders,
  loadFeed,
  parseCoachData,
  parseCoachMessage,
  type ParsedPost,
  setCurrentTime,
  testAccount,
  testFeed
} from '../index.ts'
import { createCoachFeed } from '../loader/coach.ts'
import { DISLIKING, fillSuggestions } from './suggestions-data.ts'
import {
  cleanClient,
  getErrorText,
  setupNodeDom,
  startClient,
  waitFor
} from './utils.ts'

setupNodeDom()

function nowInSeconds(): number {
  return Math.round(currentTime() / 1000)
}

function ago(days: number): number {
  return nowInSeconds() - days * 86400
}

function addCoach(): Promise<void> {
  return createCoachFeed(GENERAL_CATEGORY)
}

async function loadCoachPosts(
  last?: LastRefresh,
  loaderData?: null | string
): Promise<ParsedPost[]> {
  let posts = loaders.coach.getPosts(
    createDownloadTask(),
    COACH_URL,
    undefined,
    last,
    loaderData
  )
  if (posts.get().isLoading) await posts.loading
  return posts.get().list
}

function toMessages(posts: ParsedPost[]): CoachMessage[] {
  return posts.map(post => parseCoachMessage(post.loaderData)!)
}

async function loadResults(
  message: CoachMessage,
  publishedAt = nowInSeconds()
): Promise<{ results: Record<string, string | undefined>; rows: CoachRows }> {
  let coach = getCoachRows({ loaderData: JSON.stringify(message), publishedAt })
  let unbind = coach.rows.listen(() => {})
  await waitFor(coach.rows, i => !('loading' in i) || !i.loading)
  let rows = coach.rows.get()
  unbind()
  let results: Record<string, string | undefined> = {}
  if ('groups' in rows) {
    for (let [, list] of rows.groups) {
      for (let row of list) results[row.id] = row.result
    }
  }
  return { results, rows }
}

describe('coach', () => {
  beforeEach(() => {
    startClient()
  })

  afterEach(async () => {
    restoreAll()
    setCurrentTime(Date.now())
    await cleanClient()
  })

  test('creates messages', async () => {
    await addCoach()
    await fillSuggestions(DISLIKING, { fast: 8, slow: 6 })
    await addFeed(
      testFeed({ id: 'old', lastPublishedAt: ago(400), title: 'Old' })
    )
    let posts = await loadCoachPosts()

    let date = new Date(nowInSeconds() * 1000).toLocaleDateString('en', {
      dateStyle: 'long'
    })
    deepEqual(posts.map(i => i.title!.replace(/\s/g, ' ')).toSorted(), [
      `Broken and silent feeds on ${date}`,
      `Suggested changes to your feeds on ${date}`
    ])
    deepEqual(
      toMessages(posts).toSorted((a, b) => (a.type < b.type ? -1 : 1)),
      [
        {
          feeds: [{ id: 'old', reason: 'year', title: 'Old' }],
          more: 0,
          type: 'deadFeeds'
        },
        {
          feeds: [
            { action: 'unfollow', id: 'hated', title: 'hated' },
            { action: 'filter', id: 'mixed', title: 'mixed' },
            { action: 'filter', id: 'weak-mixed', title: 'weak-mixed' }
          ],
          type: 'suggestions'
        }
      ]
    )
  })

  test('creates coach feed once', async () => {
    await createCoachFeed(GENERAL_CATEGORY)
    await changeFeed(COACH_FEED, { title: 'My coach' })
    await createCoachFeed('other')
    let feed = await loadFeed(COACH_FEED)
    deepEqual(
      {
        categoryId: feed?.categoryId,
        loader: feed?.loader,
        title: feed?.title
      },
      { categoryId: GENERAL_CATEGORY, loader: 'coach', title: 'My coach' }
    )
  })

  test('creates messages in 30 days after the last one', async () => {
    await addFeed(testFeed({ lastPublishedAt: ago(400) }))
    equal((await loadCoachPosts({ lastPublishedAt: ago(29) })).length, 0)
    equal((await loadCoachPosts({ lastPublishedAt: ago(31) })).length, 1)
  })

  test('checks again in a day without advice', async () => {
    await addCoach()
    await addFeed(testFeed())
    let start = ago(29)
    deepEqual(await loadCoachPosts(), [])
    let { lastPublishedAt } = (await loadFeed(COACH_FEED))!
    ok(lastPublishedAt! >= start && lastPublishedAt! <= ago(29))

    await addFeed(testFeed({ lastPublishedAt: ago(400) }))
    deepEqual(await loadCoachPosts({ lastPublishedAt }), [])
    equal((await loadCoachPosts({ lastPublishedAt: ago(30) })).length, 1)
  })

  test('does not create muted messages', async () => {
    await addCoach()
    await fillSuggestions(DISLIKING, { fast: 8, slow: 6 })
    await addFeed(testFeed({ lastPublishedAt: ago(400) }))
    let posts = await loadCoachPosts(
      undefined,
      JSON.stringify({ muted: ['suggestions'] })
    )
    deepEqual(
      toMessages(posts).map(i => i.type),
      ['deadFeeds']
    )
    posts = await loadCoachPosts(
      undefined,
      JSON.stringify({ muted: ['deadFeeds', 'suggestions'] })
    )
    deepEqual(posts, [])
  })

  test('warns local user about local data once', async () => {
    await addCoach()
    setCurrentTime(currentTime() + 13 * 86400_000)
    deepEqual(await loadCoachPosts({ lastPublishedAt: ago(1) }), [])

    setCurrentTime(currentTime() + 86400_000)
    let posts = await loadCoachPosts(
      { lastPublishedAt: ago(1) },
      (await loadFeed(COACH_FEED))!.loaderData
    )
    deepEqual(
      posts.map(i => i.title!.replace(/\s/g, ' ')),
      ['Back up your app state']
    )
    deepEqual(toMessages(posts), [{ type: 'localData' }])
    deepEqual((await loadResults({ type: 'localData' })).rows, {
      type: 'localData'
    })

    let { loaderData } = (await loadFeed(COACH_FEED))!
    deepEqual(parseCoachData(loaderData).localDataSent, true)
    deepEqual(await loadCoachPosts({ lastPublishedAt: ago(1) }, loaderData), [])
  })

  test('does not warn cloud user about local data', async () => {
    await addCoach()
    hasCloud.set(true)
    setCurrentTime(currentTime() + 15 * 86400_000)
    deepEqual(await loadCoachPosts({ lastPublishedAt: ago(1) }), [])
  })

  test('lists dead feeds in the order of the page', async () => {
    let feeds: FeedValue[] = [
      testFeed({ id: 'year', lastPublishedAt: ago(400) }),
      testFeed({ id: 'two', lastPublishedAt: ago(800) }),
      testFeed({ id: 'older', lastPublishedAt: ago(900) }),
      testFeed({
        id: 'missing',
        loaderData: JSON.stringify({ failedSince: ago(10), missing: true })
      }),
      testFeed({ id: 'kept', keptAt: ago(10), lastPublishedAt: ago(800) }),
      testFeed({ id: 'old-kept', keptAt: ago(200), lastPublishedAt: ago(850) }),
      ...Array.from({ length: 6 }, (_, i) => {
        return testFeed({ id: `more${i}`, lastPublishedAt: ago(500 + i) })
      })
    ]
    await addCoach()
    await addFeed(feeds)
    let [message] = toMessages(await loadCoachPosts())
    if (message?.type !== 'deadFeeds') throw new Error('No dead feeds')
    deepEqual(
      message.feeds.map(i => `${i.reason} ${i.id}`),
      [
        'missing missing',
        'twoYears older',
        'twoYears old-kept',
        'twoYears two',
        'year more5',
        'year more4',
        'year more3',
        'year more2',
        'year more1',
        'year more0'
      ]
    )
    equal(message.more, 1)
  })

  test('does not mark coach feed as dead', () => {
    let feed = testFeed({ id: COACH_FEED, lastPublishedAt: ago(800) })
    equal(getDeadFeed(feed, nowInSeconds()), undefined)
  })

  test('shows result of the decision in the row', async () => {
    await addFeed([
      testFeed({ id: 'unfollow', reading: 'fast', title: 'A' }),
      testFeed({ id: 'kept', reading: 'fast', title: 'B' }),
      testFeed({ id: 'filter', reading: 'fast', title: 'C' }),
      testFeed({ id: 'old-filter', reading: 'fast', title: 'D' }),
      testFeed({ id: 'useful', reading: 'fast', title: 'E' }),
      testFeed({ id: 'fun', reading: 'slow', title: 'F' })
    ])
    await addFilter({ action: 'delete', feedId: 'old-filter', query: 'a' })
    setCurrentTime(currentTime() + 10_000)
    let published = nowInSeconds()
    let message: CoachMessage = {
      feeds: [
        { action: 'unfollow', id: 'unfollow', title: 'Old A' },
        { action: 'unfollow', id: 'kept', title: 'Old B' },
        { action: 'unfollow', id: 'deleted', title: 'Deleted' },
        { action: 'filter', id: 'filter', title: 'Old C' },
        { action: 'filter', id: 'old-filter', title: 'Old D' },
        { action: 'toUseful', id: 'useful', title: 'Old E' },
        { action: 'toFun', id: 'fun', title: 'Old F' }
      ],
      type: 'suggestions'
    }

    let { results, rows } = await loadResults(message, published)
    deepEqual(results, {
      'deleted': 'Unfollowed',
      'filter': undefined,
      'fun': undefined,
      'kept': undefined,
      'old-filter': undefined,
      'unfollow': undefined,
      'useful': undefined
    })
    if (rows.type !== 'suggestions') throw new Error('Wrong type')
    deepEqual(
      rows.groups.map(([action, list]) => [action, list.map(i => i.title)]),
      [
        ['unfollow', ['A', 'B', 'Deleted']],
        ['filter', ['C', 'D']],
        ['toUseful', ['E']],
        ['toFun', ['F']]
      ]
    )

    let coach = getCoachRows({
      loaderData: JSON.stringify(message),
      publishedAt: published
    })
    let unbind = coach.rows.listen(() => {})
    await waitFor(coach.rows, i => 'loading' in i && !i.loading)
    await coach.keep('kept')
    await coach.move('fun')
    await coach.move('useful')
    await coach.unfollow('unfollow')
    unbind()
    await addFilter({ action: 'delete', feedId: 'filter', query: 'b' })

    deepEqual((await loadResults(message, published)).results, {
      'deleted': 'Unfollowed',
      'filter': 'Filter added',
      'fun': 'Moved',
      'kept': 'Kept',
      'old-filter': undefined,
      'unfollow': 'Unfollowed',
      'useful': 'Moved'
    })

    await changeFeed('fun', { reading: 'slow' })
    equal((await loadResults(message, published)).results.fun, undefined)
  })

  test('keeps dead feed', async () => {
    await addFeed(testFeed({ id: 'dead', lastPublishedAt: ago(400) }))
    let message: CoachMessage = {
      feeds: [{ id: 'dead', reason: 'year', title: 'Dead' }],
      more: 3,
      type: 'deadFeeds'
    }
    let published = nowInSeconds()
    let coach = getCoachRows({
      loaderData: JSON.stringify(message),
      publishedAt: published
    })
    await coach.keep('dead')
    let { results, rows } = await loadResults(message, published)
    deepEqual(results, { dead: 'Kept' })
    equal(rows.type === 'deadFeeds' && rows.more, 3)
  })

  test('keeps feed on unfollow error', async () => {
    let account = loaders.mastodon.account!
    let url = 'https://mastodon.social/@jane'
    let accountId = await addAccount(testAccount())
    await addFeed(testFeed({ accountId, id: 'jane', loader: 'mastodon', url }))
    spyOn(account, 'unfollow', () => {
      return Promise.reject(new HTTPStatusError(500, url, '', new Headers()))
    })
    let coach = getCoachRows({
      loaderData: JSON.stringify({
        feeds: [{ action: 'unfollow', id: 'jane', title: 'Jane' }],
        type: 'suggestions'
      }),
      publishedAt: nowInSeconds()
    })
    let unbind = coach.rows.listen(() => {})
    await waitFor(coach.rows, i => 'loading' in i && !i.loading)
    await coach.unfollow('jane')
    unbind()
    equal(getErrorText(coach.error), commonMessages.get().error5xx)
    equal(coach.busy.get(), undefined)
    notEqual(await loadFeed('jane'), undefined)
  })

  test('ignores broken data', async () => {
    let empty = { localDataSent: false, muted: [] }
    deepEqual(parseCoachData(null), empty)
    deepEqual(parseCoachData('{'), empty)
    deepEqual(parseCoachData('[]'), empty)
    deepEqual(parseCoachData('{"muted":["suggestions","unknown"]}'), {
      localDataSent: false,
      muted: ['suggestions']
    })
    deepEqual(parseCoachData('{"muted":1,"localDataSent":1}'), empty)

    equal(parseCoachMessage(undefined), undefined)
    equal(parseCoachMessage('{'), undefined)
    equal(parseCoachMessage('{"type":"suggestions"}'), undefined)
    equal(parseCoachMessage('{"type":"news","feeds":[]}'), undefined)
    equal(parseCoachMessage('{"type":"deadFeeds","feeds":[]}'), undefined)
    equal(
      parseCoachMessage(
        '{"type":"deadFeeds","more":0,"feeds":[{"id":"1","title":"A"}]}'
      ),
      undefined
    )
    equal(
      parseCoachMessage(
        '{"type":"suggestions","feeds":[{"id":"1","action":"x","title":"A"}]}'
      ),
      undefined
    )
    equal(
      parseCoachMessage(
        '{"type":"suggestions","feeds":[{"id":1,"action":"toFun","title":"A"}]}'
      ),
      undefined
    )

    let { rows } = await loadResults({
      type: 'news'
    } as unknown as CoachMessage)
    deepEqual(rows, { type: 'unsupported' })
  })
})
