import { isSameClient } from '@logux/core'
import { atom, computed, effect, map } from 'nanostores'

import {
  type AccountValue,
  addRecentFollows,
  canUseAccount,
  deletePostsReadInService,
  getAccountAuth,
  loadAccount,
  loadAccounts,
  needFollowsSync,
  syncAccounts,
  toVirtualFeed
} from './account.ts'
import { getCloudClient, onClient } from './client.ts'
import { checkDeadFeeds } from './dead-feeds.ts'
import { UserFacingError, warn } from './errors.ts'
import { cleanFeedRedirects, trackFeedRedirect } from './feed-redirects.ts'
import {
  changeFeed,
  type FeedByUrl,
  type FeedValue,
  getFeedLatestPosts,
  getFeedReading,
  loadFeed,
  loadFeedsByUrls,
  loadFeedsForRefresh,
  type NewFeed
} from './feed.ts'
import {
  createFilterLoader,
  deleteOrphanFilters,
  type FilterLoader
} from './filter.ts'
import { addFullTexts } from './full-text.ts'
import { clock, currentTime, dayDiff, nowInSeconds } from './lib/date.ts'
import { debounceTask } from './lib/debounce.ts'
import { createDownloadTask, type DownloadTask } from './lib/download.ts'
import { canUseNetwork } from './lib/network.ts'
import { createQueue, type QueueCallback } from './lib/queue.ts'
import { increaseKey, waitLoading } from './lib/stores.ts'
import {
  getOriginKey,
  isWebFeed,
  type Loader,
  type LoaderName,
  loaders
} from './loader/index.ts'
import { isFromLog } from './log.ts'
import {
  DEFAULT_MEDIA_STATISTICS,
  mediaCacheEnabled,
  mediaErrors,
  mediaProgress,
  mediaStatistics,
  stopMediaCache,
  syncMediaCache
} from './media-cache.ts'
import { accountsMessages, organizeMessages } from './messages/index.ts'
import {
  forgetFeedError,
  isFailingFeed,
  trackFeedError,
  trackMissingFeed
} from './missing-feeds.ts'
import { nightLocked } from './night-lock.ts'
import {
  deleteExpiredPosts,
  deleteFastPostsBefore,
  deleteOldReadPosts,
  getSortedAt,
  loadPostOriginIdsByAccount,
  loadPostOriginIdsByFeed,
  type LoadedAuthor,
  type NewPost,
  type OriginPost,
  type PostAuthor,
  processOriginPost,
  onlyNewPosts
} from './post.ts'
import { getPostsFrequency, type PostsList } from './posts-list.ts'
import { deleteOrphanStats } from './reactions.ts'
import { sendReadPositions } from './read-sync.ts'
import {
  refreshLock,
  releaseRefreshLock,
  requestRefreshLock
} from './refresh-lock.ts'
import { openPopup, router } from './router.ts'
import {
  freeDatabasePages,
  getCrdt,
  getTables,
  openedDatabase
} from './schema.ts'
import {
  cacheImages,
  cacheMediaReading,
  cacheVideos,
  downloadingCloudData,
  fastPostsMaxAge,
  lastRefresh,
  autoRefresh,
  syncedSettingsLoading
} from './settings.ts'
import { linkThreads } from './thread.ts'

export interface RefreshStatistics {
  errorFeeds: number
  errorRequests: number
  foundFast: number
  foundSlow: number
  initializing: 'feeds' | 'follows' | 'lock' | 'sync' | false
  processedFeeds: number
  totalFeeds: number
}

export const DEFAULT_REFRESH_STATISTICS: RefreshStatistics = {
  errorFeeds: 0,
  errorRequests: 0,
  foundFast: 0,
  foundSlow: 0,
  initializing: false,
  processedFeeds: 0,
  totalFeeds: 0
}

export const refreshStatistics = map<RefreshStatistics>({
  ...DEFAULT_REFRESH_STATISTICS
})

/**
 * Feed or account, which failed. Account is shown like a feed.
 */
export type RefreshError =
  | { account: Pick<AccountValue, 'handle' | 'id' | 'service'>; error: Error }
  | { error: Error; feed: Pick<FeedValue, 'id' | 'title' | 'url'> }

