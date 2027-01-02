import { parseCrdtRows } from '@logux/client/db'
import { formatter } from '@nanostores/i18n'
import type { SqlStore } from '@nanostores/sql'
import { atom, type ReadableAtom } from 'nanostores'

import { getClient } from './client.ts'
import { humanizeUrl } from './format.ts'
import { locale } from './i18n.ts'
import { nowInSeconds } from './lib/date.ts'
import {
  addMarker,
  appendMoreMarker,
  getImageUrls,
  isLoaderMedia,
  sanitizeDOM,
  stripHTML,
  truncateDOM
} from './lib/html.ts'
import { getStableId } from './lib/stable-id.ts'
import { truncateText } from './lib/text.ts'
import type { LoaderName } from './loader/index.ts'
import type { ReactedPost } from './reactions.ts'
import {
  lazyDbQuery,
  getCrdt,
  getDatabase,
  getTables,
  type MediaSize,
  type NewPost,
  type PostAuthor,
  type PostChanges,
  type PostMedia,
  type PostPoll,
  type PostPreview,
  type PostSignals,
  type PostValue,
  type QuotedPost
} from './schema.ts'
import { raiseMaxSeen, trackSeen } from './views.ts'

export type {
  MediaSize,
  NewPost,
  PostAuthor,
  PostMedia,
  PostPoll,
  PostPreview,
  PostSignals,
  PostValue,
  QuotedPost
}

/**
 * Account finds author’s feed by `loaderData` after the URL change.
 * Not saved to the database.
 */
export type LoadedAuthor = { loaderData?: string } & PostAuthor

export type ParsedPost = {
  author?: LoadedAuthor
  dynamic?: 'recommended' | 'sponsored'
  expiresAt?: number
  /**
   * Home timeline shows it by this followed hashtag, the author could be
   * not followed. Not saved to the database.
   */
  followedTag?: { url: string } & PostAuthor
  full?: string
  /**
   * Post is not a reply and has replies. Loader’s hint to not ask for parts
   * of every reposted post. Not saved to the database.
   */
  hasReplies?: true
  intro?: string
  lang?: string
  /**
   * The app’s own feed keeps here the data, which renders the post.
   */
  loaderData?: string
  /**
   * Images of the text too, with `fromText` and except emoji. Media cache
   * downloads only this list for offline reading.
   */
  media?: PostMedia[]
  mediaSizes?: (MediaSize | null)[]
  merged?: boolean
  /**
   * Post is not news for the user, like already read in the service’s app.
   * Refresh stops on it, feed’s preview shows it. Not saved to the database.
   */
  old?: true
  originId: string
  paid?: true
  poll?: PostPoll
  preview?: PostPreview
  protected?: true
  publishedAt?: number
  quoted?: QuotedPost
  replied?: QuotedPost
  repostedBy?: LoadedAuthor
  /**
   * Repost of not the first post of the author’s thread. Not saved
   * to the database.
   */
  repostedPart?: true
  sortedAt?: number
  selfReplyTo?: string
  story?: true
  threadId?: string
  title?: string
  unsupported?: true
  updatedAt?: number
  url?: string
  warning?: string
}

export type OriginPost = {
  id: string
  later?: undefined
  threadParts?: OriginPost[]
} & ParsedPost

/**
 * Post’s text from a feed or from the database. Database returns `null`
 * for missing values, while loaders return `undefined`.
 */
export type PostContent = {
  full?: null | string
  intro?: null | string
  originId: string
  publishedAt?: null | number
  title?: null | string
  url?: null | string
}

/**
 * The text which the card shows, in the two shapes the reader can load.
 *
 * The feed’s `intro` and the article never come together: `full` is loaded
 * only when the feed gave no `intro`, since only then the card has to cut
 * the article itself. `more` answers the other case, where the article
 * is compared with the intro in SQL.
 */
export type PostCardText = {
  url: null | string
} & (
  | { full: null | string; intro: null; more: 0 }
  | { full: null; intro: string; more: number }
)

/**
 * Feed or account, which loaded the post. Both tables have random IDs,
 * so queries can look for the source in both columns by a single ID.
 */
export type PostSource = { accountId: string } | { feedId: string }

