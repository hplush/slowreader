import { persistentAtom } from '@nanostores/persistent'
import type { Database, SqlStore } from '@nanostores/sql'
import { atom, effect } from 'nanostores'

import { onClient } from './client.ts'
import { isRemoteError } from './errors.ts'
import { recalcPostsReading } from './filter.ts'
import { locale } from './i18n.ts'
import { getDay, nowInSeconds } from './lib/date.ts'
import { createDownloadTask, type TextResponse } from './lib/download.ts'
import {
  type FeedQuery,
  parseFeedSort,
  removeFeedQueryFilters
} from './lib/feed-query.ts'
import { COACH_FEED } from './loader/coach.ts'
import {
  type AccountAuth,
  type FeedLoader,
  getOriginKey,
  isWebFeed,
  type LastRefresh,
  type LoaderName,
  loaders,
  type MovedFeed,
  tryLoadFeedData
} from './loader/index.ts'
import {
  addPost,
  collapseThreads,
  getSortedAt,
  processOriginPost
} from './post.ts'
import type { PostsList } from './posts-list.ts'
import { deleteFeedStats, moveFeedStats } from './reactions.ts'
import { navigate } from './router.ts'
import {
  type AccountValue,
  type FeedChanges,
  type FeedValue,
  GENERAL_CATEGORY,
  getCrdt,
  getTables,
  hasDatabase,
  openedDatabase,
  type NewFeed,
  type PostValue
} from './schema.ts'
import { newFeedPosts } from './settings.ts'
import { linkThreads } from './thread.ts'
import { flushSeen, STATS_DAYS } from './views.ts'

export type { FeedValue, NewFeed }

export function getFeedReading(
  feed: Pick<FeedValue, 'reading'>,
  account: Pick<AccountValue, 'reading'> | undefined
): PostValue['reading'] {
  return feed.reading ?? account?.reading ?? 'fast'
}

export function getFeedReadings(
  feeds: Pick<FeedValue, 'accountId' | 'reading' | 'url'>[],
  accounts: AccountValue[]
): Record<string, PostValue['reading']> {
  return Object.fromEntries(
    feeds.map(feed => [
      feed.url,
      getFeedReading(
        feed,
        accounts.find(account => account.id === feed.accountId)
      )
    ])
  )
}

export function getFeedCategory(
  feed: Pick<FeedValue, 'categoryId'>,
  account: Pick<AccountValue, 'categoryId'> | undefined
): string {
  return feed.categoryId ?? account?.categoryId ?? GENERAL_CATEGORY
}

export function getFeed(feedId: string): SqlStore<FeedValue | undefined> {
  return getTables().feeds.row(feedId)
}

export function getFeeds(): SqlStore<FeedValue[]> {
  return getTables().feeds.select`ORDER BY "title"`
}

export function getFeedsByUrl(url: string): SqlStore<FeedValue[]> {
  return getTables().feeds.select`WHERE "url" = ${url}`
}

export function loadFeed(feedId: string): Promise<FeedValue | undefined> {
  return getTables().feeds.get(feedId)
}

export function loadFeeds(): Promise<FeedValue[]> {
  return getTables().feeds.load`ORDER BY "title"`
}

/**
 * Feeds without account and feeds of `accountIds`, since other accounts
 * refresh their feeds by home timeline. Frequent feeds go first, since they
 * have more posts to load.
 */
export function loadFeedsForRefresh(
  accountIds: string[]
): Promise<FeedValue[]> {
  return getTables().feeds.load`
    WHERE "accountId" IS NULL OR "accountId" IN (
      SELECT "value" FROM json_each(${JSON.stringify(accountIds)})
    )
    ORDER BY "frequency" DESC NULLS LAST, "title"
  `
}

export type FeedByUrl = Pick<
  FeedValue,
  'accountId' | 'categoryId' | 'id' | 'loader' | 'reading' | 'url'
>

/**
 * Home timeline puts posts to feeds by author’s origin key or URL.
 */
