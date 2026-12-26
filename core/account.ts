import type { SqlStore, SqlStoreValue } from '@nanostores/sql'
import { delay } from 'nanodelay'
import {
  atom,
  computed,
  effect,
  type ReadableAtom,
  type WritableAtom
} from 'nanostores'

import { busyDuring } from './busy.ts'
import { getClient, onClient } from './client.ts'
import {
  type DeviceSession,
  deviceSessions,
  saveDeviceSession,
  useDeviceTokens
} from './device-sessions.ts'
import { getEnvironment, onEnvironment } from './environment.ts'
import {
  errorToMessage,
  HTTPStatusError,
  isRemoteError,
  NetworkError,
  UserFacingError,
  warn
} from './errors.ts'
import {
  addFeed,
  deleteFeed,
  type FeedValue,
  loadFeed,
  loadFeedsByUrls,
  moveFeed,
  type NewFeed
} from './feed.ts'
import { recalcPostsReading } from './filter.ts'
import { currentTime, nowInSeconds } from './lib/date.ts'
import type { DownloadTask } from './lib/download.ts'
import { createQueue } from './lib/queue.ts'
import { getStableId } from './lib/stable-id.ts'
import { type Loadable, subscribeUntil, viewOf } from './lib/stores.ts'
import type {
  AccountAuth,
  FollowedAuthor,
  SignInAnswer,
  SignInStep
} from './loader/common.ts'
import { getOriginKey, loaders, tryLoadFeedData } from './loader/index.ts'
import { hasTelegram } from './loader/telegram.ts'
import { accountsMessages } from './messages/index.ts'
import { deletePost } from './post.ts'
import { deleteFeedStats } from './reactions.ts'
import { navigate } from './router.ts'
import {
  ACCOUNT_SERVICES,
  type AccountChanges,
  type AccountService,
  type AccountValue,
  type FeedChanges,
  GENERAL_CATEGORY,
  getCrdt,
  getTables,
  lazyDbQuery,
  type NewAccount,
  openedDatabase
} from './schema.ts'
import { downloadingCloudData, hasCloud, openLinksInApp } from './settings.ts'

export type { AccountValue, NewAccount }

export function getAccounts(): SqlStore<AccountValue[]> {
  return getTables().accounts.select`ORDER BY "title"`
}

/**
 * Empty until accounts load, so buttons do not blink.
 */
export function getServicesWithoutAccount(): ReadableAtom<AccountService[]> {
  return computed([getAccounts(), hasTelegram], (accounts, telegram) => {
    if (accounts.status !== 'ready') return []
    return ACCOUNT_SERVICES.filter(service => {
      return (
        (service !== 'telegram' || telegram) &&
        !accounts.value.some(account => account.service === service)
      )
    })
  })
}

/**
 * Posts settings show a switch only for services with an account.
 */
export function getOpenLinksInAppSwitches(): ReadableAtom<
  [AccountService, WritableAtom<boolean>][]
> {
  let switches = ACCOUNT_SERVICES.filter(name => loaders[name].toAppLink).map(
    (name): [AccountService, WritableAtom<boolean>] => [
      name,
      viewOf(
        openLinksInApp,
        list => list.includes(name),
        on => {
          let rest = openLinksInApp.get().filter(i => i !== name)
          openLinksInApp.set(on ? [...rest, name] : rest)
        }
      )
    ]
  )
  return computed(getAccounts(), accounts => {
    if (accounts.status !== 'ready') return []
    return switches.filter(([name]) => {
      return accounts.value.some(account => account.service === name)
    })
  })
}

/**
 * Click handler opens it instead of the site.
 */
export function getAppLink(href: string): string | undefined {
  for (let name of openLinksInApp.get()) {
    let link = loaders[name].toAppLink?.(href)
    if (link) return link
  }
  return undefined
}

export function getAccount(
  accountId: string
): SqlStore<AccountValue | undefined> {
  return getTables().accounts.row(accountId)
}

export async function loadAccount(
  accountId: string
): Promise<AccountValue | undefined> {
  let account = await getTables().accounts.get(accountId)
  return account && useDeviceTokens(account)
}

