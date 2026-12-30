import {
  persistentAtom,
  persistentBoolean,
  persistentJSON
} from '@nanostores/persistent'
import { atom, computed, effect, type StoreValue } from 'nanostores'

import type { FillStatistics } from './benchmark.ts'
import { busyDuring } from './busy.ts'
import { onClient } from './client.ts'
import { nowInSeconds } from './lib/date.ts'
import { followNetworkUse } from './lib/network.ts'
import { textOf, viewOf, waitLoading } from './lib/stores.ts'
import { createSyncedSetting, syncSettings } from './lib/synced-setting.ts'
import type { LoaderName } from './loader/index.ts'
import { commonMessages } from './messages/index.ts'
import { extensionState, wrapperState } from './request.ts'
import { getTables, openedDatabase, type SettingsValue } from './schema.ts'

export const userId = persistentAtom<string | undefined>('slowreader:userId')

/**
 * Non-extractable key, which the environment keeps outside of `localStorage`.
 */
export const encryptionKey = atom<CryptoKey | undefined>()

/**
 * Returns the key or waits until the environment loads it.
 */
export function waitEncryptionKey(): CryptoKey | Promise<CryptoKey> {
  return (
    encryptionKey.get() ??
    new Promise(resolve => {
      let unbind = encryptionKey.listen(key => {
        if (!key) return
        unbind()
        resolve(key)
      })
    })
  )
}

/**
 * Cloud user must sign in again to unlock the key from the server.
 */
export const encryptionKeyLost = atom(false)

export const hasCloud = persistentBoolean('slowreader:has-cloud')

/**
 * Account was created with a synced passkey and the user has not created
 * a backup password yet.
 */
export const passkeyOnly = persistentBoolean('slowreader:passkey-only')

export interface DatabaseFailure {
  at: Date
  error?: string
  reason: string
}

export const lastReset = persistentAtom<DatabaseFailure | undefined>(
  'slowreader:reset',
  undefined,
  {
    decode(value) {
      let json = JSON.parse(value) as DatabaseFailure
      return { ...json, at: new Date(json.at) }
    },
    encode(value) {
      if (!value) return undefined
      return JSON.stringify(value)
    }
  }
)

/**
 * The upload of the local data to the server on the sign-up
 */
export const uploadingLocalData = persistentBoolean('slowreader:uploading')

/**
 * Sign in to the existing account or on the database reset
 */
export const downloadingCloudData = persistentBoolean('slowreader:downloading')

export type Theme = 'dark' | 'light' | 'system'

export const theme = persistentAtom<'dark' | 'light' | 'system'>(
  'slowreader:theme',
  'system'
)

export type ThemeWarmth = 'auto' | 'neutral' | 'warm'

export const themeWarmth = persistentAtom<ThemeWarmth>(
  'slowreader:themeWarmth',
  'auto'
)

export type NetworkUse = 'always' | 'free' | 'never'

export const cacheImages = persistentAtom<NetworkUse>(
  'slowreader:cacheImages',
  'always'
)

export const cacheVideos = persistentAtom<NetworkUse>(
  'slowreader:cacheVideos',
  'never'
)

export const autoRefresh = persistentAtom<NetworkUse>(
  'slowreader:autoRefresh',
  'always'
)

export const autoplayVideos = persistentAtom<NetworkUse>(
  'slowreader:autoplayVideos',
  'always'
)

export const canAutoplayVideos = followNetworkUse(autoplayVideos)

export const lastRefresh = persistentAtom<number>('slowreader:lastRefresh', 0, {
  decode: Number,
  encode: String
})

export type MediaReading = 'all' | 'none' | 'slow'

/**
 * Posts of which reading need media offline.
 */
export const cacheMediaReading = persistentAtom<MediaReading>(
  'slowreader:cacheMediaReading',
  'all'
)

export type RequestMethodName = 'extension' | 'proxy' | 'wrapper'

/**
 * How to download feeds and files.
 */
export const requestMethod = persistentAtom<RequestMethodName | undefined>(
  'slowreader:requestMethod'
)

export const usedRequestMethod = computed(
  [requestMethod, extensionState, wrapperState],
  (method, extension, wrapper): RequestMethodName => {
    if (method === 'proxy') return 'proxy'
    if (wrapper) return 'wrapper'
    if (extension === 'granted') return 'extension'
    return 'proxy'
  }
)

/**
 * Statistics of the last created benchmark data.
 *
 * It lives here and not in `benchmark.ts`, so that `signOut()` can reset it
 * without loading the whole data generator into the app.
 */
export const benchmarkStatistics = persistentAtom<FillStatistics | undefined>(
  'slowreader:benchmark',
  undefined,
  {
    decode: value => JSON.parse(value) as FillStatistics,
    encode: value => JSON.stringify(value)
  }
)

export const useReducedMotion = persistentBoolean('slowreader:reduced-motion')

/**
 * Posts settings change it, `getAppLink()` reads it on link click.
 */
export const openLinksInApp = persistentJSON<LoaderName[]>(
  'slowreader:open-links-in-app',
  []
)

export const useQuietCursor = persistentBoolean('slowreader:quiet-cursor')

export const disableHaptics = persistentBoolean('slowreader:disable-haptics')