export async function loadFeedsByUrls(): Promise<Map<string, FeedByUrl>> {
  let rows = await getCrdt().select<Pick<FeedValue, 'loaderData'> & FeedByUrl>`
    SELECT "id", "url", "accountId", "categoryId", "loader", "loaderData",
      "reading"
    FROM "feeds"
  `
  let feeds = new Map<string, FeedByUrl>()
  for (let { loaderData, ...feed } of rows) {
    feeds.set(feed.url, feed)
    let key = getOriginKey(feed.loader, loaderData)
    if (key) feeds.set(key, feed)
  }
  return feeds
}

export function getFeedsByIds(ids: readonly string[]): SqlStore<FeedValue[]> {
  return getTables().feeds.select`
    WHERE "id" IN (SELECT "value" FROM json_each(${JSON.stringify(ids)}))
  `
}

const FEEDS_PAGE = 100

/**
 * Number of found feeds on the All feeds page for its popup,
 * `undefined` while the page is closed.
 */
export const foundFeeds = atom<number | undefined>()

/**
 * Removes filters and sort of the All feeds page, keeps text words.
 */
export function resetFeedsFilters(): void {
  navigate(route => {
    if (route.route !== 'allFeeds') return route
    return {
      ...route,
      params: { q: removeFeedQueryFilters(route.params.q ?? '') }
    }
  }, true)
}

function toGlob(text: string): string {
  let pattern = ''
  for (let char of text) {
    if (char === '*' || char === '?' || char === '[' || char === ']') {
      pattern += `[${char}]`
      continue
    }
    let lower = char.toLowerCase()
    let upper = char.toUpperCase()
    let single =
      Array.from(lower).length === 1 && Array.from(upper).length === 1
    if (lower !== upper && single) {
      pattern += `[${Array.from(new Set([lower, upper, char])).join('')}]`
    } else {
      pattern += char
    }
  }
  return `*${pattern}*`
}

function getQueryLoaders(query: FeedQuery): LoaderName[] | undefined {
  let { format, via } = query.filters
  if (!format && !via) return undefined
  return (Object.keys(loaders) as LoaderName[]).filter(name => {
    let byVia = via === 'rss' ? isWebFeed(name) : !via || name === via
    let byFormat =
      !format || name === (format === 'jsonfeed' ? 'jsonFeed' : format)
    return byVia && byFormat
  })
}

export interface FoundFeeds {
  all: number
  found: number
  ids: string[]
  pages: number
}

/**
 * Search of the All feeds page. Statistics are counted only for feeds,
 * which passed other filters, and only when the query or sort needs them.
 */
