import {
  atom,
  computed,
  onMount,
  type ReadableAtom,
  type WritableAtom
} from 'nanostores'

import {
  type AccountValue,
  addVirtualFeed,
  callAccountApi,
  canUseAccount,
  followByAccount,
  getUserPostUrls,
  hasAccountPostsBy,
  isAccountService,
  isFollowingByAccount,
  loadAccounts,
  unfollowFeed
} from '../account.ts'
import { getCategories, getCategoryOptions } from '../category.ts'
import { NotFoundError, ParseError, UserFacingError } from '../errors.ts'
import {
  addCandidate,
  changeFeed,
  type FeedValue,
  getFeedReading,
  getFeedsByUrl,
  loadFeed,
  loadFeedByUrl,
  updateFeedData
} from '../feed.ts'
import { formatActivity, i18nFormat } from '../format.ts'
import { createDownloadTask, type TextResponse } from '../lib/download.ts'
import { viewOf, waitSql } from '../lib/stores.ts'
import {
  COACH_FEED,
  COACH_URL,
  type CoachKind,
  parseCoachData
} from '../loader/coach.ts'
import {
  type FeedLoader,
  findFeed,
  isWebFeed,
  type LoaderName,
  loaders,
  tryLoadFeedData
} from '../loader/index.ts'
import { accountsMessages, organizeMessages } from '../messages/index.ts'
import { collapseThreads, toPreviewPost } from '../post.ts'
import {
  createPostsList,
  getPostsActivity,
  type PostsList
} from '../posts-list.ts'
import { getFeedLikes, getFeedStats, toUnsavedReacted } from '../reactions.ts'
import type { FeedChanges } from '../schema.ts'
import { forgetSuggestion, keepFeed, suggested } from '../suggestions.ts'
import { addThreadStarts } from '../thread.ts'
import {
  type CreatedLoadedPopup,
  definePopup,
  loadPopupFeed
} from './common.ts'

/**
 * Which popup opens a link from post’s text or link preview instead
 * of a new tab. `postLoader` is the loader of this post.
 */
export function getLinkPopup(
  text: string,
  url: string,
  postLoader: LoaderName | null | undefined
): 'feed' | 'post' | undefined {
  let parsed = URL.parse(url)
  if (parsed?.protocol !== 'https:') return undefined
  let link = { postLoader: postLoader ?? undefined, text }
  for (let loader of Object.values(loaders)) {
    if (loader.isProfileUrl?.(parsed, link)) return 'feed'
    if (loader.isPostUrl?.(parsed, link)) return 'post'
  }
  return undefined
}

function swapHttpProtocol(url: string): string | undefined {
  try {
    let u = new URL(url)
    u.protocol = u.protocol === 'https:' ? 'http:' : 'https:'
    return u.toString()
  } catch {
    // The user could put anything in the URL hash
    return undefined
  }
}

/**
 * Author without a feed could be followed by user’s account on the service.
 * Offline, refreshed posts of the author tell it.
 */
async function findFollowingAccount(
  accounts: AccountValue[],
  url: string
): Promise<AccountValue | undefined> {
  for (let account of accounts) {
    let following: boolean
    try {
      following = await isFollowingByAccount(account, url)
    } catch {
      following = await hasAccountPostsBy(account.id, url)
    }
    if (following) return account
  }
  return undefined
}

/**
 * Feed could be saved with another protocol than in the current URL.
 */
async function findFeedUrl(url: string): Promise<string> {
  if (await loadFeedByUrl(url)) return url
  let swapped = swapHttpProtocol(url)
  if (swapped && (await loadFeedByUrl(swapped))) return swapped
  return url
}

/**
 * Feed of the app’s own messages has only its settings, since it has
 * no source to show or unfollow.
 */
