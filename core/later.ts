import { nanoid } from 'nanoid'
import { atom, computed, type ReadableAtom } from 'nanostores'

import { loadAccount } from './account.ts'
import {
  isRemoteError,
  NotFoundError,
  UnexpectedError,
  UserFacingError,
  warn
} from './errors.ts'
import {
  type FeedValue,
  getFeedReading,
  loadFeed,
  loadFeedByUrl
} from './feed.ts'
import { downloadArticle } from './full-text.ts'
import { nowInSeconds } from './lib/date.ts'
import { createDownloadTask, type DownloadTask } from './lib/download.ts'
import { isOnline } from './lib/network.ts'
import { findMediaInText, findSiteIcon } from './loader/common.ts'
import { findPostLoader, loaders } from './loader/index.ts'
import { laterMessages } from './messages/index.ts'
import {
  addPost,
  changeRead,
  deletePost,
  loadPost,
  loadPostByUrl,
  loadThreadPosts,
  type NewPost,
  type OriginPost,
  type PostAuthor,
  type PostValue,
  type ReaderPost,
  type ReaderPostRow,
  toReaderPost,
  uniqueMedia
} from './post.ts'
import { trackInterest } from './reactions.ts'
import {
  type AccountValue,
  getCrdt,
  getDatabase,
  getTables,
  lazyDbQuery,
  type PostChanges
} from './schema.ts'
import { loadThreadByUrl } from './thread.ts'

export const laterCount = lazyDbQuery(
  // SQLite scans all posts for `IS NOT NULL` without the explicit index
  db => db.store<{ total: number }>`
    SELECT COUNT(*) AS "total" FROM "posts" INDEXED BY "posts_later_id"
    WHERE "later" IS NOT NULL AND "read" = 0 AND "merged" = 0
  `,
  rows => rows[0]!.total
)

/**
 * Read later has no pages: it changes on every saved or moved post.
 */
export function loadLaterPosts(): ReadableAtom<ReaderPost[] | undefined> {
  let store = getDatabase().store<ReaderPostRow>`
      SELECT "id", "media", "mediaSizes", "originId", "paid",
        "publishedAt", "sortedAt", "later", "read", "title", "url",
        "feedId", "author",
        (SELECT "protected" FROM "feeds"
          WHERE "feeds"."id" = "posts"."feedId") AS "protected",
        "preview", "quoted", "lang", "poll", "replied",
        "repostedBy", "threadId", "unsupported", "warning",
        (SELECT COUNT(*) FROM "posts" AS "thread"
          WHERE "thread"."later" IS NOT NULL
            AND "thread"."threadId" = "posts"."threadId"
            AND "thread"."author" ->> 'feedId' IS "posts"."author" ->> 'feedId'
            AND "thread"."author" ->> 'accountId'
              IS "posts"."author" ->> 'accountId') AS "threadSize",
        CASE WHEN "threadId" <> "originId"
          THEN (SELECT COUNT(*) FROM "posts" AS "thread"
            WHERE "thread"."later" IS NOT NULL
              AND "thread"."threadId" = "posts"."threadId"
              AND "thread"."author" ->> 'feedId' IS "posts"."author" ->> 'feedId'
              AND "thread"."author" ->> 'accountId'
                IS "posts"."author" ->> 'accountId'
              AND "thread"."publishedAt" < "posts"."publishedAt") + 1
          ELSE 1 END AS "threadPosition",
        NULLIF("intro", '') AS "intro",
        CASE WHEN COALESCE("intro", '') = '' THEN "full" END AS "full",
        COALESCE(NULLIF("intro", '') <> "full", 0) AS "more"
      FROM "posts"
      WHERE "later" IS NOT NULL AND "read" = 0 AND "merged" = 0
      ORDER BY "later" DESC, "id" DESC
    `
  return computed(store, rows => {
    return rows.status === 'ready' ? rows.value.map(toReaderPost) : undefined
  })
}