export async function findFeeds(
  query: FeedQuery,
  sort: string | undefined,
  page: number
): Promise<FoundFeeds> {
  let { filters } = query
  let order = parseFeedSort(sort)
  let stats =
    order.by === 'liked' ||
    order.by === 'disliked' ||
    order.by === 'seen' ||
    filters['liked<'] !== undefined ||
    filters['liked>'] !== undefined ||
    filters['disliked<'] !== undefined ||
    filters['disliked>'] !== undefined ||
    filters['seen<'] !== undefined ||
    filters['seen>'] !== undefined
  // Posts read in the last minute are still only in the buffer
  if (stats) await flushSeen()
  let crdt = getCrdt()
  // Queries during the database creation break its transactions
  await crdt.ready
  let now = nowInSeconds()
  let account = filters.account ?? null
  let category =
    filters.category === 'general'
      ? GENERAL_CATEGORY
      : (filters.category ?? null)
  let queryLoaders = getQueryLoaders(query)
  let loaderList = queryLoaders ? JSON.stringify(queryLoaders) : null
  let reading = filters.reading
    ? { fun: 'fast', useful: 'slow' }[filters.reading]
    : null
  let newer = filters['last<']
  let lastAfter = newer === undefined ? null : now - newer * 86400
  let older = filters['last>']
  let lastBefore = older === undefined ? null : now - older * 86400
  let day = getDay()
  let likedBelow = filters['liked<'] ?? null
  let likedAbove = filters['liked>'] ?? null
  let dislikedBelow = filters['disliked<'] ?? null
  let dislikedAbove = filters['disliked>'] ?? null
  let seenBelow = filters['seen<'] ?? null
  let seenAbove = filters['seen>'] ?? null
  let names = Object.keys(loaders) as LoaderName[]
  let words = query.text.map(word => {
    let urls = names.flatMap(name => {
      return loaders[name].getUrlsFromHandle?.(word) ?? []
    })
    return [word, ...urls].map(toGlob)
  })
  let [rows, all] = await Promise.all([
    crdt.select<{ found: number; id: string }>`
      WITH "found" AS (
        SELECT "id", "title", "frequency", "lastPublishedAt" FROM "feeds"
        WHERE (${account} IS NULL OR "accountId" = ${account})
          AND (${category} IS NULL OR COALESCE(
            "categoryId",
            (SELECT "categoryId" FROM "accounts"
              WHERE "accounts"."id" = "feeds"."accountId"),
            ${GENERAL_CATEGORY}
          ) = ${category})
          AND (${loaderList} IS NULL OR "loader" IN (
            SELECT "value" FROM json_each(${loaderList})
          ))
          AND (${reading} IS NULL OR COALESCE(
            "reading",
            (SELECT "reading" FROM "accounts"
              WHERE "accounts"."id" = "feeds"."accountId"),
            'fast'
          ) = ${reading})
          AND (${lastAfter} IS NULL OR "lastPublishedAt" > ${lastAfter})
          AND (${lastBefore} IS NULL OR "lastPublishedAt" < ${lastBefore})
          AND NOT EXISTS (
            SELECT 1 FROM json_each(${JSON.stringify(words)}) AS "word"
            WHERE NOT EXISTS (
              SELECT 1 FROM json_each("word"."value") AS "glob"
              WHERE "title" GLOB "glob"."value"
                OR IFNULL("originTitle", '') GLOB "glob"."value"
                OR "url" GLOB "glob"."value"
            )
          )
      ), "seen" AS (
        SELECT "views"."feedId" AS "feedId",
          SUM("item"."value" ->> 'count') AS "count"
        FROM "views", json_each("views"."days") AS "item"
        WHERE ${stats ? 1 : 0}
          AND "views"."feedId" IN (SELECT "id" FROM "found")
          AND "item"."value" ->> 'day' > ${day - STATS_DAYS}
        GROUP BY "views"."feedId"
      ), "reacted" AS (
        SELECT "feedId", COUNT(*) AS "count",
          SUM("type" = 'dislike') AS "disliked"
        FROM "reactions"
        WHERE ${stats ? 1 : 0} AND "feedId" IN (SELECT "id" FROM "found")
          AND "at" >= ${(day - STATS_DAYS + 1) * 86400}
        GROUP BY "feedId"
      ), "counted" AS (
        SELECT "found".*,
          MAX(COALESCE("seen"."count", 0), COALESCE("reacted"."count", 0))
            AS "total",
          COALESCE("reacted"."count", 0) - COALESCE("reacted"."disliked", 0)
            AS "positive",
          COALESCE("reacted"."disliked", 0) AS "disliked"
        FROM "found"
        LEFT JOIN "seen" ON "seen"."feedId" = "found"."id"
        LEFT JOIN "reacted" ON "reacted"."feedId" = "found"."id"
      )
      SELECT "id", COUNT(*) OVER () AS "found" FROM "counted"
      WHERE (${likedBelow} IS NULL
          OR ("total" > 0 AND "positive" * 100 / "total" < ${likedBelow}))
        AND (${likedAbove} IS NULL
          OR ("total" > 0 AND "positive" * 100 / "total" > ${likedAbove}))
        AND (${dislikedBelow} IS NULL
          OR ("total" > 0 AND "disliked" * 100 / "total" < ${dislikedBelow}))
        AND (${dislikedAbove} IS NULL
          OR ("total" > 0 AND "disliked" * 100 / "total" > ${dislikedAbove}))
        AND (${seenBelow} IS NULL OR "total" < ${seenBelow})
        AND (${seenAbove} IS NULL OR "total" > ${seenAbove})
      ORDER BY
        CASE ${order.by}
          WHEN 'liked' THEN "total" = 0
          WHEN 'disliked' THEN "total" = 0
          WHEN 'frequency' THEN "frequency" IS NULL
          WHEN 'last' THEN "lastPublishedAt" IS NULL
        END,
        ${order.reversed ? 1 : -1} * CASE ${order.by}
          WHEN 'liked' THEN "positive" * 1.0 / "total"
          WHEN 'disliked' THEN "disliked" * 1.0 / "total"
          WHEN 'seen' THEN "total"
          WHEN 'frequency' THEN "frequency"
          WHEN 'last' THEN "lastPublishedAt"
        END,
        CASE WHEN ${order.by} IN ('liked', 'disliked') THEN -"total" END,
        CASE WHEN ${order.by === 'title' && order.reversed ? 1 : 0} THEN "title" END DESC,
        "title", "id"
      LIMIT ${FEEDS_PAGE} OFFSET ${page * FEEDS_PAGE}
    `,
    crdt.select<{ count: number }>`SELECT COUNT(*) AS "count" FROM "feeds"`
  ])
  let found = rows[0]?.found ?? 0
  return {
    all: all[0]?.count ?? 0,
    found,
    ids: rows.map(row => row.id),
    pages: Math.ceil(found / FEEDS_PAGE)
  }
}