export const refreshErrors = atom<RefreshError[]>([])

export type refreshStatusValue =
  | 'done'
  | 'error'
  | 'no'
  | 'other'
  | 'refreshing'
  | 'refreshingError'

export const refreshStatus = atom<refreshStatusValue>('no')

function addRefreshError(error: RefreshError): void {
  refreshErrors.set([...refreshErrors.get(), error])
  refreshStatus.set('refreshingError')
  increaseKey(refreshStatistics, 'errorFeeds')
}

refreshLock.listen(lock => {
  let status = refreshStatus.get()
  if (lock === 'other' && !status.startsWith('refreshing')) {
    refreshStatus.set('other')
  } else if (lock !== 'other' && status === 'other') {
    refreshStatus.set('no')
  }
})

export const stoppableRefreshing = computed(refreshStatus, status => {
  return status.startsWith('refreshing')
})

export const isRefreshing = computed(refreshStatus, status => {
  return status.startsWith('refreshing') || status === 'other'
})

export const openRefresh = computed(refreshStatus, status => {
  return status !== 'no' && status !== 'done'
})

let doneTimeout: NodeJS.Timeout | undefined

// Stopped refresh can wake up from a long wait, like the sync of follows,
// when the next refresh is already running
let currentRun = 0

export const refreshProgress = computed(refreshStatistics, stats => {
  if (stats.initializing || stats.totalFeeds === 0) {
    return 0
  } else {
    return Math.floor((stats.processedFeeds / stats.totalFeeds) * 100) / 100
  }
})

export type RefreshTotalProgress =
  | { stage: 'media' | 'onlyPosts' | 'posts'; value: number }
  | { stage: 'other' | 'waiting' }

export const refreshTotalProgress = computed(
  [
    refreshStatus,
    refreshStatistics,
    refreshProgress,
    mediaProgress,
    mediaCacheEnabled
  ],
  (status, stats, feeds, media, caching): RefreshTotalProgress => {
    if (status === 'other') return { stage: 'other' }
    if (stats.initializing) return { stage: 'waiting' }
    let checked = stats.totalFeeds === 0 ? 1 : feeds
    if (!caching) {
      return { stage: 'onlyPosts', value: checked }
    } else if (checked < 1) {
      return { stage: 'posts', value: checked }
    } else {
      return { stage: 'media', value: media }
    }
  }
)

type RefreshTarget =
  | { account: AccountValue }
  | {
      feed: FeedValue
      /**
       * Account of a service without home timeline, which loads the feed.
       */
      owner: AccountValue | undefined
    }

let queue = createQueue<RefreshTarget>([])

interface TargetRefresh {
  adding: ({ id: string } & NewPost)[]
  /**
   * Feeds by URL for the home timeline
   */
  feeds: Map<string, FeedByUrl> | undefined
  filters: FilterLoader
  fullTextBlocked: boolean
  fullTextErrors: Error[]
  known: Set<string> | undefined
  newest: OriginPost | undefined
  page: OriginPost[]
  pages: PostsList
  target: RefreshTarget
  task: DownloadTask
  /**
   * The newest posts of virtual feeds to move their markers too, so they
   * will not load the same posts after switching to anonymous refresh
   */
  virtual: Map<string, OriginPost>
}

type Marker = Pick<FeedValue, 'lastOriginId' | 'lastPublishedAt'>

function getMarker(target: RefreshTarget): Marker {
  return 'feed' in target ? target.feed : target.account
}

function isOld(marker: Marker, origin: OriginPost): boolean {
  if (origin.old) return true
  let sortedAt = getSortedAt(origin)
  if (sortedAt && marker.lastPublishedAt) {
    return sortedAt <= marker.lastPublishedAt
  } else {
    return origin.originId === marker.lastOriginId
  }
}

function sortPage(posts: OriginPost[]): void {
  if (posts[0] && getSortedAt(posts[0])) {
    posts.sort((a, b) => {
      return (getSortedAt(b) ?? 0) - (getSortedAt(a) ?? 0)
    })
  }
}