export function isAccountService(name: string): name is AccountService {
  return ACCOUNT_SERVICES.some(service => service === name)
}

export function loadAccounts(
  service?: AccountService
): Promise<AccountValue[]> {
  let loading = service
    ? getTables().accounts.load`
        WHERE "service" = ${service} ORDER BY "title"
      `
    : getTables().accounts.load`ORDER BY "title"`
  return getEnvironment().tokensOnlyOnDevice
    ? loading.then(accounts => accounts.map(useDeviceTokens))
    : loading
}

/**
 * Sign in to the same account again only updates its tokens. Account
 * is found by URL: user can change the handle on the service, and two users
 * without handles can have the same name.
 * The first account of the service is used on subscribing by default.
 */
export async function addAccount(fields: NewAccount): Promise<string> {
  let { credentials, service } = fields
  if (credentials && getEnvironment().tokensOnlyOnDevice) {
    let accountId = await saveAccount({ ...fields, credentials: undefined })
    saveDeviceSession(accountId, { credentials, service })
    return accountId
  }
  return saveAccount(fields)
}

async function saveAccount(fields: NewAccount): Promise<string> {
  let same = await getTables().accounts.load`
    WHERE "service" = ${fields.service}
  `
  let existing = same.find(i => i.url === fields.url)
  if (existing) {
    await getTables().accounts.update(existing.id, {
      avatar: fields.avatar,
      ...(!getEnvironment().tokensOnlyOnDevice && {
        credentials: fields.credentials,
        expired: false
      }),
      handle: fields.handle,
      server: fields.server,
      title: fields.title
    })
    return existing.id
  }
  return getTables().accounts.create({ follow: same.length === 0, ...fields })
}

export async function changeAccount(
  accountId: string,
  changes: AccountChanges
): Promise<void> {
  await getTables().accounts.update(accountId, changes)
  if (changes.categoryId !== undefined) {
    await recalcPostsReading({ global: true })
  }
}

/**
 * User could change the name or avatar on the service after the sign in.
 */
export async function updateAccountProfile(
  task: DownloadTask,
  account: AccountValue
): Promise<void> {
  if (needsDeviceSignIn(account, deviceSessions.get())) return
  let data = await tryLoadFeedData(task, account.service, account.url, {
    account: useDeviceTokens(account)
  })
  if (!data) return
  let changes: AccountChanges = {}
  if ((data.avatar ?? null) !== account.avatar) {
    changes.avatar = data.avatar ?? null
  }
  if (data.handle && data.handle !== account.handle) {
    changes.handle = data.handle
  }
  if (data.title !== account.title) changes.title = data.title
  if (Object.keys(changes).length > 0) {
    await changeAccount(account.id, changes)
  }
}

async function endDeviceSession(accountId: string): Promise<void> {
  let { [accountId]: session, ...rest } = deviceSessions.get()
  if (!session) return
  deviceSessions.set(rest)
  if (session.device === undefined) return
  await loaders[session.service].account!.endDeviceSession?.(session.device)
}

/**
 * App’s sign out deletes session keys from the device. Without it services
 * will list this device as signed in forever.
 */
export async function endDeviceSessions(): Promise<void> {
  await Promise.allSettled(
    Object.keys(deviceSessions.get()).map(endDeviceSession)
  )
}

/**
 * New sign in on this device replaces the previous session of the account.
 */
export async function setDeviceSession(
  accountId: string,
  session: DeviceSession
): Promise<void> {
  await endDeviceSession(accountId)
  saveDeviceSession(accountId, session)
}

/**
 * Service keeps keys of this account only on devices, and user did not
 * sign in on this one. Posts from other devices are still synced.
 */
export function needsDeviceSignIn(
  account: AccountValue,
  sessions: Record<string, DeviceSession>
): boolean {
  let synced = !getEnvironment().tokensOnlyOnDevice && account.credentials
  return !synced && !sessions[account.id]
}

/**
 * Sign in on another device could expire, while this one has own tokens.
 */