export function loadFeedsByCategory(categoryId: string): Promise<FeedValue[]> {
  return getTables().feeds.load`
    WHERE COALESCE(
      "categoryId",
      (SELECT "categoryId" FROM "accounts"
        WHERE "accounts"."id" = "feeds"."accountId"),
      ${GENERAL_CATEGORY}
    ) = ${categoryId}
    ORDER BY "title"
  `
}

export function loadFeedUrls(): Promise<string[]> {
  return getCrdt().select<
    Pick<FeedValue, 'url'>
  >`SELECT "url" FROM "feeds"`.then(rows => rows.map(row => row.url))
}

export function loadFeedByUrl(url: string): Promise<FeedValue | undefined> {
  return getTables().feeds.load`WHERE "url" = ${url}`.then(rows => rows[0])
}

export function addFeed(feeds: NewFeed[]): Promise<string[]>
export function addFeed(fields: NewFeed): Promise<string>
export function addFeed(
  fields: NewFeed | NewFeed[]
): Promise<string[] | string> {
  let now = nowInSeconds()
  if (Array.isArray(fields)) {
    return getTables().feeds.create(
      fields.map(i => ({ ...i, createdAt: i.createdAt ?? now }))
    )
  } else {
    return getTables().feeds.create({
      ...fields,
      createdAt: fields.createdAt ?? now
    })
  }
}

export async function deleteFeed(feedId: string): Promise<void> {
  await getTables().posts.deleteWhere`"feedId" = ${feedId}`
  await getTables().filters.deleteWhere`"feedId" = ${feedId}`
  await deleteFeedStats([feedId])
  return getTables().feeds.delete(feedId)
}

/**
 * Feed of the new URL could already exist, so returns ID of the feed,
 * which now has the posts.
 */
