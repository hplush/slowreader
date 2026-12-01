import type { SqlStore } from '@nanostores/sql'
import { atom, computed, effect, onMount, type ReadableAtom } from 'nanostores'

import { onClient } from './client.ts'
import { isFullTextDownloaded } from './full-text.ts'
import { currentDay, nowInSeconds } from './lib/date.ts'
import { warnIfOpened } from './lib/sign-out.ts'
import type { ParsedPost } from './post.ts'
import {
  getCrdt,
  getTables,
  hasDatabase,
  lazyDbQuery,
  type NewReaction,
  type NewSample,
  openedDatabase,
  type PostAuthor,
  type PostInterest,
  type PostMedia,
  type PostSample,
  type PostValue,
  type QuotedPost,
  type ReactionType,
  type ReactionValue,
  type SampleValue
} from './schema.ts'
import {
  deleteOrphanSeen,
  deleteSeen,
  getSeen,
  maxSeen,
  moveSeen,
  STATS_DAYS
} from './views.ts'

export type {
  PostInterest,
  PostSample,
  ReactionType,
  ReactionValue,
  SampleValue
}

/**
 * Only posts of followed feeds have reactions.
 */
export type ReactedPost = { feedId: string; id: string; url?: null | string }

export function getReaction(
  postId: string
): SqlStore<ReactionValue | undefined> {
  return getTables().reactions.row(postId)
}

/**
 * Post, which was deleted after reading, can be found only by its URL.
 */
export function loadReactedByUrl(
  url: string
): Promise<ReactedPost | undefined> {
  return getTables().reactions.load`WHERE "url" = ${url} LIMIT 1`.then(
    ([reaction]) => {
      return reaction && { feedId: reaction.feedId, id: reaction.id, url }
    }
  )
}

export function loadReactions(): Promise<ReactionValue[]> {
  return getTables().reactions.load`ORDER BY "at" DESC, "id"`
}

export function addReaction(reactions: NewReaction[]): Promise<string[]> {
  return getTables().reactions.create(reactions)
}

/**
 * Likes, dislikes, and opens of the feed, newest first.
 */
export function getFeedReactions(feedId: string): SqlStore<ReactionValue[]> {
  return getTables().reactions.select`
    WHERE "feedId" = ${feedId}
    ORDER BY "at" DESC
  `
}

type WithoutNull<Value> = { [Key in keyof Value]: Exclude<Value[Key], null> }

function withoutEmpty<Value extends object>(value: Value): WithoutNull<Value> {
  return Object.fromEntries(
    Object.entries(value).filter(([, field]) => {
      return field !== null && field !== undefined && field !== ''
    })
  ) as WithoutNull<Value>
}

type AllFields<Shape> = {
  [Key in keyof Required<Shape>]: null | Shape[Key] | undefined
}

type SampleAuthor = NonNullable<PostSample['author']>
type SampleQuoted = NonNullable<PostSample['quoted']>
type SampleMedia = NonNullable<SampleQuoted['media']>[number]

function toSampleAuthor(
  author: null | PostAuthor | undefined
): null | SampleAuthor {
  if (!author) return null
  return withoutEmpty({
    accountId: author.accountId,
    feedId: author.feedId,
    loader: author.loader,
    title: author.title,
    url: author.url
  } satisfies AllFields<SampleAuthor>)
}

function toSampleMedia(
  media: null | PostMedia[] | undefined
): null | SampleQuoted['media'] {
  return (
    media?.map(item => {
      return withoutEmpty({
        fromText: item.fromText,
        name: item.name,
        sensitive: item.sensitive,
        type: item.type
      } satisfies AllFields<SampleMedia>)
    }) ?? null
  )
}

function toSampleQuoted(quoted: null | QuotedPost): null | SampleQuoted {
  if (!quoted) return null
  return withoutEmpty({
    author: toSampleAuthor(quoted.author),
    full: quoted.full?.slice(0, 1000),
    lang: quoted.lang,
    media: toSampleMedia(quoted.media),
    missing: quoted.missing,
    poll: quoted.poll,
    preview: quoted.preview,
    quotedUrl: quoted.quotedUrl,
    signals: quoted.signals,
    title: quoted.title,
    updatedAt: quoted.updatedAt,
    url: quoted.url,
    warning: quoted.warning
  } satisfies AllFields<SampleQuoted>)
}

/**
 * Downloaded article is dropped, since filters on refresh never see it.
 * Text is cut to 4,000 chars, so the sum of exactly 4,000 means a cut text.
 */
export function toSample(post: PostValue): PostSample {
  let title = (post.title ?? '').slice(0, 4000)
  let intro = (post.intro ?? '').slice(0, 4000 - title.length)
  let full = isFullTextDownloaded(post) ? '' : (post.full ?? '')
  return withoutEmpty({
    author: toSampleAuthor(post.author),
    full: full.slice(0, 4000 - title.length - intro.length),
    intro,
    lang: post.lang,
    media: toSampleMedia(post.media),
    paid: post.paid,
    poll: post.poll,
    preview: post.preview,
    quoted: toSampleQuoted(post.quoted),
    replied: toSampleQuoted(post.replied),
    repostedBy: toSampleAuthor(post.repostedBy),
    signals: post.signals,
    title,
    unsupported: post.unsupported,
    updatedAt: post.updatedAt,
    warning: post.warning
  } satisfies AllFields<PostSample>)
}