/**
 * Returns `false` if the feed was deleted during the refresh.
 */
async function collectFeedPage(
  state: TargetRefresh,
  feedId: string
): Promise<boolean> {
  let feed = await loadFeed(feedId)
  if (!feed) return false

  let posts = state.page
  let first = posts[0]
  if (!first || isOld(feed, first)) return true
  state.newest ??= first

  let account = feed.accountId ? await loadAccount(feed.accountId) : undefined
  let filters = await state.filters(feed, account)
  let feedReading = getFeedReading(feed, account)
  let readings = new Map<string, NewPost['reading']>()
  let accepted: OriginPost[] = []
  for (let origin of posts) {
    if (isOld(feed, origin)) {
      break
    }
    if (state.known?.has(origin.originId)) continue
    let reading = filters(origin) ?? feedReading
    if (reading !== 'delete') {
      accepted.push(origin)
      readings.set(origin.originId, reading)
    }
  }
  let linked = await linkThreads(state.task, feed, accepted)
  if (feed.extract && isWebFeed(feed.loader) && linked.length > 0) {
    let downloaded = await addFullTexts(state.task, linked)
    if (downloaded.blocked) {
      state.fullTextBlocked = true
    } else {
      linked = downloaded.posts
      state.fullTextErrors.push(...downloaded.errors)
    }
  }
  for (let origin of linked) {
    let reading = readings.get(origin.originId) ?? feedReading
    state.adding.push(processOriginPost(origin, { feedId: feed.id }, reading))
    state.known?.add(origin.originId)
  }
  return true
}

function withoutLoaderData(author: LoadedAuthor): PostAuthor {
  let saved = { ...author }
  delete saved.loaderData
  return saved
}

/**
 * Home timeline puts posts to the virtual feeds of this account and creates
 * them for new authors. It skips authors with normal feed, since the feed
 * loads them itself. User’s own posts stay in the account.
 */
async function collectAccountPage(
  state: TargetRefresh,
  accountId: string
): Promise<boolean> {
  let account = await loadAccount(accountId)
  if (!account) return false

  let posts = state.page
  let first = posts[0]
  if (!first || isOld(account, first)) return true
  state.newest ??= first

  state.feeds ??= await loadFeedsByUrls()
  let groups = new Map<
    string,
    [FeedByUrl | undefined, OriginPost[], Map<string, NewPost['reading']>]
  >()
  let created: NewFeed[] = []
  let renamed = new Map<string, string>()
  for (let origin of posts) {
    if (isOld(account, origin)) break
    if (state.known?.has(origin.originId)) continue
    let author = origin.repostedBy ?? origin.author
    let url = author?.url
    let originKey = getOriginKey(account.service, author?.loaderData)
    let feed =
      (originKey && state.feeds.get(originKey)) ||
      (url ? state.feeds.get(url) : undefined)
    if (feed && url && feed.url !== url) renamed.set(feed.id, url)
    let own = url === account.url
    if (!feed && !own && origin.followedTag) {
      originKey = undefined
      author = origin.followedTag
      url = origin.followedTag.url
      feed = state.feeds.get(origin.followedTag.url)
    }
    if (!feed && url && !own) {
      let virtual = toVirtualFeed(account, { ...author!, url })
      created.push(virtual)
      feed = {
        accountId: account.id,
        categoryId: null,
        id: virtual.id,
        loader: account.service,
        reading: null,
        url
      }
      state.feeds.set(url, feed)
      if (originKey) state.feeds.set(originKey, feed)
    }
    if (feed && feed.accountId !== account.id) continue
    let reading =
      (await state.filters(feed, account))(origin) ??
      (feed ? getFeedReading(feed, account) : 'fast')
    if (reading === 'delete') continue
    if (feed && !state.virtual.has(feed.id)) state.virtual.set(feed.id, origin)
    let key = feed?.id ?? account.id
    let group = groups.get(key)
    if (!group) {
      group = [feed, [], new Map()]
      groups.set(key, group)
    }
    group[2].set(origin.originId, reading)
    let saved = { ...origin }
    delete saved.followedTag
    if (saved.author) saved.author = withoutLoaderData(saved.author)
    if (saved.repostedBy) saved.repostedBy = withoutLoaderData(saved.repostedBy)
    group[1].push(saved)
  }
  await getTables().feeds.create(created)

  for (let [id, [feed, accepted, readings]] of groups) {
    let linked = await linkThreads(
      state.task,
      // Timeline’s post IDs are from the account’s server
      { id, loader: feed?.loader ?? account.service, url: account.server },
      accepted
    )
    let authors = new Map<string, PostAuthor>()
    for (let origin of linked) {
      if (origin.threadId && origin.author) {
        authors.set(origin.threadId, origin.author)
      }
    }
    for (let origin of linked) {
      let reading =
        readings.get(origin.originId) ??
        (feed ? getFeedReading(feed, account) : 'fast')
      let saved = { ...origin }
      // Restored thread start has no author, but the thread has one author
      saved.author ??= authors.get(origin.threadId ?? '')
      if (feed) {
        // The feed is the author of own posts, but not of hashtag’s posts
        let url = saved.author?.url
        if (url === feed.url || url === renamed.get(feed.id)) {
          delete saved.author
        }
        state.adding.push(
          processOriginPost(saved, { feedId: feed.id }, reading)
        )
      } else {
        state.adding.push(processOriginPost(saved, { accountId: id }, reading))
      }
      state.known?.add(origin.originId)
    }
  }
  return true
}