export function isSignInExpired(
  account: AccountValue,
  sessions: Record<string, DeviceSession>
): boolean {
  let session = sessions[account.id]
  return session?.credentials ? !!session.expired : account.expired
}

/**
 * This device can ask the service by this account right now: its sign in
 * is not expired and it does not wait for a sign in on this device.
 */
export function canUseAccount(account: AccountValue): boolean {
  let sessions = deviceSessions.get()
  return (
    !isSignInExpired(account, sessions) && !needsDeviceSignIn(account, sessions)
  )
}

let $accounts = lazyDbQuery(() => getTables().accounts.select())

/**
 * Dot on Accounts in the menu.
 */
export const accountsNeedSignIn = computed(
  [$accounts, deviceSessions],
  (accounts, sessions) => {
    return !!accounts?.some(account => {
      return (
        isSignInExpired(account, sessions) ||
        needsDeviceSignIn(account, sessions)
      )
    })
  }
)

/**
 * Account popup skips the sign-in form with it. Telegram always needs the form,
 * because we do not save the phone number.
 */
export function getSavedSignInField(
  service: AccountService
): 'handle' | 'server' | undefined {
  let field = loaders[service].account!.firstField
  return field === 'handle' || field === 'server' ? field : undefined
}

/**
 * Home page opens Accounts page with these parameters instead of the feeds.
 * It is loading during the cloud download, when accounts are not here yet.
 */
export const signInParams = atom<
  Loadable<undefined | { service?: AccountService }>
>({ status: 'loading' })

onEnvironment(() =>
  effect(
    [$accounts, deviceSessions, downloadingCloudData],
    (accounts, sessions, downloading) => {
      if (!accounts || downloading) {
        signInParams.set({ status: 'loading' })
      } else {
        let [first, ...others] = accounts.filter(account => {
          return needsDeviceSignIn(account, sessions)
        })
        if (!first) {
          signInParams.set({ status: 'ready', value: undefined })
        } else if (others.length > 0 || getSavedSignInField(first.service)) {
          // The form can not tell, which of the accounts it is for
          signInParams.set({ status: 'ready', value: {} })
        } else {
          signInParams.set({
            status: 'ready',
            value: { service: first.service }
          })
        }
      }
    }
  )
)

/**
 * Slow Reader sign-in calls it, because only the sign-in from the start page
 * leads to the home page, which does the same redirect.
 */
export function redirectIfDeviceSignInNeeded(): void {
  subscribeUntil(signInParams, params => {
    if (params.status === 'loading') return false
    if (params.value) {
      navigate({ params: params.value, popups: [], route: 'accounts' }, true)
    }
    return true
  })
}

/**
 * Slow feed page shows the sign-in note with it, because images and video
 * of some services load only by the session of this device.
 */
export function getOwnerToSignIn(
  $feed: ReadableAtom<FeedValue | undefined>
): ReadableAtom<AccountValue | undefined> {
  return computed(
    [$feed, $accounts, deviceSessions],
    (feed, accounts, sessions) => {
      return accounts?.find(account => {
        return (
          account.id === feed?.accountId &&
          !!loaders[account.service].getMedia &&
          needsDeviceSignIn(account, sessions)
        )
      })
    }
  )
}

/**
 * Account could be deleted on another device, while this one was closed.
 * The service should not list this device as signed in forever.
 */
async function endSessionsOfDeletedAccounts(): Promise<void> {
  let ids = Object.keys(deviceSessions.get())
  // Accounts are not here yet, when the cloud data is still downloading
  if (ids.length === 0 || downloadingCloudData.get()) return
  let accounts = await loadAccounts()
  for (let id of ids) {
    if (!accounts.some(account => account.id === id)) await endDeviceSession(id)
  }
}

onClient(() =>
  effect(openedDatabase, db => {
    if (db) void endSessionsOfDeletedAccounts()
  })
)

/**
 * Another account of the service takes the feeds, and the follows sync
 * keeps only feeds of the authors, which other accounts follow.
 */