export type ReaderMedia = { size?: MediaSize } & PostMedia

/**
 * Only the columns which the post card needs
 */
export type ReaderPostWith<Media> = {
  authorAvatar?: null | string
  authorTitle?: string
  authorUrl?: string
  loader?: LoaderName
  media: Media
  protected?: boolean | null
  threadPosition: number
  threadSize: number
} & Pick<
  PostValue,
  | 'accountId'
  | 'author'
  | 'feedId'
  | 'id'
  | 'lang'
  | 'loaderData'
  | 'originId'
  | 'paid'
  | 'poll'
  | 'preview'
  | 'publishedAt'
  | 'quoted'
  | 'read'
  | 'replied'
  | 'repostedBy'
  | 'sortedAt'
  | 'threadId'
  | 'title'
  | 'unsupported'
  | 'warning'
> & { expiresAt?: null | number; later?: null | number } & PostCardText

export type CardAuthor = { handle: string | undefined } & PostAuthor

export type CardQuoted = { author?: CardAuthor } & Omit<QuotedPost, 'author'>

export type WithHandles<Post> = {
  [Key in keyof Post]: Key extends 'author'
    ? CardAuthor | Exclude<Post[Key], PostAuthor>
    : Key extends 'quoted' | 'replied'
      ? CardQuoted | Exclude<Post[Key], QuotedPost>
      : Post[Key]
}

function toCardAuthor(
  author: PostAuthor,
  loader: LoaderName | undefined
): CardAuthor {
  return {
    ...author,
    handle: author.url ? humanizeUrl(author.url, loader) : undefined
  }
}

function toCardQuoted(
  quoted: QuotedPost,
  loader: LoaderName | undefined
): CardQuoted {
  let { author, ...rest } = quoted
  return author ? { ...rest, author: toCardAuthor(author, loader) } : rest
}

export function addHandles<
  Post extends {
    author?: null | PostAuthor
    quoted?: null | QuotedPost
    replied?: null | QuotedPost
    repostedBy?: null | PostAuthor
  }
>(post: Post, loader: LoaderName | undefined): WithHandles<Post> {
  let { quoted, replied } = post
  // Refresh drops the author equal to the feed, like on self-repost
  let author = post.author ?? post.repostedBy
  return {
    ...post,
    ...(author && { author: toCardAuthor(author, loader) }),
    ...(quoted && { quoted: toCardQuoted(quoted, loader) }),
    ...(replied && { replied: toCardQuoted(replied, loader) })
  } as WithHandles<Post>
}

export type ReaderPost = WithHandles<ReaderPostWith<ReaderMedia[]>>

/**
 * The card of not yet added feed’s post. Keeps `origin` to open the post
 * popup without the database.
 */
export type PreviewPost = WithHandles<
  {
    loader: LoaderName
    media: ReaderMedia[]
    origin: OriginPost
    reacted?: ReactedPost
    threadPosition: number
    threadSize: number
  } & Omit<OriginPost, 'full' | 'intro' | 'media' | 'url'> &
    PostCardText
>

/**
 * How much of the article the card shows, in chars of text.
 */
const INTRO_MIN = 300
const INTRO_MAX = 500

export function addPost(posts: NewPost[]): Promise<string[]>
export function addPost(fields: NewPost): Promise<string>
export function addPost(
  fields: NewPost | NewPost[]
): Promise<string[] | string> {
  return getTables().posts.create(fields)
}

export function getPost(postId: string): SqlStore<PostValue | undefined> {
  return getTables().posts.row(postId)
}

export function loadPost(postId: string): Promise<PostValue | undefined> {
  return getTables().posts.get(postId)
}

export function loadPostByUrl(url: string): Promise<PostValue | undefined> {
  return getTables().posts.load`WHERE "url" = ${url} LIMIT 1`.then(
    rows => rows[0]
  )
}

/**
 * Telegram loader takes the username from this link to load files of channels,
 * which user does not follow anymore.
 */