function collectPage(state: TargetRefresh): Promise<boolean> {
  if ('feed' in state.target) {
    return collectFeedPage(state, state.target.feed.id)
  } else {
    return collectAccountPage(state, state.target.account.id)
  }
}

/**
 * Time of the current refresh and feeds, which got no new posts. Their marker
 * is written by a single action in the end: without new posts the interrupted
 * refresh can not create duplicates, so the marker can wait.
 */
let refreshedAt = 0
let untouched = new Map<null | number, string[]>()
let untouchedAccounts: string[] = []

function countFound(added: NewPost[]): void {
  let fast = added.filter(post => post.reading === 'fast').length
  increaseKey(refreshStatistics, 'foundFast', fast)
  increaseKey(refreshStatistics, 'foundSlow', added.length - fast)
}

async function finishTarget(state: TargetRefresh): Promise<void> {
  let { newest, target } = state
  let adding = await onlyNewPosts(state.adding)
  let { accounts, feeds, posts } = getTables()
  if ('feed' in target) {
    let [fullTextError] = state.fullTextErrors
    if (state.fullTextBlocked) {
      await feeds.update(target.feed.id, { extract: null })
      addRefreshError({
        error: new UserFacingError(organizeMessages.get().extractStopped),
        feed: target.feed
      })
    } else if (fullTextError) {
      increaseKey(
        refreshStatistics,
        'errorRequests',
        state.fullTextErrors.length
      )
      warn(fullTextError)
      addRefreshError({ error: fullTextError, feed: target.feed })
    }
    let loaded = state.pages.get().list
    let isProtected = loaded.some(post => post.protected)
    if (loaded.length > 0 && isProtected !== !!target.feed.protected) {
      await feeds.update(target.feed.id, { protected: isProtected })
    }
    let frequency = getPostsFrequency(state.pages)
    let first = state.page[0]
    let lastPublishedAt = first && getSortedAt(first)
    if (newest) {
      await getCrdt().batch(() => {
        if (adding.length > 0) void posts.create(adding)
        void feeds.update(target.feed.id, {
          frequency,
          lastOriginId: newest.originId,
          lastPublishedAt: getSortedAt(newest),
          refreshedAt
        })
      })
    } else if (first && lastPublishedAt && !target.feed.lastPublishedAt) {
      // New feed without old posts needs a marker for the next refresh
      await feeds.update(target.feed.id, {
        frequency,
        lastOriginId: first.originId,
        lastPublishedAt,
        refreshedAt
      })
    } else {
      let key =
        frequency === undefined || frequency === target.feed.frequency
          ? null
          : frequency
      untouched.set(key, [...(untouched.get(key) ?? []), target.feed.id])
    }
  } else {
    await getCrdt().batch(() => {
      if (adding.length > 0) void posts.create(adding)
      if (newest) {
        void accounts.update(target.account.id, {
          lastOriginId: newest.originId,
          lastPublishedAt: getSortedAt(newest),
          refreshedAt
        })
      }
      for (let [feedId, origin] of state.virtual) {
        void feeds.update(feedId, {
          lastOriginId: origin.originId,
          lastPublishedAt: getSortedAt(origin)
        })
      }
    })
    if (!newest) untouchedAccounts.push(target.account.id)
  }
  countFound(adding)
}

