// Single place with all database tables. Every table is a CRDT LWW map
// on top of SQL database, which is filled by actions from Logux log.

import type { ClientMeta, CrossTabClient } from '@logux/client'
import {
  bigint,
  boolean,
  type CrdtDatabase,
  type CrdtJsonType,
  type NewCrdtRow,
  type CrdtRowFields,
  type CrdtTable,
  type CrdtTableRow,
  createCrdtDatabase,
  crdtTableToActions,
  defineCrdtTable,
  json,
  number,
  oneOf,
  optional,
  string
} from '@logux/client/db'
import type { Action, MetaTime } from '@logux/core'
import type { Database, SqlStoreValue } from '@nanostores/sql'
import { atom, effect, onMount, type ReadableAtom } from 'nanostores'

import { busyDuring } from './busy.ts'
import {
  database,
  onClient,
  receivingProgress,
  resetDatabase
} from './client.ts'
import { getEnvironment } from './environment.ts'
import { fatal, showCrash, warn } from './errors.ts'
import { warnIfOpened } from './lib/sign-out.ts'
import { textOf, waitLoading } from './lib/stores.ts'
import type { LoaderName } from './loader/index.ts'
import { type LogTracker, trackLog } from './log.ts'
import { commonMessages } from './messages/index.ts'
import { stateMigrations } from './migrations.ts'
import type { UsefulReaderName } from './readers/common.ts'
import {
  downloadingCloudData,
  hasCloud,
  stateMigratedTo,
  syncedSettingsLoading,
  uploadingLocalData
} from './settings.ts'

/**
 * ID of the virtual category for feeds without a category. Two underscores
 * to not be taken by a user’s category, which has a random ID.
 */
export const GENERAL_CATEGORY = '__general'

/**
 * Category of the app’s own feeds. Fixed, since every new user creates it.
 */
export const SLOW_READER_CATEGORY = '__slowreader'

const READERS = ['feed', 'list'] as const satisfies readonly UsefulReaderName[]

const READINGS = ['fast', 'slow'] as const

/**
 * What user did with the post without like or dislike.
 */
export type PostInterest = 'link' | 'open' | 'share'

export type ReactionType = 'dislike' | 'like' | PostInterest

export const ACCOUNT_SERVICES = ['mastodon', 'bluesky', 'telegram'] as const

export type AccountService = (typeof ACCOUNT_SERVICES)[number]

/**
 * Private JWK of the DPoP key. It is synced, so another device could use
 * the tokens bound to it.
 */
let dpopKeyShape = {
  crv: string(),
  d: string(),
  kty: string(),
  x: string(),
  y: string()
}

let credentialsShape = {
  accessToken: string(),
  clientId: string(),
  clientSecret: optional(string()),
  dpopKey: optional(json(dpopKeyShape)),
  expiresAt: optional(bigint()),
  refreshToken: optional(string()),
  tokenUrl: string()
}

export type AccountCredentials = CrdtJsonType<typeof credentialsShape>
export type DpopKey = CrdtJsonType<typeof dpopKeyShape>

export const accountsTable = defineCrdtTable(
  'accounts',
  {
    avatar: optional(string()),
    categoryId: string({ default: GENERAL_CATEGORY }),
    credentials: optional(json(credentialsShape)),
    expired: boolean({ default: false }),
    follow: boolean({ default: false }),
    followsSyncedAt: optional(bigint()),
    handle: string(),
    lastOriginId: optional(string()),
    lastPublishedAt: optional(bigint()),
    reading: oneOf(READINGS, { default: 'fast' }),
    refreshedAt: optional(bigint()),
    server: string(),
    service: oneOf(ACCOUNT_SERVICES),
    title: string(),
    url: string()
  },
  ['title']
)

export const categoriesTable = defineCrdtTable(
  'categories',
  {
    reader: optional(oneOf(READERS)),
    title: string()
  },
  ['title']
)