/**
 * Card of the reacted post, which was deleted after reading.
 */
export function sampleToPost(
  sample: SampleValue,
  url: null | string
): ParsedPost {
  let { paid, quoted, replied, unsupported, ...rest } = withoutEmpty(
    sample.post
  )
  return {
    ...rest,
    media: undefined,
    originId: sample.id,
    ...(paid && { paid }),
    ...(quoted && { quoted: { ...quoted, media: null } }),
    ...(replied && { replied: { ...replied, media: null } }),
    ...(unsupported && { unsupported }),
    ...(url && { url })
  }
}

/**
 * Post popup opened by URL has no post in the database, so it has no sample.
 */
async function addSampleOfSavedPost(id: string): Promise<void> {
  let post = await getTables().posts.get(id)
  if (!post) return
  if (post.feedId) {
    let feed = await getTables().feeds.get(post.feedId)
    if (feed?.protected) return
  }
  await getTables().samples.create({ id, post: toSample(post) })
}

export function addSample(samples: NewSample[]): Promise<string[]> {
  return getTables().samples.create(samples)
}

export function loadSamples(ids: string[]): Promise<SampleValue[]> {
  return getTables().samples.load`
    WHERE "id" IN (SELECT "value" FROM json_each(${JSON.stringify(ids)}))
  `
}

/**
 * Without samples of protected feeds: their authors forbid to save posts.
 */
export function loadSamplesForExport(
  limit: number,
  offset: number
): Promise<SampleValue[]> {
  return getTables().samples.load`
    WHERE "id" IN (
      SELECT "id" FROM "reactions" WHERE "feedId" NOT IN (
        SELECT "id" FROM "feeds" WHERE "protected" IS TRUE
      )
    )
    ORDER BY "id" LIMIT ${limit} OFFSET ${offset}
  `
}

async function deleteOrphanSamples(): Promise<void> {
  await getTables().samples.deleteWhere`
    "id" NOT IN (SELECT "id" FROM "reactions")
  `
}

/**
 * What user can choose for a post. `open` is for all reactions, which the app
 * sets by itself, when user opened, shared the post or opened a link from it.
 */
export type PostReaction = 'dislike' | 'like' | 'none' | 'open'

export function getPostReaction(
  reaction: ReactionValue | undefined
): PostReaction {
  if (!reaction) return 'none'
  let type = reaction.type
  return type === 'link' || type === 'share' ? 'open' : type
}

export async function setPostReaction(
  post: ReactedPost,
  type: PostReaction
): Promise<void> {
  let reactions = getTables().reactions
  let exists = !!(await reactions.get(post.id))
  if (type === 'none') {
    if (!exists) return
    await reactions.delete(post.id)
    await getTables().samples.deleteWhere`"id" = ${post.id}`
    return
  }
  let fields = { at: nowInSeconds(), type, url: post.url }
  if (exists) {
    await reactions.update(post.id, fields)
  } else {
    await reactions.create({ ...fields, feedId: post.feedId, id: post.id })
    await addSampleOfSavedPost(post.id)
  }
}

/**
 * User opened, shared the post or opened a link from it. It never replaces
 * a choice, which user already made for the post, and does not wait
 * for the database to not delay the action itself.
 */
export function trackInterest(
  post: { feedId?: null | string; id: string; url?: null | string },
  type: PostInterest
): void {
  let { feedId, id, url } = post
  if (!feedId || !hasDatabase()) return
  let reactions = getTables().reactions
  reactions
    .get(id)
    .then(async reaction => {
      if (!reaction) {
        await reactions.create({ at: nowInSeconds(), feedId, id, type, url })
        await addSampleOfSavedPost(id)
      }
    })
    .catch(warnIfOpened)
}

/**
 * Likes (`true`) and dislikes of posts, which are still in the database,
 * for post cards.
 */
export const likedPosts = lazyDbQuery(
  () => getTables().reactions.select`
    WHERE "type" IN ('like', 'dislike') AND "id" IN (SELECT "id" FROM "posts")
  `,
  rows => new Map(rows.map(row => [row.id, row.type === 'like']))
)

export interface FeedStats {
  disliked: number
  liked: number
  max: number
  opened: number
  seen: number
}

function getStatsTotal(stats: FeedStats): number {
  // User can react to a post without marking it as read
  return Math.max(stats.seen, stats.liked + stats.opened + stats.disliked)
}