export async function deleteAccount(accountId: string): Promise<void> {
  // Account leaves the list only in the end, after seconds of deleting posts
  let heir = await busyDuring(accountsMessages.get().deleting, async () => {
    let tables = getTables()
    let account = await loadAccount(accountId)
    let feeds = await tables.feeds.load`WHERE "accountId" = ${accountId}`
    let other =
      account && feeds.length > 0
        ? (await loadAccounts(account.service)).find(i => i.id !== accountId)
        : undefined
    await tables.posts.deleteWhere`"accountId" = ${accountId}`
    if (other) {
      await tables.feeds.update(
        feeds.map(feed => feed.id),
        { accountId: other.id }
      )
    } else {
      await tables.posts.deleteWhere`
        "feedId" IN (
          SELECT "id" FROM "feeds" WHERE "accountId" = ${accountId}
        )
      `
      await deleteFeedStats(feeds.map(feed => feed.id))
      await tables.filters.deleteWhere`
        "feedId" IN (SELECT "id" FROM "feeds" WHERE "accountId" = ${accountId})
      `
      await tables.feeds.deleteWhere`"accountId" = ${accountId}`
    }
    await tables.accounts.delete(accountId)
    return other
  })
  await endDeviceSession(accountId)
  if (heir) {
    // Running sync loaded feeds before they were moved to the heir
    await followsSyncing.get(heir.service)
    await syncFollows(heir.service)
  }
}

/**
 * Tokens for loaders. Bluesky saves them after every refresh.
 */
export function getAccountAuth(account: AccountValue): AccountAuth {
  let local = getEnvironment().tokensOnlyOnDevice
  let auth: AccountAuth = {
    account: useDeviceTokens(account),
    device: deviceSessions.get()[account.id]?.device,
    async expire() {
      let { credentials, service } = auth.account
      if (!local) {
        await changeAccount(account.id, { expired: true })
      } else if (credentials) {
        saveDeviceSession(account.id, { credentials, expired: true, service })
      }
    },
    async reload() {
      /* node:coverage ignore next 4 */
      if (hasCloud.get() && !local) {
        // Offline client will never be synchronized
        await Promise.race([getClient().waitFor('synchronized'), delay(5000)])
      }
      let synced = await loadAccount(account.id)
      if (
        !synced?.credentials ||
        synced.credentials.refreshToken ===
          auth.account.credentials?.refreshToken
      ) {
        return undefined
      }
      return synced.credentials
    },
    async save(credentials) {
      if (local) {
        saveDeviceSession(account.id, { credentials, service: account.service })
      } else {
        await changeAccount(account.id, { credentials })
      }
    }
  }
  return auth
}

export function isFollowingByAccount(
  account: AccountValue,
  url: string
): Promise<boolean> {
  return loaders[account.service].account!.isFollowing(
    getAccountAuth(account),
    url
  )
}

export function followByAccount(
  account: AccountValue,
  url: string
): Promise<void> {
  return loaders[account.service].account!.follow(getAccountAuth(account), url)
}

export function unfollowByAccount(
  account: AccountValue,
  url: string
): Promise<void> {
  return loaders[account.service].account!.unfollow(
    getAccountAuth(account),
    url
  )
}

/**
 * Unfollows by every account, which follows the URL, before deleting
 * the feed, since follows sync would create the feed again.
 */
export async function unfollowFeed(
  feed: FeedValue,
  $error: WritableAtom<string | undefined>
): Promise<void> {
  let accounts = isAccountService(feed.loader)
    ? await loadAccounts(feed.loader)
    : []
  let owner = accounts.find(i => i.id === feed.accountId)
  let unfollowed = await callAccountApi($error, async () => {
    if (owner) await unfollowByAccount(owner, feed.url)
    for (let other of accounts) {
      if (other === owner || other.expired) continue
      if (await isFollowingByAccount(other, feed.url)) {
        await unfollowByAccount(other, feed.url)
      }
    }
  })
  if (unfollowed) await deleteFeed(feed.id)
}

/**
 * Offline check of following: refresh puts posts of followed authors
 * without a feed to the account.
 */
