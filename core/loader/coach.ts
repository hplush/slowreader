import { atom, computed, type ReadableAtom } from 'nanostores'

import { getAccounts, unfollowFeed } from '../account.ts'
import { type DeadFeed, loadDeadFeeds } from '../dead-feeds.ts'
import {
  changeFeed,
  type FeedValue,
  getFeedReading,
  getFeedsByIds,
  loadFeed
} from '../feed.ts'
import { i18nFormat } from '../format.ts'
import { nowInSeconds } from '../lib/date.ts'
import { coachMessages } from '../messages/index.ts'
import type { ParsedPost, ReaderPost } from '../post.ts'
import { createPostsList } from '../posts-list.ts'
import { GENERAL_CATEGORY, getDatabase, getTables } from '../schema.ts'
import { hasCloud } from '../settings.ts'
import {
  findSuggestions,
  KEEP_PERIOD,
  keepFeed,
  type SuggestionAction
} from '../suggestions.ts'
import { isObject, type LastRefresh, type Loader } from './common.ts'
import { loaders } from './index.ts'

/**
 * Fixed ID, so two devices, which create the feed, write a single row.
 */
export const COACH_FEED = '__coach'
const COACH_TITLE = 'Slow Reader Coach'

export const COACH_URL = 'slowreader:coach'

/**
 * Snapshot of the advice on the day of the message. `title` shows the row
 * of the unfollowed feed.
 */
export type CoachMessage =
  | {
      feeds: { id: string; reason: DeadFeed['type']; title: string }[]
      more: number
      type: 'deadFeeds'
    }
  | {
      feeds: { action: SuggestionAction; id: string; title: string }[]
      type: 'suggestions'
    }
  | { type: 'localData' }

export type CoachKind = CoachMessage['type']

export interface CoachData {
  localDataSent: boolean
  muted: CoachKind[]
}

const KINDS: readonly CoachKind[] = ['deadFeeds', 'suggestions']
const REASONS: readonly DeadFeed['type'][] = ['missing', 'twoYears', 'year']
const ACTIONS: readonly SuggestionAction[] = [
  'filter',
  'toFun',
  'toUseful',
  'unfollow'
]

/**
 * Feed, which the app writes by itself. Refresh saves its messages.
 */
export const coach: Loader = {
  detectFeedInPage() {
    return false
  },
  getMineLinksFromText() {
    return []
  },
  getPosts(task, url, text, last, loaderData) {
    return createPostsList(async () => [
      await getCoachMessages(last, loaderData),
      undefined
    ])
  },
  getPostSource() {
    return Promise.resolve(undefined)
  },
  getRssUrl() {
    return undefined
  },

  getSuggestedLinksFromText() {
    return []
  },
  isMineUrl() {
    return false
  },
  loadFeedData() {
    return Promise.resolve(undefined)
  }
}

function parseJson(data: null | string | undefined): unknown {
  if (!data) return undefined
  try {
    return JSON.parse(data)
  } catch {
    return undefined
  }
}

export function parseCoachData(data: null | string | undefined): CoachData {
  let parsed = parseJson(data)
  if (!isObject(parsed)) return { localDataSent: false, muted: [] }
  return {
    localDataSent: parsed.localDataSent === true,
    muted: Array.isArray(parsed.muted)
      ? KINDS.filter(kind => (parsed.muted as unknown[]).includes(kind))
      : []
  }
}

function isCoachFeed(
  row: unknown,
  key: 'action' | 'reason',
  values: readonly string[]
): boolean {
  return (
    isObject(row) &&
    typeof row.id === 'string' &&
    typeof row.title === 'string' &&
    typeof row[key] === 'string' &&
    values.includes(row[key])
  )
}

/**
 * `undefined` for a message from a newer version of the app.
 */
export function parseCoachMessage(
  data: null | string | undefined
): CoachMessage | undefined {
  let parsed = parseJson(data)
  if (!isObject(parsed)) return undefined
  if (parsed.type === 'localData') return { type: 'localData' }
  if (!Array.isArray(parsed.feeds)) return undefined
  let { feeds } = parsed
  if (
    parsed.type === 'deadFeeds' &&
    typeof parsed.more === 'number' &&
    feeds.every(row => isCoachFeed(row, 'reason', REASONS))
  ) {
    return parsed as CoachMessage
  }
  if (
    parsed.type === 'suggestions' &&
    feeds.every(row => isCoachFeed(row, 'action', ACTIONS))
  ) {
    return parsed as CoachMessage
  }
  return undefined
}

/**
 * Creates the coach feed, if it is missing.
 */