function loadKnown(target: RefreshTarget): Promise<string[]> {
  if ('feed' in target) {
    return loadPostOriginIdsByFeed(target.feed.id)
  } else {
    return loadPostOriginIdsByAccount(target.account.id)
  }
}

async function processPage(
  state: TargetRefresh,
  run: number
): Promise<QueueCallback | void> {
  if (run !== currentRun) return
  sortPage(state.page)
  let marker = getMarker(state.target)
  let enough = state.page.some(i => isOld(marker, i))
  let more =
    !enough &&
    state.pages.get().hasNext &&
    // Home timeline goes back for months, so the first refresh of the account
    // takes only the newest page
    !(
      'account' in state.target &&
      !marker.lastOriginId &&
      !marker.lastPublishedAt
    )

  // Future posts are newer than the marker on every refresh,
  // so they are found only by origin ID
  let first = state.page[0]
  if (more || (first && !isOld(marker, first))) {
    state.known ??= new Set(await loadKnown(state.target))
  }
  let exists = await collectPage(state)

  if (exists && more) {
    return async () => {
      state.page = await state.pages.next()
      let error = state.pages.get().error
      if (error) throw error
      return processPage(state, run)
    }
  } else {
    if (exists) await finishTarget(state)
    increaseKey(refreshStatistics, 'processedFeeds')
  }
}

function loadTargetPosts(target: RefreshTarget, task: DownloadTask): PostsList {
  if ('feed' in target) {
    // Unchanged failed feed would not tell, whether it has posts now
    return getFeedLatestPosts(
      isFailingFeed(target.feed)
        ? { ...target.feed, refreshedAt: null }
        : target.feed,
      task,
      target.owner && getAccountAuth(target.owner)
    )
  } else {
    let { account } = target
    return loaders[account.service].account!.getTimeline!(
      task,
      getAccountAuth(account),
      account
    )
  }
}

function createState(
  target: RefreshTarget,
  pages: PostsList,
  task: DownloadTask,
  filters: FilterLoader
): TargetRefresh {
  return {
    adding: [],
    feeds: undefined,
    filters,
    fullTextBlocked: false,
    fullTextErrors: [],
    known: undefined,
    newest: undefined,
    page: pages.get().list,
    pages,
    target,
    task,
    virtual: new Map()
  }
}

/**
 * Feed switched to the account will get only new posts from the home
 * timeline, so it loads posts between its last refresh and the switch.
 */
export async function loadRecentPosts(
  feedId: string,
  task = createDownloadTask(),
  owner?: AccountValue
): Promise<void> {
  let feed = await loadFeed(feedId)
  if (!feed) return
  let pages = getFeedLatestPosts(feed, task, owner && getAccountAuth(owner))
  if (pages.get().isLoading) await pages.loading
  let error = pages.get().error
  if (error) throw error
  let state = createState({ feed, owner }, pages, task, createFilterLoader())
  sortPage(state.page)
  await collectFeedPage(state, feedId)
  let { newest } = state
  if (!newest) return
  let adding = await onlyNewPosts(state.adding)
  let { feeds, posts } = getTables()
  await getCrdt().batch(() => {
    if (adding.length > 0) void posts.create(adding)
    void feeds.update(feedId, {
      lastOriginId: newest.originId,
      lastPublishedAt: getSortedAt(newest)
    })
  })
}