export async function moveFeed(
  feed: FeedValue,
  moved: MovedFeed
): Promise<string> {
  let tables = getTables()
  let existing = await loadFeedByUrl(moved.url)
  if (existing && existing.id !== feed.id) {
    await tables.posts.updateWhere({ feedId: existing.id })`
      "feedId" = ${feed.id}
    `
    await tables.filters.updateWhere({ feedId: existing.id })`
      "feedId" = ${feed.id}
    `
    // Home timeline creates the feed with default settings
    if (existing.accountId) {
      let settings: FeedChanges = {
        categoryId: feed.categoryId,
        reader: feed.reader,
        reading: feed.reading
      }
      if (feed.title !== feed.originTitle) settings.title = feed.title
      await changeFeed(existing.id, settings)
    } else {
      await recalcPostsReading({ feedId: existing.id })
    }
    await moveFeedStats(feed.id, existing.id)
    await deleteFeed(feed.id)
    return existing.id
  }
  let changes: FeedChanges = {
    avatar: moved.avatar ?? null,
    loaderData: moved.loaderData ?? null,
    originTitle: moved.title,
    url: moved.url
  }
  if (feed.title === feed.originTitle) changes.title = moved.title
  await changeFeed(feed.id, changes)
  return feed.id
}

export async function changeFeed(
  feedId: string[] | string,
  changes: FeedChanges
): Promise<void> {
  await getTables().feeds.update(feedId, changes)
  if (changes.reading !== undefined || changes.categoryId !== undefined) {
    await Promise.all(
      [feedId].flat().map(id => recalcPostsReading({ feedId: id }))
    )
  }
}

/**
 * Subscribes to a feed which is currently being previewed.
 */
export async function addCandidate(
  candidate: FeedLoader,
  fields: Partial<NewFeed> = {},
  task = createDownloadTask(),
  response?: TextResponse,
  limit = newFeedPosts.get()
): Promise<string> {
  let loaderData = await candidate.loader
    .getLoaderData?.(task, candidate.url)
    // getPosts() will look for it again and will show the error
    .catch(() => undefined)
  let posts = candidate.loader.getPosts(
    task,
    candidate.url,
    response,
    undefined,
    loaderData
  )
  if (posts.get().isLoading) await posts.loading
  let lastPost = posts.get().list[0]

  let feed = {
    categoryId: fields.accountId ? null : GENERAL_CATEGORY,
    lastOriginId: lastPost?.originId,
    lastPublishedAt: lastPost && getSortedAt(lastPost),
    loader: candidate.name,
    loaderData,
    originTitle: candidate.title,
    reading: fields.accountId ? null : ('slow' as const),
    title: candidate.title,
    url: candidate.url,
    ...fields,
    avatar:
      fields.avatar ??
      (await tryLoadFeedData(task, candidate.name, candidate.url, { response }))
        ?.avatar
  }
  let feedId = await addFeed(feed)
  if (limit === 0) return feedId
  let linked = await linkThreads(
    task,
    { id: feedId, loader: feed.loader, url: feed.url },
    collapseThreads(posts.get().list)
      .slice(0, limit)
      .flatMap(({ threadParts, ...start }) => [start, ...(threadParts ?? [])])
  )
  let account = feed.accountId
    ? await getTables().accounts.get(feed.accountId)
    : undefined
  await addPost(
    linked.map(origin =>
      processOriginPost(origin, { feedId }, getFeedReading(feed, account))
    )
  )
  return feedId
}

export function getFeedLatestPosts(
  feed: LastRefresh & Pick<FeedValue, 'loader' | 'loaderData' | 'url'>,
  task = createDownloadTask(),
  auth?: AccountAuth
): PostsList {
  return loaders[feed.loader].getPosts(
    task,
    feed.url,
    undefined,
    feed,
    feed.loaderData,
    auth
  )
}

/**
 * Updates are kept for the whole session, since every render of the feed
 * with a missed or broken icon asks for it again.
 */
let dataUpdates = new Map<string, Promise<string | undefined>>()

onClient(() => {
  let unbind = locale.listen(() => {
    if (!hasDatabase()) return
    void loadFeedByUrl(RELEASES_FEED).then(feed => {
      if (!feed) return
      dataUpdates.delete(feed.id)
      void updateFeedData(feed.id)
    })
  })
  return () => {
    unbind()
    dataUpdates.clear()
  }
})

/**
 * Author could change the name or avatar, and the site could change the icon
 * after the subscription. Returns the actual avatar.
 */
