import { atom, computed, onMount } from 'nanostores'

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
  unfollowByAccount
} from '../account.ts'
import { getCategories, getCategoryOptions } from '../category.ts'
import { NotFoundError, ParseError } from '../errors.ts'
import {
  addCandidate,
  changeFeed,
  deleteFeed,
  type FeedValue,
  getFeedReading,
  getFeedsByUrl,
  loadFeed,
  loadFeedByUrl,
  updateFeedData
} from '../feed.ts'
import { formatActivity, i18nFormat } from '../format.ts'
import { createDownloadTask, type TextResponse } from '../lib/download.ts'
import { waitSql } from '../lib/stores.ts'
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
import { type CreatedLoadedPopup, definePopup } from './common.ts'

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

export const feed = definePopup('feed', async url => {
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
  if (existing && !isWebFeed(existing.loader)) {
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
  let $accountError = atom<string | undefined>()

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
    let account = accounts.find(i => i.id === created?.accountId)
    $deleting.set(true)
    try {
      // Follows sync would create the feed again by another account
      let unfollowed = await callAccountApi($accountError, async () => {
        if (account) await unfollowByAccount(account, feedUrl)
        for (let other of accounts) {
          if (other === account || other.expired) continue
          if (await isFollowingByAccount(other, feedUrl)) {
            await unfollowByAccount(other, feedUrl)
          }
        }
      })
      if (!unfollowed) return
      if (created) await deleteFeed(created.id)
    } finally {
      $deleting.set(false)
    }
  }

  async function add(): Promise<string | void> {
    await parsing
    let found = candidate
    if (found) {
      let account =
        accounts.find(i => i.follow) ??
        (noAnonymous ? accounts.find(canUseAccount) : undefined)
      if (noAnonymous && !account) {
        $accountError.set(accountsMessages.get().signInOnDevice)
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
    advice: computed([$feedId, suggested], (feedId, all) => {
      return feedId ? all[feedId] : undefined
    }),
    avatar: $avatar,
    categories: getCategoryOptions(categoriesStore),
    change,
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

export type FeedPopup = CreatedLoadedPopup<typeof feed>