async function addStories(
  account: AccountValue,
  filters: FilterLoader,
  run: number
): Promise<void> {
  let load = loaders[account.service].account!.getStories
  if (!load || run !== currentRun) return
  let { feeds, posts } = getTables()
  let own = await feeds.load`WHERE "accountId" = ${account.id}`
  let stories = await load(getAccountAuth(account), own)
  if (run !== currentRun) return
  let adding: ({ id: string } & NewPost)[] = []
  for (let feed of own) {
    let filter = await filters(feed, account)
    for (let post of stories.get(feed.id)?.posts ?? []) {
      let reading = filter(post) ?? 'fast'
      if (reading !== 'delete') {
        adding.push(
          processOriginPost(
            { ...post, id: post.originId },
            { feedId: feed.id },
            reading
          )
        )
      }
    }
  }
  await getCrdt().batch(() => {
    if (adding.length > 0) void posts.create(adding)
    for (let [id, { loaderData }] of stories) {
      void feeds.update(id, { loaderData })
    }
  })
  countFound(adding)
}

/**
 * `auto` refresh is for the app start and every 15 minutes.
 * It respects user settings and skips if other tab did it recently.
 */
export async function refreshPosts({
  auto
}: { auto?: 'interval' | 'start' } = {}): Promise<void> {
  if (isRefreshing.get()) return
  if (auto) {
    if (!canUseNetwork(autoRefresh.get())) return
    if (currentTime() - lastRefresh.get() < 5 * 60_000) return
  }
  if (doneTimeout) {
    clearTimeout(doneTimeout)
    doneTimeout = undefined
  }
  currentRun += 1
  let run = currentRun
  refreshStatus.set('refreshing')
  refreshErrors.set([])
  refreshStatistics.set({
    ...DEFAULT_REFRESH_STATISTICS,
    initializing: 'sync'
  })
  mediaStatistics.set({ ...DEFAULT_MEDIA_STATISTICS })
  mediaErrors.set([])
  let previousRefresh = lastRefresh.get()
  lastRefresh.set(currentTime())

  await getCloudClient()?.waitFor('synchronized')
  await loadingNews.wait()
  if (run !== currentRun) return
  refreshStatistics.setKey('initializing', 'lock')
  if (!(await requestRefreshLock(stopRefreshing))) {
    refreshStatus.set(refreshLock.get() === 'other' ? 'other' : 'no')
    return
  }
  if (run !== currentRun) {
    releaseRefreshLock()
    return
  }

  refreshStatistics.setKey('initializing', 'feeds')
  refreshedAt = nowInSeconds()
  untouched = new Map()
  untouchedAccounts = []
  await waitLoading(syncedSettingsLoading)
  if (auto && nightLocked.get()) {
    releaseRefreshLock()
    refreshStatus.set('no')
    return
  }
  let accounts = await loadAccounts()
  if (accounts.some(needFollowsSync)) {
    refreshStatistics.setKey('initializing', 'follows')
    await syncAccounts(accounts)
    if (run !== currentRun) return
    refreshStatistics.setKey('initializing', 'feeds')
  }
  // Device without the account’s session gets its posts from other devices
  let owners = accounts.filter(account => {
    return (
      !loaders[account.service].account!.getTimeline && canUseAccount(account)
    )
  })
  if (owners.length > 0) await addRecentFollows(owners)
  let feeds = await loadFeedsForRefresh(owners.map(account => account.id))
  if (dayDiff(previousRefresh) >= 1 && !downloadingCloudData.get()) {
    await deleteOrphanStats()
    await deleteOrphanFilters()
    if (run !== currentRun) return
  }
  if (auto && feeds.length + accounts.length === 0) {
    releaseRefreshLock()
    refreshStatus.set('no')
    return
  }
  cleanFeedRedirects(feeds)
  checkDeadFeeds(feeds)
  let maxAge = fastPostsMaxAge.get()
  if (maxAge > 0) await deleteFastPostsBefore(refreshedAt - maxAge)
  if (auto !== 'interval') await deleteExpiredPosts()
  await deleteOldReadPosts()
  await freeDatabasePages()
  if (run !== currentRun) return
  let targets: RefreshTarget[] = [
    ...accounts
      .filter(account => {
        return (
          loaders[account.service].account!.getTimeline &&
          canUseAccount(account)
        )
      })
      .map(account => ({ account })),
    ...feeds.map(feed => ({
      feed,
      owner: owners.find(account => account.id === feed.accountId)
    }))
  ]
  let unusable = accounts.filter(account => !canUseAccount(account))
  refreshStatistics.set({
    ...refreshStatistics.get(),
    errorFeeds: unusable.length,
    initializing: false,
    processedFeeds: unusable.length,
    totalFeeds: targets.length + unusable.length
  })
  if (unusable.length > 0) {
    let messages = accountsMessages.get()
    refreshErrors.set(
      unusable.map(account => ({
        account: {
          handle: account.handle,
          id: account.id,
          service: account.service
        },
        error: new UserFacingError(
          account.expired ? messages.signInExpired : messages.notSignedInHere
        )
      }))
    )
    refreshStatus.set('refreshingError')
  }

  let failed: [FeedValue, Error][] = []
  let answered = false
  let filters = createFilterLoader()
  queue = createQueue(targets)
  await queue.start(
    6,
    target => {
      return async task => {
        let pages = loadTargetPosts(target, task)
        if (pages.get().isLoading) await pages.loading
        let error = pages.get().error
        if (error) throw error
        answered = true
        if ('feed' in target) {
          let { list, unchanged } = pages.get()
          if (list.length > 0) {
            await forgetFeedError(target.feed)
          } else if (!unchanged) {
            await trackMissingFeed(target.feed)
          }
          await trackFeedRedirect(target.feed, task)
        }
        return processPage(createState(target, pages, task, filters), run)
      }
    },
    {
      onRequestError() {
        increaseKey(refreshStatistics, 'errorRequests')
      },
      onTaskFail(target, error) {
        warn(error)
        if ('feed' in target) failed.push([target.feed, error])
        addRefreshError(
          'feed' in target
            ? { error, feed: target.feed }
            : {
                account: {
                  handle: target.account.handle,
                  id: target.account.id,
                  service: target.account.service
                },
                error
              }
        )
        increaseKey(refreshStatistics, 'processedFeeds')
      }
    }
  )
  if (run !== currentRun) return

  // If nobody answered, the network, DNS, or proxy is broken, not the feeds
  if (answered) {
    for (let [feed, error] of failed) await trackFeedError(feed, error)
  }

  for (let account of accounts.filter(canUseAccount)) {
    try {
      await addStories(account, filters, run)
    } catch (e) {
      warn(e)
    }
  }
  if (run !== currentRun) return

  try {
    await sendReadPositions()
    await deletePostsReadInService()
  } catch (e) {
    warn(e)
  }

  for (let [frequency, ids] of untouched) {
    await changeFeed(
      ids,
      frequency === null ? { refreshedAt } : { frequency, refreshedAt }
    )
  }
  if (untouchedAccounts.length > 0) {
    await getTables().accounts.update(untouchedAccounts, { refreshedAt })
  }
  await getTables().posts.deleteWhere`
    "feedId" IS NOT NULL AND "feedId" NOT IN (SELECT "id" FROM "feeds")
  `
  if (run !== currentRun) return
  // Every device caches own media
  releaseRefreshLock()

  await remotePostsMedia.wait()
  try {
    await syncMediaCache()
  } catch (e) {
    warn(e)
  }
  if (run !== currentRun) return

  lastRefresh.set(currentTime())
  if (refreshStatus.get() === 'refreshingError') {
    refreshStatus.set('error')
  } else {
    refreshStatus.set('done')
    doneTimeout = setTimeout(() => {
      refreshStatus.set('no')
    }, 1000)
  }
}