export async function createCoachFeed(
  categoryId = GENERAL_CATEGORY
): Promise<void> {
  if (await loadFeed(COACH_FEED)) return
  await getTables().feeds.create({
    categoryId,
    createdAt: nowInSeconds(),
    id: COACH_FEED,
    loader: 'coach',
    loaderData: JSON.stringify({ muted: [] }),
    originTitle: COACH_TITLE,
    reading: 'slow',
    title: COACH_TITLE,
    url: COACH_URL
  })
}

async function findDeadFeeds(now: number): Promise<CoachMessage | undefined> {
  let rows = await loadDeadFeeds(now, now - KEEP_PERIOD, 10)
  if (rows.length === 0) return undefined
  return {
    feeds: rows.map(({ id, reason, title }) => ({ id, reason, title })),
    more: rows[0]!.total - rows.length,
    type: 'deadFeeds'
  }
}

async function findAdvice(): Promise<CoachMessage | undefined> {
  let list = await findSuggestions()
  if (list.length === 0) return undefined
  let feeds = await getTables().feeds.load`
    WHERE "id" IN (
      SELECT "value" FROM json_each(${JSON.stringify(list.map(i => i.id))})
    )
  `
  let titles = new Map(feeds.map(feed => [feed.id, feed.title]))
  let advice = list.flatMap(({ action, id }) => {
    let title = titles.get(id)
    return title ? [{ action, id, title }] : []
  })
  if (advice.length === 0) return undefined
  return { feeds: advice, type: 'suggestions' }
}

async function localDataWarningDue(
  now: number,
  data: CoachData
): Promise<boolean> {
  if (hasCloud.get() || data.localDataSent) return false
  let feed = await loadFeed(COACH_FEED)
  return !!feed?.createdAt && now - feed.createdAt >= 14 * 86400
}

/**
 * Messages about dead feeds and suggestions, once in 30 days after
 * the last message.
 */
async function getCoachMessages(
  last: LastRefresh | undefined,
  loaderData: null | string | undefined
): Promise<ParsedPost[]> {
  let now = nowInSeconds()
  let data = parseCoachData(loaderData)
  let messages: CoachMessage[] = []
  if (await localDataWarningDue(now, data)) {
    messages.push({ type: 'localData' })
    await changeFeed(COACH_FEED, {
      loaderData: JSON.stringify({ ...data, localDataSent: true })
    })
  }
  let adviceDue =
    !last?.lastPublishedAt || now - last.lastPublishedAt >= 30 * 86400
  if (adviceDue && !data.muted.includes('deadFeeds')) {
    let dead = await findDeadFeeds(now)
    if (dead) messages.push(dead)
  }
  if (adviceDue && !data.muted.includes('suggestions')) {
    let advice = await findAdvice()
    if (advice) messages.push(advice)
  }
  if (messages.length === 0) {
    if (adviceDue) {
      // Like a hidden message, so the queries will wait for the next day
      await changeFeed(COACH_FEED, { lastPublishedAt: now - 29 * 86400 })
    }
    return []
  }

  let day = Math.floor(now / 86400)
  let date = i18nFormat.get().time(new Date(now * 1000), { dateStyle: 'long' })
  let titles = {
    deadFeeds: coachMessages.get().deadFeedsTitle({ date }),
    localData: coachMessages.get().localDataTitle,
    suggestions: coachMessages.get().suggestionsTitle({ date })
  }
  return messages.map(message => ({
    loaderData: JSON.stringify(message),
    originId: `${message.type} ${day}`,
    publishedAt: now,
    title: titles[message.type]
  }))
}

export type CoachRow = {
  /**
   * `undefined` for the unfollowed feed.
   */
  feed: FeedValue | undefined
  finalUnfollow: boolean
  id: string
  /**
   * Text of the user’s decision, `undefined` while the row waits for it.
   */
  result: string | undefined
  title: string
}

export type CoachRows =
  | {
      groups: [DeadFeed['type'], CoachRow[]][]
      loading: boolean
      more: number
      type: 'deadFeeds'
    }
  | {
      groups: [SuggestionAction, CoachRow[]][]
      loading: boolean
      type: 'suggestions'
    }
  | { type: 'localData' }
  | { type: 'unsupported' }

function groupRows<Item, Key extends string>(
  list: Item[],
  getKey: (item: Item) => Key,
  toRow: (item: Item) => CoachRow
): [Key, CoachRow[]][] {
  let groups: [Key, CoachRow[]][] = []
  for (let item of list) {
    let key = getKey(item)
    let last = groups.at(-1)
    if (last?.[0] === key) {
      last[1].push(toRow(item))
    } else {
      groups.push([key, [toRow(item)]])
    }
  }
  return groups
}