type MovedListener = (ids: string[], later: boolean) => void

let movedListeners = new Set<MovedListener>()

/**
 * Readers mark the moved posts on the page at once.
 */
export function onPostsMoved(listener: MovedListener): () => void {
  movedListeners.add(listener)
  return () => {
    movedListeners.delete(listener)
  }
}

function emitMoved(ids: string[], later: boolean): void {
  for (let listener of movedListeners) listener(ids, later)
}

type LaterSource = { accountId: string } | { feedId: string }

function cleanAuthor(author: PostAuthor): PostAuthor {
  return {
    ...(author.avatar && { avatar: author.avatar }),
    title: author.title,
    ...(author.url && { url: author.url })
  }
}

function toAuthor(
  part: PostValue,
  feed: FeedValue | undefined,
  source: LaterSource
): null | PostAuthor {
  if (part.author) return { ...part.author, ...source }
  if (feed) {
    return {
      ...source,
      ...(feed.avatar && { avatar: feed.avatar }),
      loader: feed.loader,
      title: feed.title,
      url: feed.url
    }
  }
  return null
}

/**
 * One write for all parts of the thread with the same author, since every
 * write re-runs all live queries of the posts.
 */
async function updateParts(
  parts: PostValue[],
  authorOf: (part: PostValue) => null | PostAuthor,
  changes: Omit<PostChanges, 'author'>
): Promise<void> {
  let groups = new Map<string, [author: null | PostAuthor, ids: string[]]>()
  for (let part of parts) {
    let author = authorOf(part)
    let key = JSON.stringify(author)
    let group = groups.get(key) ?? [author, []]
    group[1].push(part.id)
    groups.set(key, group)
  }
  for (let [author, ids] of groups.values()) {
    await getTables().posts.update(ids, { ...changes, author })
  }
}

export async function moveToLater(post: PostValue): Promise<void> {
  // Another tab already did it
  if (post.later) {
    emitMoved([post.id], true)
    return
  }
  let sourceId = post.feedId ?? post.accountId
  if (!sourceId) throw new UnexpectedError(`Post ${post.id} has no source`)
  let source: LaterSource = post.feedId
    ? { feedId: post.feedId }
    : { accountId: sourceId }
  let feed = post.feedId ? await loadFeed(post.feedId) : undefined
  let parts = post.threadId
    ? await loadThreadPosts(sourceId, post.threadId)
    : [post]
  emitMoved(
    parts.map(part => part.id),
    true
  )
  if (!post.read) await changeRead([post.id], true)
  await updateParts(parts, part => toAuthor(part, feed, source), {
    accountId: null,
    feedId: null,
    later: nowInSeconds(),
    read: 0,
    reading: 'slow'
  })
  if (post.feedId) trackInterest(post, 'open')
}

/**
 * Card’s post misses columns and has handles in the author, so the card
 * can’t be passed to `moveToLater()`.
 */
export async function moveToLaterById(id: string): Promise<void> {
  let post = await loadPost(id)
  if (!post) throw new NotFoundError()
  await moveToLater(post)
}

function hasFeedAuthor(post: OriginPost | PostValue): post is PostValue {
  return !!post.later && !!post.author?.loader
}

/**
 * Page, which was added to Read later by link, has the site in the author.
 */
export function getPageAuthor(
  post: OriginPost | PostValue
): PostAuthor | undefined {
  return post.later && post.author?.loader === 'page' ? post.author : undefined
}

/**
 * Post, which was moved from a feed to Read later, keeps the feed
 * in the author. Screens with the post’s feed don’t need it twice.
 */
export function withoutFeedAuthor(
  post: OriginPost | PostValue
): OriginPost | PostValue {
  return hasFeedAuthor(post) ? { ...post, author: null } : post
}

type SavedSource =
  | { account: AccountValue; feed?: undefined }
  | { account?: undefined; feed: FeedValue }