export const feedsTable = defineCrdtTable(
  'feeds',
  {
    accountId: optional(string()),
    avatar: optional(string()),
    categoryId: optional(string()),
    createdAt: optional(bigint()),
    extract: optional(boolean()),
    frequency: optional(number()),
    keptAt: optional(bigint()),
    lastOriginId: optional(string()),
    lastPublishedAt: optional(bigint()),
    loader: string<LoaderName>(),
    loaderData: optional(string()),
    originTitle: optional(string()),
    protected: optional(boolean()),
    reader: optional(oneOf(READERS)),
    reading: optional(oneOf(READINGS)),
    refreshedAt: optional(bigint()),
    title: string(),
    url: string()
  },
  [
    // Category reader and feeds list
    ['categoryId', 'title'],
    // Duplicate check on adding a feed and on OPML import
    'url',
    'title'
  ]
)

export const filtersTable = defineCrdtTable(
  'filters',
  {
    action: oneOf(['delete', 'fast', 'slow']),
    changedAt: optional(bigint()),
    feedId: optional(string()),
    priority: number(),
    query: string()
  },
  [
    // Filters of the feed in their order, and global ones by `IS NULL`
    ['feedId', 'priority']
  ]
)

let sampleAuthorShape = {
  // The source of the post in Read later to move it back
  accountId: optional(string()),
  feedId: optional(string()),
  // 'page' is for direct link added for Read later without feed
  loader: optional(string<'page' | LoaderName>()),
  title: string(),
  url: optional(string())
}

let authorShape = {
  ...sampleAuthorShape,
  avatar: optional(string())
}

let mediaSourceShape = {
  type: string(),
  url: string()
}

let mediaCopyShape = {
  url: string(),
  width: number()
}

let sampleMediaShape = {
  fromText: optional(boolean()),
  name: optional(string()),
  sensitive: optional(boolean()),
  type: string()
}

let mediaShape = {
  ...sampleMediaShape,
  alt: optional(string()),
  // Smaller copies of the image for a page, which has no file from `url` yet
  copies: optional(json([json(mediaCopyShape)])),
  placeholder: optional(string()),
  poster: optional(string()),
  sources: optional(json([json(mediaSourceShape)])),
  url: string()
}

/**
 * Sizes from the feed are only hints, so they are replaced by real sizes
 * after the image loading. `approximate` sizes are useful only for ratio.
 */
let mediaSizeShape = {
  approximate: optional(boolean()),
  bytes: optional(number()),
  height: optional(number()),
  width: optional(number())
}

let pollOptionShape = {
  title: string()
}

let pollShape = {
  options: json([json(pollOptionShape)])
}

let previewShape = {
  description: optional(string()),
  image: optional(string()),
  title: optional(string()),
  url: string()
}

/**
 * Facts for the post rendering, which need the network or are too expensive
 * to calculate on every render.
 */
let signalsShape = {
  threadPosition: optional(number()),
  threadSize: optional(number())
}

/**
 * Quotes are only one level deep, so the quote of the quoted post
 * is only a link.
 */
let quotedTextShape = {
  full: optional(string()),
  lang: optional(string()),
  missing: boolean(),
  poll: optional(json(pollShape)),
  preview: optional(json(previewShape)),
  quotedUrl: optional(string()),
  signals: optional(json(signalsShape)),
  title: optional(string()),
  updatedAt: optional(bigint()),
  url: optional(string()),
  warning: optional(string())
}

let sampleQuotedShape = {
  ...quotedTextShape,
  author: optional(json(sampleAuthorShape)),
  media: optional(json([json(sampleMediaShape)]))
}

let quotedShape = {
  ...quotedTextShape,
  author: optional(json(authorShape)),
  media: optional(json([json(mediaShape)])),
  mediaSizes: optional(json([optional(json(mediaSizeShape))])),
  publishedAt: optional(bigint())
}

/**
 * Shared with samples, so a new post field gets into them by itself.
 */
let contentShape = {
  full: optional(string()),
  intro: optional(string()),
  lang: optional(string()),
  paid: optional(boolean()),
  poll: optional(json(pollShape)),
  preview: optional(json(previewShape)),
  signals: optional(json(signalsShape)),
  story: optional(boolean()),
  title: optional(string()),
  unsupported: optional(boolean()),
  // -1 for posts with the edited mark, but without the time
  updatedAt: optional(bigint()),
  warning: optional(string())
}