export async function hasAccountPostsBy(
  accountId: string,
  url: string
): Promise<boolean> {
  let rows = await getCrdt().select`
    SELECT "id" FROM "posts" WHERE "accountId" = ${accountId}
      AND COALESCE(
        json_extract("repostedBy", '$.url'), json_extract("author", '$.url')
      ) = ${url}
    LIMIT 1
  `
  return rows.length > 0
}

/**
 * Feed of the author or hashtag, which account updates by timeline loading,
 * not direct feed request.
 *
 * ID is taken from the URL, so other devices and accounts will create
 * the same feed instead of a duplicate.
 */
export function toVirtualFeed(
  account: AccountValue,
  author: { url: string } & FollowedAuthor
): { id: string } & NewFeed {
  return {
    accountId: account.id,
    avatar: author.avatar,
    id: getStableId(`feed ${author.url}`),
    lastPublishedAt: author.lastPublishedAt,
    loader: account.service,
    loaderData: author.loaderData,
    originTitle: author.title,
    title: author.title,
    url: author.url
  }
}

/**
 * User changed the author, which the account follows without a feed.
 * The new feed takes author’s posts from the account.
 */
export async function addVirtualFeed(
  account: AccountValue,
  fields: NewFeed
): Promise<string> {
  let feedId = await addFeed({
    id: getStableId(`feed ${fields.url}`),
    ...fields,
    accountId: account.id
  })
  let posts = getTables().posts
  await posts.updateWhere({ accountId: null, feedId })`
    "accountId" = ${account.id} AND COALESCE(
      json_extract("repostedBy", '$.url'), json_extract("author", '$.url')
    ) = ${fields.url}
  `
  // The feed is the author of own posts
  await posts.updateWhere({ author: null })`
    "feedId" = ${feedId} AND "repostedBy" IS NULL
  `
  await recalcPostsReading({ feedId })
  return feedId
}

let followsSyncing = new Map<AccountService, Promise<void>>()

onClient(() => () => {
  followsSyncing.clear()
})

/**
 * Follows are synced once per day on any device.
 */
export function needFollowsSync(account: AccountValue): boolean {
  if (!canUseAccount(account)) return false
  let now = nowInSeconds()
  return !account.followsSyncedAt || now - account.followsSyncedAt >= 86400
}

/**
 * Feeds of the service’s accounts show the authors, which these accounts
 * follow on the service. Feed of unfollowed author moves to another account,
 * which follows the author, or is deleted with posts.
 *
 * Feeds are deleted only if follows of every account were loaded, since
 * the account with unknown follows could follow the author.
 */