/**
 * Refresh button and pull gesture show the running refresh or its errors
 * instead of starting it again.
 */
export function refreshOrOpenPopup(): void {
  if (!openRefresh.get()) {
    void refreshPosts()
  } else if (router.get().popups.at(-1)?.popup !== 'refresh') {
    openPopup('refresh', '1')
  }
}

/**
 * Released refresh icon waits here for the end of the refresh.
 */
export const PULL_REST_OFFSET = 64

/**
 * Pull gesture moves the refresh icon by the formula of Android’s
 * `SwipeRefreshLayout`.
 */
export function getPull(dy: number): {
  offset: number
  opacity: number
  ready: boolean
  turn: number
} {
  let drag = Math.max(dy, 0) / 2 / PULL_REST_OFFSET
  let progress = Math.min(drag, 1)
  let over = Math.min(Math.max(drag - 1, 0), 2) / 4
  let tension = 2 * (over - over ** 2)
  return {
    offset: PULL_REST_OFFSET * (progress + 2 * tension),
    opacity: 0.3 + 0.7 * Math.max(progress * 10 - 9, 0),
    ready: progress === 1,
    turn: (Math.max(progress - 0.4, 0) * 5) / 3 + tension
  }
}

let remotePostsMedia = debounceTask(async () => {
  if (isRefreshing.get()) return
  try {
    await syncMediaCache()
  } catch (e) {
    warn(e)
  }
}, 1000)