export function updateFeedData(
  feedId: string,
  response?: TextResponse
): Promise<string | undefined> {
  let update = dataUpdates.get(feedId)
  if (!update) {
    update = loadFeed(feedId).then(async feed => {
      if (!feed) return undefined
      let task = createDownloadTask({ tries: 1 })
      let data = await tryLoadFeedData(task, feed.loader, feed.url, {
        response
      })
      // Keep the saved data, if the feed is offline
      if (!data) return feed.avatar ?? undefined
      // Follows sync moves feeds of accounts
      if (data.moved && !feed.accountId) {
        let moved = await loaders[feed.loader]
          .getMovedTo?.(feed.url)
          .catch((e: unknown) => {
            if (!isRemoteError(e)) throw e
            return undefined
          })
        if (moved && hasDatabase() && (await loadFeed(feedId))) {
          await moveFeed(feed, moved)
          return moved.avatar
        }
      }
      let changes: FeedChanges = {}
      let avatar = data.avatar ?? null
      if (avatar !== feed.avatar) changes.avatar = avatar
      let title = data.title.trim()
      if (title && title !== feed.originTitle) {
        changes.originTitle = title
        // Keep the title, which user set
        if (feed.title === feed.originTitle) changes.title = title
      }
      // User could delete the feed or sign out during the loading
      if (
        Object.keys(changes).length > 0 &&
        hasDatabase() &&
        (await loadFeed(feedId))
      ) {
        await changeFeed(feedId, changes)
      }
      return data.avatar
    })
    dataUpdates.set(feedId, update)
  }
  return update
}

let testFeedId = 0

export function testFeed(feed: Partial<FeedValue> = {}): FeedValue {
  testFeedId += 1
  return {
    accountId: null,
    avatar: null,
    categoryId: GENERAL_CATEGORY,
    createdAt: null,
    extract: null,
    frequency: null,
    id: `feed-${testFeedId}`,
    keptAt: null,
    lastOriginId: null,
    lastPublishedAt: null,
    loader: 'rss',
    loaderData: null,
    originTitle: null,
    protected: null,
    reader: null,
    reading: 'fast',
    refreshedAt: null,
    title: `Test ${testFeedId}`,
    url: `http://example.com/${testFeedId}`,
    ...feed
  }
}

export const RELEASES_FEED = 'https://slowreader.app/releases.atom'

export const hasSources = persistentAtom<boolean | undefined>(
  'slowreader:feeds',
  undefined,
  {
    decode: value => value === 'yes',
    encode(value) {
      if (typeof value === 'undefined') return undefined
      return value ? 'yes' : ''
    }
  }
)

function hasAnySource(db: Database): Promise<boolean> {
  return db.select<{ id: string }>`
    SELECT "id" FROM "feeds"
    WHERE "url" != ${RELEASES_FEED} AND "id" != ${COACH_FEED}
    UNION ALL SELECT "id" FROM "accounts" LIMIT 1
  `.then(rows => rows.length > 0)
}

onClient(() => {
  let unbindCheck = effect([openedDatabase, hasSources], (db, known) => {
    if (!db || typeof known !== 'undefined') return
    void getCrdt().ready.then(async ready => {
      if (!ready) return
      let found = await hasAnySource(db)
      // A feed could be added while the query was running
      if (typeof hasSources.get() === 'undefined') hasSources.set(found)
    })
  })

  let unbindActions = effect(openedDatabase, db => {
    if (!db) return
    // Changes are applied asynchronously, so feeds can be counted
    // only inside the applying transaction
    function countSources(tx: Database): Promise<void> {
      return hasAnySource(tx).then(found => {
        hasSources.set(found)
      })
    }
    let tables = getTables()
    let unbinds = [
      tables.feeds.on(['created', 'deleted'], countSources),
      tables.accounts.on(['created', 'deleted'], countSources)
    ]
    return () => {
      for (let unbind of unbinds) unbind()
    }
  })

  return () => {
    unbindCheck()
    unbindActions()
  }
})