async function loadCoachFeed(): Promise<{
  categories: ReadableAtom<[string, string][]>
  change(changes: FeedChanges): Promise<void>
  coach: true
  deadFeeds: WritableAtom<boolean>
  destroy(): void
  feed: ReadableAtom<FeedValue>
  reading: ReadableAtom<NonNullable<FeedValue['reading']>>
  rename(title: string): Promise<void>
  suggestions: WritableAtom<boolean>
}> {
  let { $feed, unbindFeed } = await loadPopupFeed(COACH_FEED)

  function messageSwitch(kind: CoachKind): WritableAtom<boolean> {
    return viewOf(
      $feed,
      row => !parseCoachData(row.loaderData).muted.includes(kind),
      enabled => {
        let data = parseCoachData($feed.get().loaderData)
        let muted = data.muted.filter(i => i !== kind)
        if (!enabled) muted.push(kind)
        void changeFeed(COACH_FEED, {
          loaderData: JSON.stringify({ ...data, muted })
        })
      }
    )
  }

  return {
    categories: getCategoryOptions(),
    async change(changes: FeedChanges): Promise<void> {
      await changeFeed(COACH_FEED, changes)
    },
    coach: true,
    deadFeeds: messageSwitch('deadFeeds'),
    destroy() {
      unbindFeed()
    },
    feed: $feed,
    reading: computed($feed, row => getFeedReading(row, undefined)),
    /**
     * Empty title returns the title from the feed’s source.
     */
    async rename(title: string): Promise<void> {
      let row = $feed.get()
      await changeFeed(COACH_FEED, {
        title: title.trim() || row.originTitle || row.title
      })
    },
    suggestions: messageSwitch('suggestions')
  }
}