let news = new Map<string, LoaderName>()

/**
 * Service can push a new post to the device, like Telegram does, while
 * its connection is open. Its feed is loaded at once without progress in UI
 * and without moving the time of the next refresh of all feeds.
 *
 * Every device with this account gets the same push, so only the device
 * with the lock loads the post. News wait for the end of a refresh here
 * or on another device, which could be asked before the post was published.
 *
 * Parts of one album come as separate posts one right after another.
 */
let loadingNews = debounceTask(async () => {
  if (isRefreshing.get()) return
  if (!canUseNetwork(autoRefresh.get()) || nightLocked.get()) {
    news.clear()
    return
  }
  await getCloudClient()?.waitFor('synchronized')
  if (await requestRefreshLock(() => {})) {
    let pushed = [...news]
    news.clear()
    try {
      for (let [key, loader] of pushed) {
        let feeds = await getTables().feeds.load`WHERE "loader" = ${loader}`
        for (let feed of feeds) {
          if (getOriginKey(loader, feed.loaderData) !== key) continue
          let owner = feed.accountId
            ? await loadAccount(feed.accountId)
            : undefined
          try {
            await loadRecentPosts(
              feed.id,
              undefined,
              owner && canUseAccount(owner) ? owner : undefined
            )
          } catch (e) {
            warn(e)
          }
        }
      }
    } finally {
      releaseRefreshLock()
    }
    remotePostsMedia.call()
  }
}, 1000)

onClient(logux =>
  effect(openedDatabase, db => {
    if (!db) return
    void refreshPosts({ auto: 'start' })
    let unbinds = [
      ...Object.entries<Loader>(loaders).flatMap(([name, { account }]) => {
        let loader = name as LoaderName
        return (
          account?.onNews?.(loaderData => {
            news.set(getOriginKey(loader, loaderData)!, loader)
            loadingNews.call()
          }) ?? []
        )
      }),
      isRefreshing.listen(refreshing => {
        if (!refreshing && news.size > 0) loadingNews.call()
      }),
      clock.listen((now, prev) => {
        // Long gap between ticks means the app was frozen and lost the lock
        if (prev && now.getTime() - prev.getTime() > 5 * 60_000) {
          stopRefreshing()
        }
        if (now.getTime() - lastRefresh.get() >= 15 * 60_000) {
          void refreshPosts({ auto: 'interval' })
        }
      }),
      getTables().posts.on('created', (tx, rows, action, meta) => {
        if (
          !isFromLog(meta) ||
          isSameClient(meta.id, logux.clientId) ||
          cacheMediaReading.get() === 'none' ||
          (!canUseNetwork(cacheImages.get()) &&
            !canUseNetwork(cacheVideos.get()))
        ) {
          return
        }
        remotePostsMedia.call()
      })
    ]
    return () => {
      remotePostsMedia.cancel()
      loadingNews.cancel()
      news.clear()
      for (let unbind of unbinds) unbind()
    }
  })
)

export function stopRefreshing(): void {
  if (!stoppableRefreshing.get()) return
  currentRun += 1
  refreshStatus.set('no')
  releaseRefreshLock()
  queue.stop()
  stopMediaCache()
}