export async function loadLaterLinkByMedia(
  url: string
): Promise<null | string | undefined> {
  let json = JSON.stringify(url)
  let rows = await getCrdt().select<{ link: null | string }>`
    SELECT CASE ${url}
      WHEN "author" ->> 'avatar' THEN "author" ->> 'url'
      WHEN "repostedBy" ->> 'avatar' THEN "repostedBy" ->> 'url'
      ELSE "url" END AS "link"
    FROM "posts" INDEXED BY "posts_later_id"
    WHERE "later" IS NOT NULL AND (
      ${url} IN ("author" ->> 'avatar', "repostedBy" ->> 'avatar')
      OR instr("media", ${json}) OR instr("preview", ${json})
    )
    LIMIT 1
  `
  return rows[0]?.link
}

export function loadPosts(): Promise<PostValue[]> {
  return getTables().posts.load`ORDER BY "publishedAt" DESC`
}

/**
 * Posts for the export file, in chunks, to not keep all of them in memory.
 * Without posts of protected feeds, since their authors forbid to save them,
 * and posts, which must disappear.
 */
export function loadPostsForExport(
  limit: number,
  offset: number
): Promise<PostValue[]> {
  return getTables().posts.load`
    WHERE "expiresAt" IS NULL AND ("feedId" IS NULL OR "feedId" NOT IN (
      SELECT "id" FROM "feeds" WHERE "protected" IS TRUE
    ))
    ORDER BY "publishedAt" DESC LIMIT ${limit} OFFSET ${offset}
  `
}

export function loadPostsById(ids: string[]): Promise<PostValue[]> {
  return getTables().posts.load`
    WHERE "id" IN (SELECT "value" FROM json_each(${JSON.stringify(ids)}))
  `
}

export function loadPostsByFeed(feedId: string): Promise<PostValue[]> {
  return getTables().posts.load`
    WHERE "feedId" = ${feedId} ORDER BY "publishedAt" DESC
  `
}

/**
 * All posts of the thread in the order of writing. Thread added to Read later
 * by a link has no source.
 */
export function loadThreadPosts(
  sourceId: null | string | undefined,
  threadId: string
): Promise<PostValue[]> {
  if (!sourceId) {
    // Without INDEXED BY SQLite reads all posts by the publishedAt index
    return getTables().posts.load`
      INDEXED BY "posts_later_id"
      WHERE "threadId" = ${threadId} AND "later" IS NOT NULL
        AND "author" ->> 'feedId' IS NULL AND "author" ->> 'accountId' IS NULL
      ORDER BY "publishedAt" ASC, "id" ASC
    `
  }
  // OR of JSON fields makes SQLite read all posts, UNION uses an index per part
  return getTables().posts.load`
    WHERE "id" IN (
      SELECT "id" FROM "posts"
      WHERE "feedId" = ${sourceId} AND "threadId" = ${threadId}
      UNION
      SELECT "id" FROM "posts"
      WHERE "accountId" = ${sourceId} AND "threadId" = ${threadId}
      UNION
      SELECT "id" FROM "posts" INDEXED BY "posts_later_id"
      WHERE "later" IS NOT NULL AND "threadId" = ${threadId}
        AND ${sourceId} IN ("author" ->> 'feedId', "author" ->> 'accountId')
    )
    ORDER BY "publishedAt" ASC, "id" ASC
  `
}

/**
 * Origin IDs of feed’s posts to not add the same post twice, if the previous
 * refresh was stopped in the middle of the feed’s pagination.
 */
export function loadPostOriginIdsByFeed(feedId: string): Promise<string[]> {
  return getCrdt().select<{
    originId: string
  }>`SELECT "originId" FROM "posts" WHERE "feedId" = ${feedId}`.then(rows =>
    rows.map(row => row.originId)
  )
}

/**
 * Read posts are deleted, but the source still has them. The log deletes
 * a post with the same ID again by the tombstone, but user will see it.
 */
export async function onlyNewPosts<Post extends { id: string }>(
  posts: Post[]
): Promise<Post[]> {
  if (posts.length === 0) return posts
  let skip = new Set<string>()
  await getClient().log.each({ index: 'tombstone' }, action => {
    if (action.type === 'posts/deleted') {
      for (let [id] of parseCrdtRows(action)) skip.add(id)
    }
  })
  let existing = await getCrdt().select<{ id: string }>`
    SELECT "id" FROM "posts" WHERE "id" IN (
      SELECT "value" FROM json_each(${JSON.stringify(posts.map(i => i.id))})
    )
  `
  for (let { id } of existing) skip.add(id)
  return posts.filter(post => !skip.has(post.id))
}