/**
 * Without the source post popup shows Delete instead of Read later switch.
 */
export async function loadSavedSource(
  post: PostValue
): Promise<SavedSource | undefined> {
  let { accountId, feedId, loader, url } = post.author ?? {}
  if (feedId) {
    let feed = await loadFeed(feedId)
    // Feed, which was deleted and added again, has a new ID
    if (!feed && loader && url) feed = await loadFeedByUrl(url)
    if (feed) return { feed }
  }
  let account = accountId ? await loadAccount(accountId) : undefined
  return account && { account }
}

function loadSavedParts(post: PostValue): Promise<PostValue[]> {
  if (!post.threadId) return Promise.resolve([post])
  let sourceId = post.author?.feedId ?? post.author?.accountId
  return loadThreadPosts(sourceId, post.threadId)
}

/**
 * Post popup closes on `false`: the post had no feed to return and was deleted.
 */
export async function returnFromLater(
  post: PostValue,
  read: boolean
): Promise<boolean> {
  // Another tab already did it, and the post without a source is deleted below
  if (!post.later) {
    emitMoved([post.id], false)
    return true
  }
  let source = await loadSavedSource(post)
  let parts = await loadSavedParts(post)
  let ids = parts.map(part => part.id)
  if (source) {
    let { account, feed } = source
    let reading: PostValue['reading'] =
      feed && !post.story
        ? getFeedReading(
            feed,
            feed.accountId ? await loadAccount(feed.accountId) : undefined
          )
        : 'fast'
    await updateParts(
      parts,
      part => {
        return part.author && part.author.url !== feed?.url
          ? cleanAuthor(part.author)
          : null
      },
      {
        accountId: account ? account.id : null,
        feedId: feed ? feed.id : null,
        later: null,
        read: 0,
        reading
      }
    )
    if (read) await changeRead([post.id], true)
  } else {
    await deletePost(ids)
  }
  emitMoved(ids, false)
  return !!source
}

export async function returnFromLaterById(
  id: string,
  read: boolean
): Promise<boolean> {
  let post = await loadPost(id)
  if (!post) throw new NotFoundError()
  return returnFromLater(post, read)
}

export async function deleteFromLater(post: PostValue): Promise<void> {
  let parts = await loadSavedParts(post)
  await deletePost(parts.map(part => part.id))
}

function toLaterPost(
  origin: OriginPost,
  author: PostAuthor | undefined,
  date: number
): NewPost {
  let source = origin.author ?? author
  return {
    ...(source && {
      author: {
        ...cleanAuthor(source),
        ...(source.loader && { loader: source.loader })
      }
    }),
    full: origin.full,
    id: nanoid(),
    intro: origin.intro,
    lang: origin.lang,
    later: nowInSeconds(),
    media: origin.media,
    originId: origin.originId,
    paid: origin.paid,
    poll: origin.poll,
    preview: origin.preview,
    publishedAt: date,
    quoted: origin.quoted,
    reading: 'slow',
    replied: origin.replied,
    sortedAt: date,
    story: origin.story,
    title: origin.title,
    unsupported: origin.unsupported,
    url: origin.url,
    warning: origin.warning
  }
}

/**
 * Preview of the feed and the post by URL are not in the database,
 * but the feed’s post with the same URL could be.
 */
export async function saveOriginForLater(origin: OriginPost): Promise<void> {
  let stored = origin.url ? await loadPostByUrl(origin.url) : undefined
  if (stored) {
    await moveToLater(stored)
  } else {
    await addPost(
      toLaterPost(origin, undefined, origin.publishedAt ?? nowInSeconds())
    )
  }
}