let sampleShape = {
  ...contentShape,
  author: optional(json(sampleAuthorShape)),
  media: optional(json([json(sampleMediaShape)])),
  quoted: optional(json(sampleQuotedShape)),
  replied: optional(json(sampleQuotedShape)),
  repostedBy: optional(json(sampleAuthorShape))
}

export type PostAuthor = CrdtJsonType<typeof authorShape>
export type PostMedia = CrdtJsonType<typeof mediaShape>
export type MediaSize = CrdtJsonType<typeof mediaSizeShape>
export type PostPoll = CrdtJsonType<typeof pollShape>
export type PostPreview = CrdtJsonType<typeof previewShape>
export type QuotedPost = CrdtJsonType<typeof quotedShape>
export type PostSignals = CrdtJsonType<typeof signalsShape>
export type PostSample = CrdtJsonType<typeof sampleShape>

export const postsTable = defineCrdtTable(
  'posts',
  {
    ...contentShape,
    accountId: optional(string()),
    // Only when the feed is not the author, like for reposts
    author: optional(json(authorShape)),
    expiresAt: optional(bigint()),
    feedId: optional(string()),
    later: optional(bigint()),
    loaderData: optional(string()),
    media: optional(json([json(mediaShape)])),
    // Separated from media to fill it after the first image loading
    mediaSizes: optional(json([optional(json(mediaSizeShape))])),
    // Thread’s parts after the first post, which readers show in its card
    merged: boolean({ default: false }),
    originId: string(),
    publishedAt: bigint(),
    quoted: optional(json(quotedShape)),
    // 1 is still on the reader’s page, 2 left it and is only in the history
    read: number<0 | 1 | 2>({ default: 0 }),
    // Stays after the return to unread to know that user asked for it
    readAt: optional(bigint()),
    reading: oneOf(READINGS, { default: 'slow' }),
    replied: optional(json(quotedShape)),
    repostedBy: optional(json(authorShape)),
    sortedAt: bigint(),
    threadId: optional(string()),
    url: optional(string())
  },
  [
    // Pages of the feed reader and of the list reader, and unread counters
    // of the menu. `id` repeats the cursor of the readers to keep the pages
    // sorted by the index
    ['feedId', 'reading', 'read', 'merged', 'sortedAt DESC', 'id DESC'],
    // The same for a category, and total posts count
    ['reading', 'read', 'merged', 'sortedAt DESC', 'id DESC'],
    // The same for posts of the account without a feed
    ['accountId', 'reading', 'read', 'merged', 'sortedAt DESC', 'id DESC'],
    // Read later page
    ['later DESC', 'id DESC'],
    // Parts of the thread
    ['feedId', 'threadId'],
    ['accountId', 'threadId'],
    'publishedAt DESC',
    'expiresAt'
  ]
)

export const reactionsTable = defineCrdtTable(
  'reactions',
  {
    at: bigint(),
    feedId: string(),
    type: string<ReactionType>(),
    url: optional(string())
  },
  [
    // Reacted posts in the feed popup
    ['feedId', 'at DESC']
  ]
)

/**
 * Copy of the reacted post to check new filters against it. It lives
 * while the reaction with the same ID lives.
 */
export const samplesTable = defineCrdtTable('samples', {
  post: json(sampleShape)
})

export const settingsTable = defineCrdtTable('settings', {
  // Creation sets only it, since other devices could create the row too
  createdAt: optional(bigint()),
  deadFeedsSeenAt: optional(bigint()),
  devtoolDisabledLoaderMethods: optional(json([string()])),
  fastPostsMaxAge: optional(number()),
  generalReader: optional(oneOf(READERS)),
  markReadOn: optional(oneOf(['none', 'open'])),
  newFeedPosts: optional(number()),
  nightLock: optional(
    json({ enabled: boolean(), from: number(), to: number() })
  ),
  openWarnings: optional(boolean()),
  remindUseful: optional(boolean()),
  removeTrackers: optional(boolean()),
  showReadFeeds: optional(boolean()),
  showSensitiveMedia: optional(boolean()),
  showUsageBalance: optional(boolean()),
  stateMigratedTo: optional(number()),
  trackUsage: optional(boolean())
})