/**
 * Like `loadPostOriginIdsByFeed()` for the home timeline, which puts posts
 * to the virtual feeds too.
 */
export function loadPostOriginIdsByAccount(
  accountId: string
): Promise<string[]> {
  return getCrdt().select<{ originId: string }>`
      SELECT "originId" FROM "posts" WHERE "accountId" = ${accountId}
        OR "feedId" IN (
          SELECT "id" FROM "feeds" WHERE "accountId" = ${accountId}
        )
    `.then(rows => rows.map(row => row.originId))
}

export function hasUnreadPosts(
  reading: PostValue['reading'],
  target: { categoryId?: string; feedId?: string } = {}
): Promise<boolean> {
  let crdt = getCrdt()
  let rows: Promise<unknown[]>
  if (target.feedId) {
    rows = crdt.select`
      SELECT "id" FROM "posts"
      WHERE "reading" = ${reading} AND "read" = 0 AND "merged" = 0
        AND "feedId" = ${target.feedId}
      LIMIT 1
    `
  } else if (target.categoryId) {
    rows = crdt.select`
      SELECT "posts"."id" FROM "posts"
      LEFT JOIN "feeds" ON "feeds"."id" = "posts"."feedId"
      LEFT JOIN "accounts"
        ON "accounts"."id" = COALESCE("posts"."accountId", "feeds"."accountId")
      WHERE "posts"."reading" = ${reading} AND "posts"."read" = 0
        AND "posts"."merged" = 0
        AND COALESCE("feeds"."categoryId", "accounts"."categoryId")
          = ${target.categoryId}
      LIMIT 1
    `
  } else {
    rows = crdt.select`
      SELECT "id" FROM "posts"
      WHERE "reading" = ${reading} AND "read" = 0 AND "merged" = 0 LIMIT 1
    `
  }
  return rows.then(list => list.length > 0)
}

export function deletePost(postId: string[] | string): Promise<void> {
  return getTables().posts.delete(postId)
}

export async function deleteFastPostsBefore(time: number): Promise<void> {
  let rows = await getCrdt().select<{ id: string }>`
    SELECT "id" FROM "posts" WHERE "reading" = 'fast' AND "sortedAt" < ${time}
  `
  if (rows.length > 0) await deletePost(rows.map(row => row.id))
}

export async function deleteExpiredPosts(): Promise<void> {
  let rows = await getCrdt().select<{ id: string }>`
    SELECT "id" FROM "posts" WHERE "expiresAt" <= ${nowInSeconds()}
  `
  if (rows.length > 0) await deletePost(rows.map(row => row.id))
}

const HISTORY_SECONDS = 86400

async function deleteReadPostsBefore(time: number): Promise<void> {
  let rows = await getCrdt().select<{ id: string }>`
    SELECT "id" FROM "posts"
    WHERE "reading" IN ('fast', 'slow') AND "read" IN (1, 2)
      AND COALESCE("readAt", 0) < ${time}
  `
  if (rows.length > 0) await deletePost(rows.map(row => row.id))
}

/**
 * Read posts from old versions have no time and are deleted at once.
 */
export function deleteOldReadPosts(): Promise<void> {
  return deleteReadPostsBefore(nowInSeconds() - HISTORY_SECONDS)
}

export function clearHistory(): Promise<void> {
  return deleteReadPostsBefore(nowInSeconds() + 1)
}

export type HistoryPost = {
  feedTitle: null | string
} & Pick<
  PostValue,
  | 'feedId'
  | 'full'
  | 'id'
  | 'intro'
  | 'originId'
  | 'publishedAt'
  | 'reading'
  | 'title'
  | 'url'
>

/**
 * Posts, which user read on any device during the last day, from the last
 * read one. One more post than the limit tells that there are older posts.
 */