function countStats(
  feedIds: readonly string[],
  day: number
): ReadableAtom<ReadonlyMap<string, FeedStats>> {
  let $reacted = lazyDbQuery(
    db => db.store<{ count: number; feedId: string; type: ReactionType }>`
      SELECT "feedId", "type", COUNT("id") AS "count" FROM "reactions"
      WHERE "at" >= ${(day - STATS_DAYS + 1) * 86400}
        AND "feedId" IN (
          SELECT "value" FROM json_each(${JSON.stringify(feedIds)})
        )
      GROUP BY "feedId", "type"
    `
  )
  return computed(
    [$reacted, getSeen(feedIds, day), maxSeen],
    (reacted, seen, mostSeen) => {
      let stats = new Map(
        feedIds.map((feedId): [string, FeedStats] => [
          feedId,
          {
            disliked: 0,
            liked: 0,
            max: 0,
            opened: 0,
            seen: seen.get(feedId) ?? 0
          }
        ])
      )
      for (let { count, feedId, type } of reacted ?? []) {
        let value = stats.get(feedId)!
        if (type === 'like') {
          value.liked += count
        } else if (type === 'dislike') {
          value.disliked += count
        } else {
          value.opened += count
        }
      }
      // The scale from the database can be behind feeds on the screen
      let max = mostSeen
      for (let value of stats.values()) {
        max = Math.max(max, getStatsTotal(value))
      }
      for (let value of stats.values()) value.max = max
      return stats
    }
  )
}

/**
 * What user did with posts of these feeds for the last 90 days. Every post
 * is counted once in reactions.
 *
 * The database counts only the asked feeds, and the scale is one number,
 * so nothing in the memory grows with the number of user’s feeds.
 */
export function getFeedStats(
  $feedIds: ReadableAtom<readonly string[]>
): ReadableAtom<ReadonlyMap<string, FeedStats>> {
  let $stats = atom<ReadonlyMap<string, FeedStats>>(new Map())
  onMount($stats, () => {
    let counted: string | undefined
    let unbindStats = (): void => {}
    let unbindSources = effect([$feedIds, currentDay], (feedIds, day) => {
      // Minute tick or change of other feed’s fields should not ask
      // the database again
      if (`${day} ${feedIds.join(' ')}` === counted) return
      counted = `${day} ${feedIds.join(' ')}`
      unbindStats()
      unbindStats = countStats(feedIds, day).subscribe(stats => {
        $stats.set(stats)
      })
    })
    return () => {
      unbindSources()
      unbindStats()
    }
  })
  return $stats
}

export type FeedStatsType = 'disliked' | 'liked' | 'opened' | 'other'

export interface FeedStatsBar {
  dislikedShare: number
  likedOrOpenedShare: number
  parts: { count: number; type: FeedStatsType }[]
  total: number
  /**
   * In percents of the most read feed.
   */
  width: number
}

export function getFeedStatsBar(stats: FeedStats): FeedStatsBar {
  let total = getStatsTotal(stats)
  function share(count: number): number {
    // Intl rounds 0.995 to 100%, while some posts are still not liked
    return total > 0 ? Math.floor((count / total) * 100) / 100 : 0
  }
  return {
    dislikedShare: share(stats.disliked),
    likedOrOpenedShare: share(stats.liked + stats.opened),
    parts: (
      [
        ['liked', stats.liked],
        ['opened', stats.opened],
        ['other', total - stats.liked - stats.opened - stats.disliked],
        ['disliked', stats.disliked]
      ] as const
    )
      .filter(([, count]) => count > 0)
      .map(([type, count]) => ({ count, type })),
    total,
    width: stats.max > 0 ? Math.min(100, (total / stats.max) * 100) : 0
  }
}

export async function deleteFeedStats(feedIds: string[]): Promise<void> {
  if (feedIds.length === 0) return
  await getTables().reactions.deleteWhere`
    "feedId" IN (SELECT "value" FROM json_each(${JSON.stringify(feedIds)}))
  `
  await deleteOrphanSamples()
  await deleteSeen(feedIds)
}

export async function moveFeedStats(from: string, to: string): Promise<void> {
  await getTables().reactions.updateWhere({ feedId: to })`
    "feedId" = ${from}
  `
  await moveSeen(from, to)
}

/**
 * Device, which was offline during the unfollow, could bring the statistics
 * of the deleted feed back.
 */
export async function deleteOrphanStats(): Promise<void> {
  await getTables().reactions.deleteWhere`
    "feedId" NOT IN (SELECT "id" FROM "feeds")
  `
  await deleteOrphanSamples()
  await deleteOrphanSeen()
}

onClient(() =>
  effect(openedDatabase, db => {
    if (!db) return
    getCrdt()
      .ready.then(async () => {
        // TODO: remove `none` cleaning after 2026-12-07
        await getTables().reactions.deleteWhere`
          "type" = 'none' OR (
            "type" NOT IN ('like', 'dislike')
              AND "at" <= ${nowInSeconds() - STATS_DAYS * 86400}
          )
        `
        await deleteOrphanSamples()
      })
      .catch(warnIfOpened)
  })
)
