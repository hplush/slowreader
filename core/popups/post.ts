import lz from 'lz-string'
import {
  atom,
  computed,
  onMount,
  type ReadableAtom,
  type WritableAtom
} from 'nanostores'

import { getUserPostUrls, loadAccount } from '../account.ts'
import {
  isRemoteError,
  NotFoundError,
  UserFacingError,
  warn
} from '../errors.ts'
import { type FeedValue, loadFeed, loadFeedByUrl } from '../feed.ts'
import { formatDuration, formatPublishedAt, i18nFormat } from '../format.ts'
import {
  downloadFullText,
  isFullTextDownloaded,
  toFullTextChanges
} from '../full-text.ts'
import {
  deleteFromLater,
  getPageAuthor,
  loadSavedSource,
  moveToLaterById,
  returnFromLaterById,
  saveOriginForLater,
  withoutFeedAuthor
} from '../later.ts'
import { createDownloadTask } from '../lib/download.ts'
import { runWhenIdle } from '../lib/idle.ts'
import { storeFromQuery, viewOf } from '../lib/stores.ts'
import { COACH_FEED } from '../loader/coach.ts'
import {
  findPostLoader,
  isLoaderName,
  isWebFeed,
  type Loader,
  type LoaderName,
  loaders
} from '../loader/index.ts'
import { commonMessages, postMessages } from '../messages/index.ts'
import {
  addHandles,
  changePost,
  changeRead,
  getPost,
  getReadOnDislike,
  loadPost,
  loadPostByUrl,
  loadThreadPosts,
  type OriginPost,
  type PostValue,
  type PreviewPost
} from '../post.ts'
import {
  getPostReaction,
  getReaction,
  loadReactedByUrl,
  loadSavedReacted,
  type PostReaction,
  type ReactedPost,
  toUnsavedReacted,
  trackInterest
} from '../reactions.ts'
import { closeLastPopup } from '../router.ts'
import { markReadOn } from '../settings.ts'
import { loadPreviewThread, loadThreadByUrl, updateThread } from '../thread.ts'
import { type CreatedLoadedPopup, definePopup } from './common.ts'

/**
 * Post with URL is opened by URL to load it from the network,
 * when the post is not saved or was already deleted from the database.
 */
export function getPostPopupParam(
  post:
    | { feedId: null | string; id: string; url?: null | string }
    | Pick<PreviewPost, 'loader' | 'origin'>,
  autoread = false
): string {
  if ('origin' in post) {
    let url = post.origin.url
    if (url && canOpenPostUrl(url)) return url
    let data = lz.compressToEncodedURIComponent(JSON.stringify(post.origin))
    return `data:${post.loader}:${data}`
  } else {
    let url = post.url && canOpenPostUrl(post.url) ? post.url : undefined
    if (autoread) {
      return `read:${url ?? post.id}`
    } else {
      return url ?? `id:${post.id}`
    }
  }
}

function isSlowPostPopupParam(
  post: Parameters<typeof getPostPopupParam>[0]
): boolean {
  if (!('origin' in post)) return false
  let { full, intro, url } = post.origin
  if (url && canOpenPostUrl(url)) return false
  return (full?.length ?? 0) + (intro?.length ?? 0) > 2000
}

/**
 * Compression of a long not saved post into the link freezes the page,
 * so such link is empty at first and is built in idle time while the card
 * with the link is shown.
 */
export function getPostPopupParamStore(
  post: Parameters<typeof getPostPopupParam>[0],
  autoread = false
): ReadableAtom<string | undefined> {
  if (!isSlowPostPopupParam(post)) {
    return atom(getPostPopupParam(post, autoread))
  }
  let $param = atom<string | undefined>()
  onMount($param, () => {
    return runWhenIdle(() => {
      $param.set(getPostPopupParam(post))
    })
  })
  return $param
}

export function canOpenPostUrl(url: string): boolean {
  return url.startsWith('https:') && !!findPostLoader(url)
}

export function loadPopupPost(param: string): Promise<PostValue | undefined> {
  let target = param.replace(/^read:/, '')
  if (target.startsWith('https:')) {
    return loadPostByUrl(target)
  } else if (target.startsWith('id:') || target !== param) {
    return loadPost(target.replace(/^id:/, ''))
  } else {
    return Promise.resolve(undefined)
  }
}

async function loadNetworkReacted(
  post: OriginPost
): Promise<ReactedPost | undefined> {
  if (!post.url || post.expiresAt) return undefined
  let reacted = await loadReactedByUrl(post.url)
  if (reacted) return reacted
  let { author, ...withoutAuthor } = post
  let feed = author?.url && (await loadFeedByUrl(author.url))
  // Feed’s posts have no author equal to the feed
  return feed ? toUnsavedReacted(feed.id, withoutAuthor) : undefined
}