export const feed = definePopup('feed', async url => {
  if (url === COACH_URL) return loadCoachFeed()
  let task = createDownloadTask({ cache: 'read' })
  let feedsStore = getFeedsByUrl(await findFeedUrl(url))
  let categoriesStore = getCategories()
  let response: TextResponse | undefined
  let candidate: false | FeedLoader | undefined
  let [$feeds] = await Promise.all([
    waitSql(feedsStore),
    waitSql(categoriesStore)
  ])

  let existing = $feeds.get().value[0]

  let parsing: Promise<void>
  if (
    existing &&
    (existing.loader === 'releases' || !isWebFeed(existing.loader))
  ) {
    // `findFeed()` would lose a saved feed, which the service forgot by this
    // URL, like a Telegram channel after the username change
    candidate = {
      loader: loaders[existing.loader],
      name: existing.loader,
      title: existing.originTitle || existing.title,
      url: existing.url
    }
    parsing = Promise.resolve()
  } else {
    parsing = findFeed(
      task,
      url,
      // Site could change the feed format, so only the document of a saved
      // web feed chooses between its loaders
      existing && {
        names: (Object.keys(loaders) as LoaderName[]).filter(isWebFeed),
        sure: false
      }
    ).then(found => {
      response = found.response
      candidate = found.feed
    })
  }

  if (!existing) {
    await parsing
    // Loader could normalize the URL, like removing the trailing slash
    if (candidate && candidate.url !== url) {
      feedsStore = getFeedsByUrl(candidate.url)
      existing = (await waitSql(feedsStore)).get().value[0]
    }
  }

  let posts: PostsList
  if (existing) {
    let loaderData = existing.loaderData
    posts = createPostsList(async () => {
      await parsing
      if (!candidate) throw new ParseError(`No feed at ${url}`)
      return addThreadStarts(
        task,
        candidate.loader,
        url,
        candidate.loader.getPosts(task, url, response, undefined, loaderData)
      )()
    })
  } else {
    await parsing
    if (!candidate) throw new NotFoundError()
    posts = createPostsList(
      addThreadStarts(
        task,
        candidate.loader,
        url,
        candidate.loader.getPosts(task, url, response)
      )
    )
    if (posts.get().isLoading) await posts.loading
  }

  let service = candidate ? candidate.name : existing?.loader
  if (!service) throw new NotFoundError()
  let accounts = isAccountService(service) ? await loadAccounts(service) : []
  let noAnonymous = !!loaders[service].account?.noAnonymous
  if (!existing && candidate && accounts.length > 0) {
    let followedBy = await findFollowingAccount(accounts, candidate.url)
    if (followedBy) {
      let feedId = await addVirtualFeed(followedBy, {
        loader: candidate.name,
        originTitle: candidate.title,
        title: candidate.title,
        url: candidate.url
      })
      existing = await loadFeed(feedId)
    }
  }
  let $accountError = atom<unknown>()

  let $feed = atom<FeedValue | undefined>(existing)

  let $owner = computed($feed, created =>
    accounts.find(i => i.id === created?.accountId)
  )

  let feedUrl = existing?.url ?? (candidate ? candidate.url : url)

  function replaceSiteByFeedLink(): void {
    if (!response || !candidate) return
    let link = candidate.loader.getSiteUrl?.(response)
    if (link) $site.set(link)
  }

  let $site = atom(isWebFeed(service) ? URL.parse(feedUrl)?.origin : feedUrl)
  if (isWebFeed(service)) void parsing.then(replaceSiteByFeedLink, () => {})

  let $avatar = atom<string | undefined>()
  // Lazy to not download icons for popups without UI
  onMount($avatar, () => {
    void parsing.then(async () => {
      if (existing) {
        $avatar.set(await updateFeedData(existing.id, response))
      } else if (candidate) {
        let data = await tryLoadFeedData(task, candidate.name, candidate.url, {
          response
        })
        $avatar.set(data?.avatar)
      }
    })
  })

  let unbindFeeds = feedsStore.subscribe(value => {
    if (value.status === 'ready') {
      $feed.set(value.value[0])
    }
  })

  async function change(changes: FeedChanges): Promise<void> {
    let created = $feed.get()
    if (created) await changeFeed(created.id, changes)
  }

  let $deleting = atom(false)

  async function remove(): Promise<void> {
    let created = $feed.get()
    if (!created) return
    $deleting.set(true)
    try {
      await unfollowFeed(created, $accountError)
    } finally {
      $deleting.set(false)
    }
  }

  let $adding = atom(false)

  async function add(): Promise<string | void> {
    $adding.set(true)
    try {
      let loaded = await callAccountApi($accountError, async () => {
        await parsing
        if (!candidate) throw new ParseError(`No feed at ${url}`)
      })
      let found = candidate
      if (!loaded || !found) return
      let account =
        accounts.find(i => i.follow) ??
        (noAnonymous ? accounts.find(canUseAccount) : undefined)
      if (noAnonymous && !account) {
        $accountError.set(
          new UserFacingError(accountsMessages, 'signInOnDevice')
        )
        return
      }
      if (account) {
        let followed = await callAccountApi($accountError, () =>
          followByAccount(account, found.url)
        )
        if (!followed) return
      }
      return await addCandidate(
        found,
        { accountId: account?.id, avatar: $avatar.get() },
        createDownloadTask({ cache: 'read' }),
        response
      )
    } finally {
      $adding.set(false)
    }
  }

  let $feedId = computed($feed, created => created?.id)
  let $stats = getFeedStats(
    computed($feedId, feedId => (feedId ? [feedId] : []))
  )

  let title = ''
  if (existing) {
    title = existing.originTitle || existing.title
  } else if (candidate) {
    title = candidate.title
  }

  return {
    accountError: $accountError,
    add,
    adding: $adding,
    advice: computed([$feedId, suggested], (feedId, all) => {
      return feedId ? all[feedId] : undefined
    }),
    avatar: $avatar,
    categories: getCategoryOptions(categoriesStore),
    change,
    coach: false as const,
    deleting: $deleting,
    destroy() {
      task.destroy()
      unbindFeeds()
    },
    feed: $feed,
    finalUnfollow: !!loaders[service].isFinalUnfollow?.(feedUrl),
    activity: computed(
      [posts, i18nFormat, organizeMessages],
      (_, format, t) => {
        let value = getPostsActivity(posts)
        return value && formatActivity(t, format, value)
      }
    ),
    async keep() {
      let feedId = $feedId.get()
      if (feedId) await keepFeed(feedId)
    },
    async move() {
      let feedId = $feedId.get()
      if (!feedId) return
      let toUseful = suggested.get()[feedId] === 'toUseful'
      forgetSuggestion(feedId)
      await change({ reading: toUseful ? 'slow' : 'fast' })
    },
    owner: $owner,
    loader: service,
    posts,
    likes: getFeedLikes($feedId),
    previews: computed([posts, $feedId], (value, feedId) =>
      collapseThreads(value.list).map(i => {
        let preview = toPreviewPost(i, service)
        return feedId
          ? { ...preview, reacted: toUnsavedReacted(feedId, i) }
          : preview
      })
    ),
    remove,
    reading: computed([$feed, $owner], (created, owner) =>
      getFeedReading(created ?? { reading: null }, owner)
    ),
    site: $site,
    stats: computed([$feed, $stats], (created, stats) => {
      return created ? stats.get(created.id) : undefined
    }),

    title,
    userPostUrl: getUserPostUrls()
  }
})

type AnyFeedPopup = CreatedLoadedPopup<typeof feed>

export type FeedPopup = Extract<AnyFeedPopup, { coach: false }>

export type CoachFeedPopup = Extract<AnyFeedPopup, { coach: true }>