async function loadFollows(service: AccountService): Promise<void> {
  let tables = getTables()
  let [accounts, feeds] = await Promise.all([
    loadAccounts(service),
    tables.feeds.load``
  ])
  let owners = new Set(feeds.map(feed => feed.accountId))
  let followers = new Map<string, AccountValue[]>()
  let authors = new Map<string, { url: string } & FollowedAuthor>()
  let synced = new Set<string>()
  let complete = true
  for (let account of accounts) {
    if (!canUseAccount(account)) {
      complete = false
      continue
    }
    let follows: FollowedAuthor[]
    try {
      follows = await loaders[service].account!.getFollows(
        getAccountAuth(account)
      )
    } catch (e) {
      if (!isRemoteError(e)) throw e
      complete = false
      continue
    }
    // Broken answer must not delete all feeds
    if (follows.length === 0 && owners.has(account.id)) {
      complete = false
      continue
    }
    synced.add(account.id)
    for (let author of follows) {
      if (!author.url) continue
      let key = getOriginKey(service, author.loaderData) ?? author.url
      if (!authors.has(key)) authors.set(key, { ...author, url: author.url })
      followers.set(key, [...(followers.get(key) ?? []), account])
    }
  }

  let byKey = new Map<string, FeedValue>()
  for (let feed of feeds) {
    byKey.set(feed.url, feed)
    let key = getOriginKey(feed.loader, feed.loaderData)
    if (key) byKey.set(key, feed)
  }
  let feedKeys = new Map<string, string>()
  let changed: [string, FeedChanges][] = []
  for (let [key, author] of authors) {
    let feed = byKey.get(key) ?? byKey.get(author.url)
    if (!feed) continue
    feedKeys.set(feed.id, key)
    let changes: FeedChanges = {}
    if (feed.url !== author.url) {
      changes.url = author.url
      changes.originTitle = author.title
      if (feed.title === feed.originTitle) changes.title = author.title
    }
    if (!feed.loaderData && author.loaderData) {
      changes.loaderData = author.loaderData
    }
    if ((author.lastPublishedAt ?? 0) > (feed.lastPublishedAt ?? 0)) {
      changes.lastPublishedAt = author.lastPublishedAt
    }
    if (Object.keys(changes).length > 0) changed.push([feed.id, changes])
  }
  await getCrdt().batch(() => {
    for (let [id, changes] of changed) void tables.feeds.update(id, changes)
  })

  // Mastodon makes followers follow the new account of the moved author
  let keyByUrl = new Map([...authors].map(([key, i]) => [i.url, key]))
  let skipped = new Set<string>()
  for (let feed of feeds) {
    if (!feed.accountId || !synced.has(feed.accountId)) continue
    if (feedKeys.has(feed.id)) continue
    let moved
    try {
      moved = await loaders[feed.loader].getMovedTo?.(feed.url)
    } catch (e) {
      if (!isRemoteError(e)) throw e
      // Account was deleted, not moved
      if (!HTTPStatusError.is(e, [404, 410])) skipped.add(feed.id)
      continue
    }
    if (!moved) continue
    let key = keyByUrl.get(moved.url)
    if (!key) continue
    if ((await moveFeed(feed, moved)) === feed.id) {
      feedKeys.set(feed.id, key)
    } else {
      skipped.add(feed.id)
    }
  }
  let claimed = new Set(feedKeys.values())
  await tables.feeds.create(
    [...authors]
      .filter(([key]) => !claimed.has(key))
      .map(([key, author]) => toVirtualFeed(followers.get(key)![0]!, author))
  )
  for (let feed of feeds) {
    if (!feed.accountId || !synced.has(feed.accountId)) continue
    if (skipped.has(feed.id)) continue
    let list = followers.get(feedKeys.get(feed.id) ?? '') ?? []
    if (list.some(account => account.id === feed.accountId)) continue
    if (list[0]) {
      await tables.feeds.update(feed.id, { accountId: list[0].id })
    } else if (complete) {
      await deleteFeed(feed.id)
    }
  }
  await loadLastPublished(service, [...synced])
  await tables.accounts.update([...synced], {
    followsSyncedAt: nowInSeconds()
  })
}

/**
 * Home timeline could have no author’s posts since the follow, so dead feeds
 * page needs the service to tell the newest post.
 */
async function loadLastPublished(
  service: AccountService,
  accountIds: string[]
): Promise<void> {
  let load = loaders[service].account!.getLastPublishedAt
  if (!load) return
  let feeds = await getTables().feeds.load`
    WHERE "lastPublishedAt" IS NULL AND "accountId" IN (
      SELECT "value" FROM json_each(${JSON.stringify(accountIds)})
    )
  `
  await createQueue(feeds).start(
    6,
    feed => async task => {
      let lastPublishedAt = await load(task, feed)
      if (lastPublishedAt) {
        await getTables().feeds.update(feed.id, { lastPublishedAt })
      }
    },
    {
      onRequestError() {},
      onTaskFail(feed, error) {
        if (!isRemoteError(error)) warn(error)
      }
    }
  )
}

/**
 * Offline or expired account will be synced again on the next call.
 */
export function syncFollows(service: AccountService): Promise<void> {
  let running = followsSyncing.get(service)
  if (running) return running
  let sync = loadFollows(service)
    .catch((e: unknown) => {
      if (!isRemoteError(e)) warn(e)
    })
    .finally(() => {
      followsSyncing.delete(service)
    })
  followsSyncing.set(service, sync)
  return sync
}