export const usagesTable = defineCrdtTable(
  'usages',
  {
    categoryId: optional(string()),
    from: bigint(),
    to: bigint(),
    type: oneOf(READINGS)
  },
  ['to']
)

/**
 * Posts of the feed, which user saw on one device, by days. Every device
 * writes only own rows to not lose counts of another device.
 */
export const viewsTable = defineCrdtTable(
  'views',
  {
    // The last day when the device saw the feed
    day: number(),
    days: json([json({ count: number(), day: number() })]),
    feedId: string()
  },
  ['feedId']
)

type AccountsSchema = typeof accountsTable.schema
type CategoriesSchema = typeof categoriesTable.schema
type FeedsSchema = typeof feedsTable.schema
type FiltersSchema = typeof filtersTable.schema
type PostsSchema = typeof postsTable.schema
type ReactionsSchema = typeof reactionsTable.schema
type SamplesSchema = typeof samplesTable.schema
type SettingsSchema = typeof settingsTable.schema
type UsagesSchema = typeof usagesTable.schema
type ViewsSchema = typeof viewsTable.schema

export type AccountValue = CrdtTableRow<AccountsSchema>
export type CategoryValue = CrdtTableRow<CategoriesSchema>
export type FeedValue = CrdtTableRow<FeedsSchema>
export type FilterValue = CrdtTableRow<FiltersSchema>
export type PostValue = CrdtTableRow<PostsSchema>
export type ReactionValue = CrdtTableRow<ReactionsSchema>
export type SampleValue = CrdtTableRow<SamplesSchema>
export type SettingsValue = CrdtTableRow<SettingsSchema>
export type UsageValue = CrdtTableRow<UsagesSchema>
export type ViewValue = CrdtTableRow<ViewsSchema>

export type NewAccount = NewCrdtRow<AccountsSchema>
export type NewCategory = NewCrdtRow<CategoriesSchema>
export type NewFeed = NewCrdtRow<FeedsSchema>
export type NewFilter = NewCrdtRow<FiltersSchema>
export type NewPost = NewCrdtRow<PostsSchema>
export type NewReaction = NewCrdtRow<ReactionsSchema>
export type NewSample = NewCrdtRow<SamplesSchema>
export type NewView = NewCrdtRow<ViewsSchema>

export type AccountChanges = Partial<CrdtRowFields<AccountsSchema>>
export type CategoryChanges = Partial<CrdtRowFields<CategoriesSchema>>
export type FeedChanges = Partial<CrdtRowFields<FeedsSchema>>
export type FilterChanges = Partial<CrdtRowFields<FiltersSchema>>
export type PostChanges = Partial<CrdtRowFields<PostsSchema>>
export type SettingsChanges = Partial<CrdtRowFields<SettingsSchema>>

export interface Tables {
  accounts: CrdtTable<AccountsSchema>
  categories: CrdtTable<CategoriesSchema>
  feeds: CrdtTable<FeedsSchema>
  filters: CrdtTable<FiltersSchema>
  posts: CrdtTable<PostsSchema>
  reactions: CrdtTable<ReactionsSchema>
  samples: CrdtTable<SamplesSchema>
  settings: CrdtTable<SettingsSchema>
  usages: CrdtTable<UsagesSchema>
  views: CrdtTable<ViewsSchema>
}

let currentCrdt: CrdtDatabase | undefined
let currentTables: Tables | undefined
let currentTracker: LogTracker | undefined

/**
 * Tell that the next database will be filled from the server, not from
 * the local log. Call it on sign in to the existing account.
 */
export function markDatabaseDownloading(): void {
  downloadingCloudData.set(true)
}

/**
 * Tables of the database of the current user.
 */
export function getTables(): Tables {
  /* node:coverage ignore next 3 */
  if (!currentTables) {
    throw new Error('No Slow Reader database')
  }
  return currentTables
}

/**
 * CRDT database of the current user to subscribe to the applied actions.
 */
export function getCrdt(): CrdtDatabase {
  /* node:coverage ignore next 3 */
  if (!currentCrdt) {
    throw new Error('No Slow Reader database')
  }
  return currentCrdt
}