export function getHistory(limit: number): SqlStore<HistoryPost[]> {
  return getDatabase().store<HistoryPost>`
    SELECT "posts"."id", "posts"."feedId", "posts"."originId",
      "posts"."publishedAt", "posts"."reading", "posts"."title",
      "posts"."url", NULLIF("posts"."intro", '') AS "intro",
      CASE WHEN COALESCE("posts"."title", '') = ''
        AND COALESCE("posts"."intro", '') = ''
        THEN "posts"."full" END AS "full",
      COALESCE("feeds"."title", "posts"."author" ->> 'title') AS "feedTitle"
    FROM "posts"
    LEFT JOIN "feeds" ON "feeds"."id" = "posts"."feedId"
    WHERE "posts"."reading" IN ('fast', 'slow') AND "posts"."read" IN (1, 2)
      AND "posts"."merged" = 0
      AND "posts"."readAt" >= ${nowInSeconds() - HISTORY_SECONDS}
    ORDER BY "posts"."readAt" DESC, "posts"."sortedAt" DESC, "posts"."id" DESC
    LIMIT ${limit + 1}
  `
}

export function changePost(
  postId: string[] | string,
  changes: PostChanges
): Promise<void> {
  return getTables().posts.update(postId, changes)
}

let readListener: ((postIds: string[]) => Promise<void>) | undefined

/**
 * Read sync with services listens for posts, which user read here.
 */
export function onPostsRead(
  listener: (postIds: string[]) => Promise<void>
): void {
  readListener = listener
}

/**
 * Readers show the thread as a single post, so the whole thread is read
 * with it.
 */
export async function changeRead(
  postIds: string[],
  read: boolean
): Promise<void> {
  let parts = await Promise.all(
    postIds.map(id => {
      return getCrdt().select<{ id: string }>`
        SELECT "part"."id" FROM "posts" AS "part"
        JOIN "posts" AS "shown" ON "shown"."threadId" = "part"."threadId"
          AND "shown"."feedId" IS "part"."feedId"
          AND "shown"."accountId" IS "part"."accountId"
        WHERE "shown"."id" = ${id} AND "part"."id" <> ${id}
      `
    })
  )
  // Expiring posts can’t be liked and would make the feed look worse
  let seen = await getCrdt().select<{ count: number; feedId: string }>`
    SELECT "feedId", COUNT(*) AS "count" FROM "posts"
    WHERE "feedId" IS NOT NULL AND "expiresAt" IS NULL
      AND ("read" = 0) = ${read ? 1 : 0} AND "id" IN (
        SELECT "value" FROM json_each(${JSON.stringify(postIds)})
      )
    GROUP BY "feedId"
  `
  let ids = [...postIds, ...parts.flat().map(part => part.id)]
  await changePost(
    ids,
    read ? { read: 1, readAt: nowInSeconds() } : { read: 0 }
  )
  for (let { count, feedId } of seen) trackSeen(feedId, read ? count : -count)
  if (read) {
    await raiseMaxSeen(seen.map(i => i.feedId))
    await readListener?.(ids)
  }
}

/**
 * Card and post popup call it on every reaction change and save the result
 * to both the read state and `readByDislike`. `undefined` keeps both.
 */
export function getReadOnDislike(
  read: boolean,
  readByDislike: boolean,
  disliked: boolean
): boolean | undefined {
  if (disliked && !read) return true
  if (!disliked && readByDislike) return false
  return undefined
}

export function getPostId(sourceId: string, origin: OriginPost): string {
  return getStableId(
    `${sourceId} ${origin.originId || origin.url || origin.id}`
  )
}

/**
 * Show the thread in the feed preview like readers do: on the place of its
 * newest post with the content of its first post. Parts without the loaded
 * previous post stay as separated posts.
 */
export function collapseThreads(posts: readonly OriginPost[]): OriginPost[] {
  let byOrigin = new Map(posts.map(post => [post.originId, post]))
  function findStart(post: OriginPost): OriginPost {
    let parent = post.selfReplyTo && byOrigin.get(post.selfReplyTo)
    return parent ? findStart(parent) : post
  }
  let parts = new Map<OriginPost, OriginPost[]>()
  for (let post of posts) {
    let start = findStart(post)
    if (start !== post) parts.set(start, [...(parts.get(start) ?? []), post])
  }
  let placed = new Set<OriginPost>()
  let result: OriginPost[] = []
  for (let post of posts) {
    let start = findStart(post)
    if (placed.has(start)) continue
    placed.add(start)
    let threadParts = parts.get(start)
    if (threadParts) {
      result.push({
        ...start,
        threadParts: threadParts.toSorted(
          (a, b) => (a.publishedAt ?? 0) - (b.publishedAt ?? 0)
        )
      })
    } else {
      result.push(start)
    }
  }
  return result
}