export const disableHotkeyHints = persistentBoolean(
  'slowreader:disable-hotkey-hints'
)

export const floatingMenu = persistentBoolean('slowreader:floating-menu', true)

export const viewerThumbnails = persistentBoolean(
  'slowreader:viewer-thumbnails'
)

export const viewerAlt = persistentBoolean('slowreader:viewer-alt')

/**
 * Percents of the whole text and UI scale.
 */
export const textSize = persistentAtom<number>('slowreader:textSize', 100, {
  decode: Number,
  encode: String
})

export const POST_FONTS = [
  'default',
  'noto-sans',
  'noto-serif',
  'literata',
  'merriweather',
  'source-serif',
  'bitter',
  'inter',
  'atkinson',
  'lexend',
  'opendyslexic',
  'system',
  'custom'
] as const

export type PostFont = (typeof POST_FONTS)[number]

export const postFont = persistentAtom<PostFont>(
  'slowreader:postFont',
  'default'
)

export type PostLineHeight = 'compact' | 'normal' | 'relaxed'

export const postLineHeight = persistentAtom<PostLineHeight>(
  'slowreader:postLineHeight',
  'normal'
)

export const customPostFont = persistentAtom<string>(
  'slowreader:customPostFont',
  ''
)

let syncedSetting = createSyncedSetting<SettingsValue>()

/**
 * Paths of optional loader methods, like `mastodon.account.getTimeline`,
 * which `devtools.ts` removes to test how the app works without them.
 */
export const devtoolDisabledLoaderMethods = syncedSetting(
  'devtoolDisabledLoaderMethods',
  []
)

/**
 * To not show dead feeds warning in refresh if user saw it
 * for the same feeds already
 */
export const deadFeedsSeenAt = syncedSetting('deadFeedsSeenAt', 0)

export const showReadFeeds = syncedSetting('showReadFeeds', false)

export const showSensitiveMedia = syncedSetting('showSensitiveMedia', false)

export const openWarnings = syncedSetting('openWarnings', false)

export const remindUseful = syncedSetting('remindUseful', true)

export const removeTrackers = syncedSetting('removeTrackers', true)

export const showUsageBalance = syncedSetting('showUsageBalance', false)

export const trackUsage = syncedSetting('trackUsage', true)

export const fastPostsMaxAge = syncedSetting('fastPostsMaxAge', 604800)

export const generalReader = syncedSetting('generalReader', 'feed')

export const markReadOn = syncedSetting('markReadOn', 'open')

/**
 * `SUBPROTOCOL` of the last `stateMigrations` callback, which ran for the account.
 */
export const stateMigratedTo = syncedSetting('stateMigratedTo', 0)

export const newFeedPosts = syncedSetting('newFeedPosts', 10)

export const newFeedPostsOn = viewOf(
  newFeedPosts,
  count => count > 0,
  on => {
    if (on !== newFeedPosts.get() > 0) newFeedPosts.set(on ? 10 : 0)
  }
)

export const nightLock = syncedSetting('nightLock', {
  enabled: false,
  from: 23,
  to: 4
})

export type NightLock = StoreValue<typeof nightLock>

export const syncedSettingsLoading = atom(true)

onClient(() =>
  effect(openedDatabase, db => {
    if (!db) return
    let unbind = syncSettings(
      getTables().settings,
      'user',
      [
        deadFeedsSeenAt,
        devtoolDisabledLoaderMethods,
        fastPostsMaxAge,
        generalReader,
        markReadOn,
        newFeedPosts,
        nightLock,
        openWarnings,
        remindUseful,
        removeTrackers,
        showReadFeeds,
        showSensitiveMedia,
        showUsageBalance,
        stateMigratedTo,
        trackUsage
      ],
      syncedSettingsLoading,
      () => ({ createdAt: nowInSeconds() })
    )
    void busyDuring(textOf(commonMessages, 'loadingData'), () =>
      waitLoading(syncedSettingsLoading)
    )
    return unbind
  })
)

export interface Settings {
  customPostFont: StoreValue<typeof customPostFont>
  disableHaptics: StoreValue<typeof disableHaptics>
  disableHotkeyHints: StoreValue<typeof disableHotkeyHints>
  fastPostsMaxAge: StoreValue<typeof fastPostsMaxAge>
  floatingMenu: StoreValue<typeof floatingMenu>
  generalReader: StoreValue<typeof generalReader>
  markReadOn: StoreValue<typeof markReadOn>
  newFeedPosts: StoreValue<typeof newFeedPosts>
  nightLock: NightLock
  openWarnings: StoreValue<typeof openWarnings>
  postFont: PostFont
  postLineHeight: PostLineHeight
  remindUseful: StoreValue<typeof remindUseful>
  removeTrackers: StoreValue<typeof removeTrackers>
  showReadFeeds: StoreValue<typeof showReadFeeds>
  showSensitiveMedia: StoreValue<typeof showSensitiveMedia>
  showUsageBalance: StoreValue<typeof showUsageBalance>
  textSize: StoreValue<typeof textSize>
  theme: StoreValue<typeof theme>
  trackUsage: StoreValue<typeof trackUsage>
  useQuietCursor: StoreValue<typeof useQuietCursor>
  useReducedMotion: StoreValue<typeof useReducedMotion>
}