/**
 * Sign-out closes the database, so async tasks started before it should
 * check it to stop instead of throwing.
 */
export function hasDatabase(): boolean {
  return !!currentTables
}

/**
 * Database of the current user. It is a store to re-create SQL queries
 * on sign in and sign out.
 */
export const openedDatabase = atom<Database | undefined>()

/**
 * Store of the query on the current user’s database. It is `undefined`
 * while the query is loading and re-runs the query on sign in and sign out.
 */
export function lazyDbQuery<Value>(
  query: (db: Database) => ReadableAtom<SqlStoreValue<Value>>
): ReadableAtom<undefined | Value>
export function lazyDbQuery<Value, Result>(
  query: (db: Database) => ReadableAtom<SqlStoreValue<Value>>,
  map: (value: Value) => Result
): ReadableAtom<Result | undefined>
export function lazyDbQuery(
  query: (db: Database) => ReadableAtom<SqlStoreValue>,
  map = (value: unknown): unknown => value
): ReadableAtom<unknown> {
  let $result = atom<unknown>()
  onMount($result, () =>
    effect(openedDatabase, db => {
      $result.set(undefined)
      if (!db) return
      return query(db).subscribe(value => {
        $result.set(value.status === 'ready' ? map(value.value) : undefined)
      })
    })
  )
  return $result
}

/**
 * Database of the current user for queries across few tables.
 */
export function getDatabase(): Database {
  let db = openedDatabase.get()
  /* node:coverage ignore next 3 */
  if (!db) {
    throw new Error('No Slow Reader database')
  }
  return db
}

export async function getDatabaseSize(): Promise<number> {
  let rows = await getCrdt().select<{ size: number }>`
    SELECT page_count * page_size AS size
    FROM pragma_page_count(), pragma_page_size()
  `
  // The stopped database returns no rows
  return rows[0]?.size ?? 0
}

/**
 * Rewrite the whole database file to free all the space taken by deleted
 * rows. It blocks the database for the time proportional to its size,
 * so it is called only on the user’s request.
 */
export async function rebuildDatabase(): Promise<void> {
  await getCrdt().ready
  await getDatabase().exec`VACUUM`
}

/**
 * Return a limited number of the pages of deleted rows to the OS. It does not
 * rewrite the file, so it can be called after every mass deletion.
 */
export async function freeDatabasePages(): Promise<void> {
  if (!hasDatabase()) return
  await getCrdt().freePages(1000)
}

/**
 * Remove all rows from all tables, but keep the database working.
 * For tests and visual stories: the client can’t be replaced on the same
 * page, since mounted SQL stores keep the subscription to the old database.
 */
export async function cleanDatabase(): Promise<void> {
  await currentCrdt?.empty()
}

/**
 * Actions restored from the tables to rebuild a reducer. The log keeps
 * only actions, which are not derivable from the tables. The tables are
 * read after the migration to not get them in the middle of the replay.
 */
export async function getTableActions(
  plurals: (keyof Tables)[]
): Promise<[Action, MetaTime][]> {
  let crdt = currentCrdt
  let tables = currentTables
  if (!crdt || !tables) return []
  if (!(await crdt.ready)) return []
  return crdtTableToActions(plurals.map(plural => tables[plural]))
}

export function reportDatabaseError(error: unknown): void {
  if (
    hasDatabase() &&
    !hasCloud.get() &&
    /SQLITE_(CORRUPT|FULL|IOERR|NOTADB)/.test(String(error))
  ) {
    showCrash(error)
    return
  }
  warn(error)
  if (
    hasDatabase() &&
    hasCloud.get() &&
    !String(error).includes('SQLITE_BUSY')
  ) {
    void resetDatabase('broken-db', error)
  }
}

const UPLOAD_LOCK = 'slowreader:upload'

let releaseOwnUpload: (() => void) | undefined

/**
 * Other tabs see the upload mark too, so the sign-up tab takes the lock
 * before setting the mark.
 */