export type ReaderPostRow = Pick<PostValue, 'mediaSizes'> &
  ReaderPostWith<PostValue['media']>

export function toReaderPost(row: ReaderPostRow): ReaderPost {
  let { mediaSizes, ...post } = getTables().posts.parseRow(row)
  return addHandles(
    { ...post, media: addMediaSizes(post.media, mediaSizes) },
    post.loader
  )
}

export function toPreviewPost(
  origin: OriginPost,
  loader: LoaderName
): PreviewPost {
  let url = origin.url ?? null
  let text: PostCardText = origin.intro
    ? {
        full: null,
        intro: origin.intro,
        more: origin.full && origin.full !== origin.intro ? 1 : 0,
        url
      }
    : { full: origin.full ?? null, intro: null, more: 0, url }
  return addHandles(
    {
      ...origin,
      ...text,
      loader,
      media: addMediaSizes(origin.media, origin.mediaSizes),
      origin,
      threadPosition: 1,
      threadSize: (origin.threadParts?.length ?? 0) + 1
    },
    loader
  )
}

/**
 * Reposts have the time of the repost in `sortedAt`.
 */
export function getSortedAt(post: {
  publishedAt?: null | number
  sortedAt?: number
}): number | undefined {
  let time = post.sortedAt ?? post.publishedAt ?? undefined
  return time && Math.min(time, nowInSeconds())
}

export function getSourceId(source: PostSource): string {
  return 'feedId' in source ? source.feedId : source.accountId
}

export function processOriginPost(
  origin: OriginPost,
  source: PostSource,
  reading: PostValue['reading']
): { id: string } & NewPost {
  let publishedAt = origin.publishedAt ?? nowInSeconds()
  let post = {
    ...origin,
    ...source,
    id: getPostId(getSourceId(source), origin),
    publishedAt,
    reading,
    sortedAt: getSortedAt({ ...origin, publishedAt })!
  }
  // It is a state of the feed, not a column of the post
  delete post.protected
  return post
}

/**
 * The intro’s DOM and `true` when the article has more text than the intro.
 * Node instead of string, so the render will not parse and sanitize it again.
 */
export function getPostIntro(
  post: Pick<ReaderPost, 'threadPosition' | 'threadSize'> & PostCardText
): [Element, boolean] {
  let intro = sanitizeDOM(post.intro ?? post.full ?? '')
  let cut = truncateDOM(intro, INTRO_MIN, INTRO_MAX)
  if (!cut && post.more === 1) appendMoreMarker(intro)
  addThreadMarker(intro, post)
  return [intro, cut || post.more === 1]
}

export const revealedMedia = atom<ReadonlySet<string>>(new Set())

export function revealMedia(media: PostMedia[]): void {
  let urls = media.filter(i => i.sensitive).map(i => i.url)
  if (urls.every(url => revealedMedia.get().has(url))) return
  revealedMedia.set(new Set([...revealedMedia.get(), ...urls]))
}
export const downloadedMedia = atom<ReadonlySet<string>>(new Set())

export function setMediaDownloaded(url: string, downloaded: boolean): void {
  let current = downloadedMedia.get()
  if (current.has(url) === downloaded) return
  let next = new Set(current)
  if (downloaded) next.add(url)
  else next.delete(url)
  downloadedMedia.set(next)
}

export function waitsClick(
  media: PostMedia,
  saveData: boolean,
  loaded: ReadonlySet<string>
): boolean {
  if (loaded.has(media.url)) return false
  if (saveData) {
    return media.type.startsWith('image') || media.type.startsWith('video')
  }
  // Some clients get video with loader’s own URL schema only as a whole file,
  // so it is not downloaded before user asks to play it
  return (
    media.type.startsWith('video') &&
    !media.type.endsWith(';mode=gif') &&
    isLoaderMedia(media.url)
  )
}