export async function addRecentFollows(
  accounts: AccountValue[]
): Promise<void> {
  for (let account of accounts) {
    let load = loaders[account.service].account!.getRecentFollows
    if (!load) continue
    let own = await getTables().feeds.load`WHERE "accountId" = ${account.id}`
    let follows: FollowedAuthor[]
    try {
      follows = await load(
        getAccountAuth(account),
        Math.max(
          account.followsSyncedAt ?? 0,
          ...own.map(feed => feed.refreshedAt ?? 0)
        ),
        own
      )
    } catch (e) {
      if (!isRemoteError(e)) warn(e)
      continue
    }
    let feeds = await loadFeedsByUrls()
    await getTables().feeds.create(
      follows
        .filter(author => {
          let key = getOriginKey(account.service, author.loaderData)
          return (
            author.url && !feeds.has(author.url) && !(key && feeds.has(key))
          )
        })
        .map(author => toVirtualFeed(account, { ...author, url: author.url! }))
    )
  }
}

/**
 * Posts, which user read in Telegram’s app, are deleted here. Posts returned
 * to unread here are skipped: Telegram’s read position can not go back.
 */
export async function deletePostsReadInService(): Promise<void> {
  let accounts = (await loadAccounts()).filter(account => {
    return (
      loaders[account.service].account!.getReadPosts && canUseAccount(account)
    )
  })
  if (accounts.length === 0) return
  let unread = await getCrdt().select<{
    accountId: string
    feedId: string
    id: string
    originId: string
  }>`
    SELECT "posts"."id", "posts"."originId", "posts"."feedId",
      "feeds"."accountId"
    FROM "posts"
    JOIN "feeds" ON "feeds"."id" = "posts"."feedId"
    WHERE "posts"."read" = 0 AND "posts"."readAt" IS NULL
      AND "feeds"."accountId" IN (
      SELECT "value" FROM json_each(${JSON.stringify(accounts.map(i => i.id))})
    )
  `
  let read: string[] = []
  for (let [feedId, posts] of Map.groupBy(unread, post => post.feedId)) {
    let account = accounts.find(i => i.id === posts[0]!.accountId)!
    let feed = (await loadFeed(feedId)) as FeedValue
    try {
      let readOriginIds = new Set(
        await loaders[account.service].account!.getReadPosts!(
          getAccountAuth(account),
          feed,
          posts.map(post => post.originId)
        )
      )
      read.push(
        ...posts.filter(i => readOriginIds.has(i.originId)).map(i => i.id)
      )
    } catch (e) {
      if (!isRemoteError(e)) throw e
    }
  }
  if (read.length > 0) await deletePost(read)
}

/**
 * Once a day on any device feeds of accounts are compared with follows
 * on their services.
 */
export async function syncAccounts(accounts: AccountValue[]): Promise<void> {
  let services = new Set(accounts.filter(needFollowsSync).map(i => i.service))
  await Promise.all([...services].map(syncFollows))
  // Telegram loaded the whole chat list for follows, so only now it can find
  // posts, which were read in Telegram’s app in channels without news
  try {
    await deletePostsReadInService()
  } catch (e) {
    warn(e)
  }
}

/**
 * Data between opening service’s page and the return from it.
 */
interface PendingSignIn {
  data: unknown
  service: AccountService
  startedAt: number
  state: string
}

export function startAccountSignIn(
  service: AccountService,
  input: string
): Promise<SignInStep<unknown>> {
  return loaders[service].account!.startSignIn(input)
}

export function continueAccountSignIn(
  service: AccountService,
  data: unknown,
  answer: SignInAnswer
): Promise<SignInStep<unknown>> {
  return loaders[service].account!.continueSignIn(data, answer)
}

/**
 * Other errors are app bugs: user gets a generic text, developers a warning.
 */
export function signInErrorToMessage(error: unknown): string {
  if (error instanceof UserFacingError || NetworkError.is(error)) {
    return errorToMessage(error)
  } else {
    warn(error)
    return accountsMessages.get().signInFailed
  }
}

/**
 * Open service’s page and return URL fragment, when user will return back.
 * Web leaves the app, so the next Accounts page will call `returnToAccountSignIn()`.
 */