export function startUpload(): void {
  let uploaded = new Promise<void>(resolve => {
    releaseOwnUpload = resolve
  })
  void navigator.locks.request(UPLOAD_LOCK, () => uploaded)
  uploadingLocalData.set(true)
}

async function uploadLocalData(
  logux: CrossTabClient,
  crdt: CrdtDatabase,
  tracker: LogTracker | undefined
): Promise<void> {
  let tables = getTables()
  let entries = await crdtTableToActions(
    [
      tables.accounts,
      tables.categories,
      tables.feeds,
      tables.filters,
      tables.posts,
      tables.reactions,
      tables.samples,
      tables.settings,
      tables.usages,
      tables.views
    ],
    { nodeId: logux.clientId }
  )
  tracker?.trackRestored(entries)
  let tab = logux.role === 'leader' ? { tab: logux.tabId } : {}
  if (entries.length > 0) {
    await busyDuring(
      textOf(commonMessages, 'uploadingData'),
      async setProgress => {
        for (let i = 0; i < entries.length; i += 100) {
          if (!hasDatabase()) return
          let chunk = entries.slice(i, i + 100)
          let metas = chunk.map(
            ([action, meta]): [Action, Partial<ClientMeta>] => [
              action,
              { ...meta, ...tab }
            ]
          )
          await crdt.addApplied(metas)
          setProgress((i + chunk.length) / entries.length)
        }
      },
      true
    )
  }
  uploadingLocalData.set(false)
}

async function finishUpload(
  logux: CrossTabClient,
  crdt: CrdtDatabase,
  tracker: LogTracker | undefined
): Promise<void> {
  let release = releaseOwnUpload
  releaseOwnUpload = undefined
  if (release) {
    try {
      await uploadLocalData(logux, crdt, tracker)
    } finally {
      release()
    }
    return
  }
  let uploadedByOther = await busyDuring(
    textOf(commonMessages, 'uploadingData'),
    () => {
      return navigator.locks.request(UPLOAD_LOCK, async () => {
        if (!uploadingLocalData.get()) return true
        await uploadLocalData(logux, crdt, tracker)
        return false
      })
    },
    true
  )
  if (uploadedByOther) getEnvironment().restartApp()
}

function getDownloadingLabel(logux: CrossTabClient): ReadableAtom<string> {
  return textOf(
    commonMessages,
    logux.state === 'disconnected' ? 'waitingConnection' : 'downloadingData'
  )
}

/**
 * Show the loader after the sign in or the database reset.
 */
function showBusyUntilFilled(logux: CrossTabClient): () => void {
  let stop!: () => void
  let filled = Promise.race([
    logux.waitFor('synchronized'),
    new Promise<void>(resolve => {
      stop = resolve
    })
  ])

  void busyDuring(
    getDownloadingLabel(logux),
    async (setProgress, setLabel) => {
      let unbindLabel = logux.on('state', () => {
        setLabel(getDownloadingLabel(logux))
      })
      let unbindProgress = receivingProgress.subscribe(progress => {
        if (progress !== undefined) setProgress(progress)
      })
      try {
        await filled
      } finally {
        unbindLabel()
        unbindProgress()
      }
    },
    true
  ).then(() => {
    // The user could sign out while the data was downloading
    if (hasDatabase()) downloadingCloudData.set(false)
  })

  return stop
}

/**
 * The first start has no data to load: the time goes to creating the tables.
 */
function getOpeningLabel(crdt: CrdtDatabase): ReadableAtom<string> {
  if (downloadingCloudData.get()) {
    return textOf(commonMessages, 'downloadingData')
  } else if (crdt.status.get() === 'creating') {
    return textOf(commonMessages, 'creatingDatabase')
  } else if (crdt.status.get() === 'migrating') {
    return textOf(commonMessages, 'migratingDatabase')
  } else {
    return textOf(commonMessages, 'loadingData')
  }
}