/**
 * Video shows its poster. Data saver shows only files,
 * which the user already downloaded.
 */
export function getMediaPreview(
  media: PostMedia,
  saveData: boolean,
  downloaded: ReadonlySet<string>
): string | undefined {
  let file = media.type.startsWith('video') ? media.poster : media.url
  if (!file || (saveData && !downloaded.has(file))) return undefined
  return file
}

/**
 * Text cut from the article shows only some of its images, but the rest
 * should not fill the card.
 */
export function getMediaOutsideText(
  media: ReaderMedia[],
  text: Element,
  cut: boolean
): ReaderMedia[] {
  if (cut) return media.filter(i => !i.fromText)
  let shown = new Set([...text.querySelectorAll('img')].flatMap(getImageUrls))
  return media.filter(i => !shown.has(i.url))
}

function toOneLine(text: string): string {
  return text.replace(/\s*\n\s*/g, ' ')
}

export function getPostTitle(post: PostContent): string {
  if (post.title) {
    return stripHTML(post.title)
  } else if (post.intro) {
    return toOneLine(truncateText(stripHTML(post.intro), 40, 80))
  } else if (post.full) {
    return toOneLine(truncateText(stripHTML(post.full), 40, 80))
  } else if (post.publishedAt) {
    return formatter(locale)
      .get()
      .time(new Date(post.publishedAt * 1000))
  } else {
    return stripHTML(post.originId)
  }
}

let testPostId = 0

export function testPost(post: Partial<PostValue> = {}): PostValue {
  testPostId += 1
  return {
    accountId: null,
    author: null,
    expiresAt: null,
    feedId: 'feed-1',
    full: null,
    id: `post-${testPostId}`,
    intro: `Post ${testPostId}`,
    lang: null,
    later: null,
    loaderData: null,
    media: null,
    mediaSizes: null,
    merged: false,
    originId: `test-${testPostId}`,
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
    sortedAt: post.publishedAt ?? 1000,
    story: null,
    threadId: null,
    title: null,
    unsupported: null,
    updatedAt: null,
    url: `http://example.com/${testPostId}`,
    warning: null,
    ...post
  }
}

function countPosts(
  reading: PostValue['reading']
): ReadableAtom<number | undefined> {
  return lazyDbQuery(
    db => db.store<{ total: number }>`
      SELECT COUNT(*) AS "total" FROM "posts"
      WHERE "reading" = ${reading} AND "read" IN (0, 1)
    `,
    rows => rows[0]!.total
  )
}

export const fastPostsCount = countPosts('fast')

export const slowPostsCount = countPosts('slow')

export function uniqueMedia(media: PostMedia[]): PostMedia[] | undefined {
  if (media.length === 0) return undefined
  let unique = new Map<string, PostMedia>()
  // Feeds repeat the same file in enclosure and MRSS with different details
  for (let i of media) unique.set(i.url, { ...i, ...unique.get(i.url) })
  return [...unique.values()]
}

export function isRoundVideo(media: PostMedia): boolean {
  return media.type.endsWith(';mode=round')
}

export function isSticker(media: PostMedia): boolean {
  return media.type.endsWith(';mode=sticker')
}

export function isPhoto(media: PostMedia): boolean {
  return media.type.startsWith('image') && !isSticker(media)
}

export function addMediaSizes(
  media: null | PostMedia[] | undefined,
  sizes: (MediaSize | null)[] | null | undefined
): ReaderMedia[] {
  return (media ?? []).map((item, index) => {
    let size = sizes?.[index]
    return size ? { ...item, size } : item
  })
}

/**
 * Saved threads are counted by SQL, quoted posts have signals from loaders.
 */
function addThreadMarker(
  text: Element,
  thread: null | PostSignals | undefined
): void {
  let position = thread?.threadPosition
  let size = thread?.threadSize
  if (position && size && size > 1) addMarker(text, `${position}/${size}`)
}

export function getQuotedText(quoted: QuotedPost, cut: boolean): Element {
  let text = sanitizeDOM(quoted.full ?? '')
  if (cut) truncateDOM(text, INTRO_MIN, INTRO_MAX)
  addThreadMarker(text, quoted.signals)
  return text
}