export function openAccountSignInPage(
  service: AccountService,
  step: Extract<SignInStep<unknown>, { type: 'open' }>
): Promise<string | undefined> {
  let env = getEnvironment()
  env.persistentStore['slowreader:accountSignIn'] = JSON.stringify({
    data: step.data,
    service,
    startedAt: currentTime(),
    state: step.state
  } satisfies PendingSignIn)
  return env.openOAuthPage(step.url)
}

/**
 * Secrets of the abandoned sign in should not live on the disk forever.
 * Services’ codes expire in a few minutes anyway.
 */
function takePendingSignIn(): PendingSignIn | undefined {
  let store = getEnvironment().persistentStore
  let json = store['slowreader:accountSignIn']
  delete store['slowreader:accountSignIn']
  if (!json) return undefined
  let pending = JSON.parse(json) as PendingSignIn
  if (currentTime() - pending.startedAt > 10 * 60_000) return undefined
  return pending
}

/**
 * Takes URL fragment of the return from service’s page and continue
 * the sign in. Returns `undefined` if user denied the access.
 */
export async function returnToAccountSignIn(
  callback: string
): Promise<{ service: AccountService; step: SignInStep<unknown> } | undefined> {
  let params = new URLSearchParams(callback)
  let pending = takePendingSignIn()
  if (!pending || params.get('state') !== pending.state) {
    throw new Error('No data of the started sign in')
  }
  let error = params.get('error')
  if (error === 'access_denied') return undefined
  if (error) {
    throw new Error(
      `Sign in error: ${params.get('error_description') ?? error}`
    )
  }
  return {
    service: pending.service,
    step: await continueAccountSignIn(pending.service, pending.data, {
      params,
      type: 'return'
    })
  }
}

export function getUserPostUrl(
  post: { accountId?: null | string; url?: null | string },
  accounts: SqlStoreValue<AccountValue[]>
): string | undefined {
  let url = post.url ?? undefined
  if (!url || accounts.status !== 'ready') return url
  let parsed = URL.parse(url)
  if (!parsed) return url
  let suitable = accounts.value.filter(i =>
    loaders[i.service].isPostUrl?.(parsed)
  )
  let account = suitable.find(i => i.id === post.accountId) ?? suitable[0]
  if (!account) return url
  return (
    loaders[account.service].account?.getUserPostUrl?.(account.server, url) ??
    url
  )
}

export type UserPostUrl = (post: {
  accountId?: null | string
  url?: null | string
}) => string | undefined

/**
 * One store for the whole list, since every post would create own store
 * with parsed accounts.
 */
export function getUserPostUrls(): ReadableAtom<UserPostUrl> {
  return computed(getAccounts(), (accounts): UserPostUrl => {
    return post => getUserPostUrl(post, accounts)
  })
}

let testAccountId = 0

export function testAccount(account: Partial<AccountValue> = {}): AccountValue {
  testAccountId += 1
  return {
    avatar: null,
    categoryId: GENERAL_CATEGORY,
    credentials: {
      accessToken: 'token',
      clientId: 'client',
      clientSecret: null,
      dpopKey: null,
      expiresAt: null,
      refreshToken: null,
      tokenUrl: 'https://mastodon.social/oauth/token'
    },
    expired: false,
    follow: false,
    followsSyncedAt: null,
    handle: `@user${testAccountId}@mastodon.social`,
    id: `account-${testAccountId}`,
    lastOriginId: null,
    lastPublishedAt: null,
    reading: 'fast',
    refreshedAt: null,
    server: 'https://mastodon.social',
    service: 'mastodon',
    title: `User ${testAccountId}`,
    url: `https://mastodon.social/@user${testAccountId}`,
    ...account
  }
}

/**
 * Follow and unfollow on the service before changing anything locally,
 * since offline the service will keep the old state.
 */
export async function callAccountApi(
  $error: WritableAtom<string | undefined>,
  cb: () => Promise<void>
): Promise<boolean> {
  $error.set(undefined)
  try {
    await cb()
    return true
  } catch (e) {
    $error.set(errorToMessage(e))
    return false
  }
}