function openDatabase(logux: CrossTabClient, db: Database): void {
  let store = getEnvironment().persistentStore
  db.on('error', error => {
    // Client restart closes the database under unfinished queries
    if (openedDatabase.get() === db) reportDatabaseError(error)
  })

  // Old name of the upload mark. Remove in the next release.
  if (store['slowreader:migrating']) uploadingLocalData.set(true)
  delete store['slowreader:migrating']
  let unfinished = uploadingLocalData.get()

  // The client is re-created on every `hasCloud` change, so the mode
  // can not change during the database’s life
  let cloud = hasCloud.get()
  let crdt = createCrdtDatabase(logux, db, {
    storage: store,
    sync: cloud,
    // The database, which hangs instead of throwing the error, never resolves
    // `crdt.ready`, so the app would wait for it forever
    timeout: 60_000
  })
  currentCrdt = crdt

  crdt.on('stop', () => {
    fatal.set({ type: 'outdated' })
  })
  crdt.on('corrupted', (reason, error) => {
    if (error) warn(error)
    if (hasDatabase() && cloud) void resetDatabase(reason, error)
  })

  currentTables = {
    accounts: crdt.table(accountsTable),
    categories: crdt.table(categoriesTable),
    feeds: crdt.table(feedsTable),
    filters: crdt.table(filtersTable),
    posts: crdt.table(postsTable),
    reactions: crdt.table(reactionsTable),
    samples: crdt.table(samplesTable),
    settings: crdt.table(settingsTable),
    usages: crdt.table(usagesTable),
    views: crdt.table(viewsTable)
  }
  // The tracker parses actions by the tables, so it is installed after them
  let tracker = cloud ? trackLog(logux, crdt, store) : undefined
  currentTracker = tracker
  openedDatabase.set(db)

  let downloading = downloadingCloudData.get()
  let created = false
  void crdt.checked.then(() => {
    created = crdt.status.get() === 'creating'
  })
  void crdt.checked.then(() =>
    busyDuring(
      getOpeningLabel(crdt),
      async setProgress => {
        let unbind = crdt.on('migratingProgress', (applied, total) => {
          setProgress(applied / total)
        })
        try {
          return await crdt.ready
        } finally {
          unbind()
        }
      },
      crdt.status.get() === 'migrating'
    )
  )

  void crdt.ready.then(async ready => {
    // The user could sign out while the database was filling
    if (!ready) return
    // The data is already here, but the mark was not removed: for instance,
    // the app was closed during the download
    if (downloadingCloudData.get()) {
      let feeds = await getTables().feeds.load`LIMIT 1`
      if (feeds.length > 0) downloadingCloudData.set(false)
    }
    if (unfinished) await finishUpload(logux, crdt, tracker)
    if (created && !downloading) return
    if (cloud) {
      await logux.waitFor('synchronized')
      await crdt.idle()
    }
    await migrateData().catch(warnIfOpened)
  })
}

async function migrateData(): Promise<void> {
  await waitLoading(syncedSettingsLoading)
  // The store could still have the value from before the download
  let [row] = await getTables().settings.load`WHERE "id" = 'user'`
  let pending = Object.keys(stateMigrations)
    .map(Number)
    .filter(version => version > (row?.stateMigratedTo ?? 0))
    .toSorted((a, b) => a - b)
  if (pending.length === 0) return
  await busyDuring(textOf(commonMessages, 'migratingDatabase'), async () => {
    for (let version of pending) {
      await stateMigrations[version]!()
      stateMigratedTo.set(version)
    }
  })
}

/**
 * The client is destroyed here and not in `client.ts`, since its log store
 * shares the database and must finish the writes before the closing.
 */
function closeDatabase(logux: CrossTabClient): void {
  let closingDb = openedDatabase.get()
  let destroying = currentCrdt?.destroy()
  currentTracker?.destroy()
  let tracking = currentTracker?.finish()

  currentCrdt = undefined
  currentTables = undefined
  currentTracker = undefined
  openedDatabase.set(undefined)

  void Promise.all([destroying, tracking])
    .then(() => logux.destroy())
    .then(() => closingDb?.close())
}

onClient(logux => {
  openDatabase(logux, database.get()!)
  // Detecting resetting database from other browser tabs
  let unbindDownloading = effect(downloadingCloudData, downloading => {
    if (downloading) return showBusyUntilFilled(logux)
  })
  return () => {
    unbindDownloading()
    closeDatabase(logux)
  }
})