export type PostExtractStatus =
  | { error: unknown; status: 'failed' }
  | { status: 'done' }
  | { status: 'downloading' }
  | { status: 'ready' }

/**
 * Reposts from old versions have the repost’s date in `publishedAt`,
 * so the thread start can be after its parts.
 */
function startFirst(posts: PostValue[], threadId: string): PostValue[] {
  return posts.toSorted(
    (a, b) => Number(b.originId === threadId) - Number(a.originId === threadId)
  )
}

export const post = definePopup('post', async loader => {
  let $post: ReadableAtom<OriginPost | PostValue>
  let $feed: ReadableAtom<FeedValue> | undefined
  let service: LoaderName | undefined
  let read: undefined | WritableAtom<boolean>

  let target = loader.replace(/^read:/, '')
  let stored = await loadPopupPost(loader)

  let task = createDownloadTask()
  // The whole thread from its start, the shown post could be in the middle
  let $parts = atom<(OriginPost | PostValue)[]>([])
  let updating: Promise<(OriginPost | PostValue)[]> | undefined
  let reacted: ReactedPost | undefined
  if (stored) {
    $post = storeFromQuery(getPost(stored.id), stored, row => row)
    if (stored.feedId && stored.feedId !== COACH_FEED && !stored.expiresAt) {
      reacted = await loadSavedReacted({
        feedId: stored.feedId,
        id: stored.id,
        url: stored.url
      })
      trackInterest(reacted, 'open')
    }
  } else if (target.startsWith('https:')) {
    service = findPostLoader(target)
    if (!service) throw new NotFoundError()
    let postLoader: Loader = loaders[service]
    let $byUrl = atom(await postLoader.getPostByUrl!(task, target))
    reacted = await loadNetworkReacted({ ...$byUrl.get(), url: target })
    updating = loadThreadByUrl(task, postLoader, {
      ...$byUrl.get(),
      url: target
    })
    $post = $byUrl
  } else if (loader.startsWith('data:')) {
    let [, name = '', data = ''] = loader.split(':')
    if (!isLoaderName(name)) throw new NotFoundError()
    service = name
    let preview: OriginPost
    try {
      preview = JSON.parse(
        lz.decompressFromEncodedURIComponent(data)
      ) as OriginPost
    } catch {
      throw new NotFoundError()
    }
    $post = atom(preview)
    $parts.set([preview, ...(preview.threadParts ?? [])])
    reacted = await loadNetworkReacted(preview)
    let postLoader: Loader = loaders[service]
    if (preview.url && postLoader.getPostByUrl) {
      // Preview has no parts of reposted threads
      updating = loadPreviewThread(task, postLoader, preview.url).then(thread =>
        thread.map(part => (part.url === preview.url ? preview : part))
      )
    }
  } else {
    throw new NotFoundError()
  }

  let unbindPost = (): void => {}
  let unbindRead = (): void => {}
  let readByDislike = false
  if (stored && !stored.later && loader.startsWith('read:')) {
    let id = stored.id
    read = atom(false)
    unbindPost = $post.subscribe(value => {
      read!.set('read' in value && value.read > 0)
    })
    unbindRead = read.listen(async value => {
      readByDislike = false
      let current = $post.get()
      if ('read' in current && current.read > 0 !== value) {
        await changeRead([id], value)
      }
    })
  }

  let later: WritableAtom<boolean>
  let $laterLocked: ReadableAtom<boolean>
  let $laterSaving = atom(false)
  let $removing = atom(false)
  function saveLater(job: () => Promise<void>): void {
    $laterSaving.set(true)
    void job().finally(() => {
      $laterSaving.set(false)
    })
  }
  let source = stored?.later ? await loadSavedSource(stored) : undefined
  if (stored) {
    let $stored = $post as ReadableAtom<PostValue>
    later = viewOf(
      $stored,
      value => !!value.later,
      value => {
        let current = $stored.get()
        if ($laterSaving.get() || value === !!current.later) return
        saveLater(async () => {
          if (value) {
            await moveToLaterById(current.id)
          } else if (!(await returnFromLaterById(current.id, !!stored.later))) {
            closeLastPopup()
          }
        })
      }
    )
    $laterLocked = computed($stored, value => {
      return !!value.later && !!stored.later && !source
    })
  } else {
    let $saved = atom(false)
    later = viewOf(
      $saved,
      saved => saved,
      value => {
        if (!value || $saved.get()) return
        $saved.set(true)
        saveLater(() => saveOriginForLater($post.get() as OriginPost))
      }
    )
    $laterLocked = $saved
  }

  let $reaction: ReadableAtom<PostReaction> = reacted
    ? storeFromQuery(getReaction(reacted.id), 'none', getPostReaction)
    : atom('none')

  let postValue = $post.get()
  if ('feedId' in postValue) {
    // Post in Read later keeps its source in the author
    let feedId = postValue.feedId ?? postValue.author?.feedId
    let accountId = postValue.accountId ?? postValue.author?.accountId
    let feedValue = postValue.feedId
      ? await loadFeed(postValue.feedId)
      : source?.feed
    if (feedValue) $feed = atom(feedValue)
    let account = postValue.accountId
      ? await loadAccount(postValue.accountId)
      : source?.account
    service = feedValue?.loader ?? account?.service
    let threadId = postValue.threadId ?? postValue.originId
    if (postValue.threadId) {
      $parts.set(
        startFirst(
          await loadThreadPosts(feedId ?? accountId, threadId),
          threadId
        )
      )
    }
    // Refresh could save the reposted thread start without its parts
    if (
      feedValue &&
      (postValue.threadId || (postValue.repostedBy && !postValue.replied))
    ) {
      updating = updateThread(task, feedValue, postValue).then(posts =>
        startFirst(posts, threadId)
      )
    }
  }
  let $extractStatus = atom<PostExtractStatus | undefined>(
    stored?.url &&
      service &&
      isWebFeed(service) &&
      !$feed?.get().extract &&
      !isFullTextDownloaded(stored)
      ? { status: 'ready' }
      : undefined
  )

  updating
    ?.then(parts => {
      $parts.set(parts)
    })
    // Offline or closed popup still shows saved parts
    .catch(() => {})

  function withShown(
    part: OriginPost | PostValue,
    shown: OriginPost | PostValue
  ): OriginPost | PostValue {
    return part.id === shown.id ? shown : part
  }

  let $start = computed([$parts, $post], (parts, shown) => {
    return withShown(parts[0] ?? shown, shown)
  })

  let $publishedAt = computed(
    [$start, commonMessages, i18nFormat],
    (value, common, format) => {
      return value.publishedAt
        ? formatPublishedAt(common, format, value.publishedAt)
        : undefined
    }
  )

  let $thread = computed(
    [$parts, $post, $start, i18nFormat, postMessages, commonMessages],
    (parts, shown, first, format, t, common) => {
      function formatAfterFirst(
        part: OriginPost | PostValue
      ): string | undefined {
        if (!part.publishedAt || !first.publishedAt) return undefined
        let diff = Math.round(part.publishedAt - first.publishedAt)
        // Reposts from old versions have the repost’s date in `publishedAt`
        if (diff < 0) return undefined
        if (diff === 0) return t.rightAfter
        return t.afterFirst({ time: formatDuration(format, diff) })
      }
      return parts.slice(1).map(part => ({
        ...addHandles(withShown(part, shown), service),
        afterFirstText: formatAfterFirst(part),
        publishedAtText: part.publishedAt
          ? formatPublishedAt(common, format, part.publishedAt)
          : undefined
      }))
    }
  )

  return {
    destroy() {
      task.destroy()
      unbindPost()
      unbindRead()
    },
    async extract(): Promise<boolean> {
      let current = $post.get() as PostValue
      $extractStatus.set({ status: 'downloading' })
      try {
        let full = await downloadFullText(task, current.url!)
        await changePost(current.id, toFullTextChanges(current, full))
        $extractStatus.set({ status: 'done' })
        return true
      } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') return false
        if (!UserFacingError.is(e) && !isRemoteError(e)) {
          warn(e)
        }
        $extractStatus.set({ error: e, status: 'failed' })
        return false
      }
    },
    extractStatus: $extractStatus,
    feed: $feed,
    later,
    laterLocked: $laterLocked,
    laterSaving: $laterSaving,
    loader: service,
    page: computed($post, getPageAuthor),
    post: computed($start, value => {
      let feedRow = $feed || getPageAuthor(value)
      return addHandles(feedRow ? withoutFeedAuthor(value) : value, service)
    }),
    publishedAt: $publishedAt,
    reacted,
    reaction: $reaction,
    read,
    readOnDislike(disliked: boolean): void {
      let current = $post.get()
      if (!read || ('later' in current && current.later)) return
      let next = getReadOnDislike(read.get(), readByDislike, disliked)
      if (next === undefined) return
      read.set(next)
      readByDislike = next
    },
    async remove() {
      $removing.set(true)
      try {
        await deleteFromLater($post.get() as PostValue)
        closeLastPopup()
      } finally {
        $removing.set(false)
      }
    },
    removing: $removing,
    seen(): void {
      if (markReadOn.get() === 'open') read?.set(true)
    },
    thread: $thread,
    userPostUrl: getUserPostUrls(),
    viewerSource: computed($start, start => {
      return stored && start.id === stored.id
        ? getPostPopupParam(stored)
        : undefined
    }),
    whole: !!service && !isWebFeed(service)
  }
})

export type PostPopup = CreatedLoadedPopup<typeof post>