/**
 * Rows of the coach message with the state computed from the current data,
 * so the row shows the same result right after the press and a week later.
 */
export function getCoachRows(
  post: Pick<ReaderPost, 'loaderData' | 'publishedAt'>
): {
  busy: ReadableAtom<string | undefined>
  error: ReadableAtom<string | undefined>
  keep(feedId: string): Promise<void>
  move(feedId: string): Promise<void>
  rows: ReadableAtom<CoachRows>
  unfollow(feedId: string): Promise<void>
} {
  let message = parseCoachMessage(post.loaderData)
  let $busy = atom<string | undefined>()
  let $error = atom<string | undefined>()

  async function run(feedId: string, job: () => Promise<void>): Promise<void> {
    $busy.set(feedId)
    try {
      await job()
    } finally {
      $busy.set(undefined)
    }
  }

  if (!message || message.type === 'localData') {
    return {
      busy: $busy,
      error: $error,
      keep: () => Promise.resolve(),
      move: () => Promise.resolve(),
      rows: atom({ type: message ? 'localData' : 'unsupported' }),
      unfollow: () => Promise.resolve()
    }
  }

  let ids = message.feeds.map(i => i.id)
  let filterIds =
    message.type === 'suggestions'
      ? message.feeds.filter(i => i.action === 'filter').map(i => i.id)
      : []
  let $feeds = getFeedsByIds(ids)
  let $accounts = getAccounts()
  let $filtered = getDatabase().store<{ at: null | number; feedId: string }>`
    SELECT "feedId", MAX("changedAt") AS "at" FROM "filters"
    WHERE "feedId" IN (
      SELECT "value" FROM json_each(${JSON.stringify(filterIds)})
    )
    GROUP BY "feedId"
  `
  let published = post.publishedAt

  let $rows = computed(
    [$feeds, $accounts, $filtered, coachMessages],
    (feeds, accounts, filtered, t): CoachRows => {
      let loading =
        feeds.status !== 'ready' ||
        accounts.status !== 'ready' ||
        filtered.status !== 'ready'
      let feedList = feeds.status === 'ready' ? feeds.value : []
      let accountList = accounts.status === 'ready' ? accounts.value : []
      let filterList = filtered.status === 'ready' ? filtered.value : []

      function toRow(
        row: { id: string; title: string },
        action: SuggestionAction | undefined
      ): CoachRow {
        let feed = feedList.find(i => i.id === row.id)
        let owner = accountList.find(i => i.id === feed?.accountId)
        let result: string | undefined
        if (loading) {
          result = undefined
        } else if (!feed) {
          result = t.unfollowed
        } else if ((feed.keptAt ?? 0) >= published) {
          result = t.kept
        } else if (
          (action === 'toFun' && getFeedReading(feed, owner) === 'fast') ||
          (action === 'toUseful' && getFeedReading(feed, owner) === 'slow')
        ) {
          result = t.moved
        } else if (
          action === 'filter' &&
          (filterList.find(i => i.feedId === row.id)?.at ?? 0) >= published
        ) {
          result = t.filterAdded
        }
        return {
          feed,
          finalUnfollow:
            !!feed &&
            !!owner &&
            !!loaders[feed.loader].isFinalUnfollow?.(feed.url),
          id: row.id,
          result,
          title: feed?.title ?? row.title
        }
      }

      if (message.type === 'deadFeeds') {
        return {
          groups: groupRows(
            message.feeds,
            i => i.reason,
            i => toRow(i, undefined)
          ),
          loading,
          more: message.more,
          type: 'deadFeeds'
        }
      } else {
        return {
          groups: groupRows(
            message.feeds,
            i => i.action,
            i => toRow(i, i.action)
          ),
          loading,
          type: 'suggestions'
        }
      }
    }
  )

  return {
    busy: $busy,
    error: $error,
    keep(feedId) {
      return run(feedId, () => keepFeed(feedId))
    },
    move(feedId) {
      let advice =
        message.type === 'suggestions'
          ? message.feeds.find(i => i.id === feedId)?.action
          : undefined
      return run(feedId, () => {
        return changeFeed(feedId, {
          reading: advice === 'toUseful' ? 'slow' : 'fast'
        })
      })
    },
    rows: $rows,
    unfollow(feedId) {
      let feeds = $feeds.get()
      let feed =
        feeds.status === 'ready'
          ? feeds.value.find(i => i.id === feedId)
          : undefined
      if (!feed) return Promise.resolve()
      return run(feedId, () => unfollowFeed(feed, $error))
    }
  }
}