function findLink(text: string): string | undefined {
  return text.split(/\s+/).find(word => /^https?:\/\//i.test(word))
}

function toPageUrl(input: string): string {
  let text = findLink(input) ?? input.trim()
  let url = URL.parse(/^[a-z][\w+.-]*:/i.test(text) ? text : `https://${text}`)
  // Chrome allows spaces in the domain
  if (!url || /\s/.test(text) || !/^https?:$/.test(url.protocol)) {
    throw new UserFacingError(laterMessages, 'notUrl')
  }
  return url.href
}

/**
 * Post from social network is loaded by its loader, other pages
 * by Mozilla’s Readability. Robots rules are not checked, since user asked
 * for this page like in the browser.
 */
export async function addLaterPost(
  task: DownloadTask,
  input: string
): Promise<'added' | 'already'> {
  let url = toPageUrl(input)
  let saved = await getCrdt().select`
    SELECT "id" FROM "posts"
    WHERE "later" IS NOT NULL AND "read" = 0 AND "url" = ${url}
    LIMIT 1
  `
  if (saved.length > 0) return 'already'
  let now = nowInSeconds()
  let name = findPostLoader(url)
  let loader = name && loaders[name]
  if (loader && loader.getPostByUrl) {
    let origin = { ...(await loader.getPostByUrl(task, url)), url }
    let thread = await loadThreadByUrl(task, loader, origin)
    let threadId = thread.length > 1 ? thread[0]!.originId : undefined
    // Card shows the date of adding, parts keep their order in the thread
    await addPost(
      thread.map((part, index) => ({
        ...toLaterPost(
          part,
          undefined,
          index === 0 ? now : (part.publishedAt ?? now)
        ),
        ...(threadId && { merged: index > 0, threadId })
      }))
    )
  } else {
    let article = await downloadArticle(task, url)
    let avatar = await findSiteIcon(task, url)
    await addPost(
      toLaterPost(
        {
          full: article.content,
          id: '',
          media: uniqueMedia(findMediaInText(article.content)),
          originId: url,
          title: article.title ?? url,
          url
        },
        {
          ...(avatar && { avatar }),
          loader: 'page',
          title: article.siteName ?? new URL(url).hostname,
          url: new URL('/', url).href
        },
        now
      )
    )
  }
  return 'added'
}

/**
 * Native app keeps links, which user shared from other apps, and sends them
 * on opening. There is no form to show an error, so broken page is saved
 * as a link. App sends links missing in the result again on the next opening.
 */
export async function addSharedLinks(urls: string[]): Promise<string[]> {
  let task = createDownloadTask()
  let saved: string[] = []
  for (let url of urls) {
    try {
      await addLaterPost(task, url)
    } catch (e) {
      if (!UserFacingError.is(e) && !isRemoteError(e)) warn(e)
      if (!isOnline()) break
      await addPost(
        toLaterPost(
          { id: '', media: [], originId: url, title: url, url },
          undefined,
          nowInSeconds()
        )
      )
    }
    saved.push(url)
  }
  return saved
}

export interface LaterAdding {
  add(url: Promise<string> | string): Promise<boolean>
  added: ReadableAtom<boolean>
  adding: ReadableAtom<boolean>
  already: ReadableAtom<boolean>
  destroy(): void
  failure: ReadableAtom<unknown>
}

export function createLaterAdding(): LaterAdding {
  let task = createDownloadTask()
  let $added = atom(false)
  let $adding = atom(false)
  let $already = atom(false)
  let $failure = atom<unknown>()
  return {
    async add(url) {
      $added.set(false)
      $adding.set(true)
      $already.set(false)
      $failure.set(undefined)
      try {
        let result = await addLaterPost(task, await url)
        $added.set(result === 'added')
        $already.set(result === 'already')
      } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') return false
        if (!UserFacingError.is(e) && !isRemoteError(e)) {
          warn(e)
        }
        $failure.set(e)
      } finally {
        $adding.set(false)
      }
      return $added.get()
    },
    added: $added,
    adding: $adding,
    already: $already,
    destroy() {
      task.destroy()
    },
    failure: $failure
  }
}
