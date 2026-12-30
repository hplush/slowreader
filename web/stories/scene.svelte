<script lang="ts">
  import {
    type AccountValue,
    addCategory,
    addFeed,
    addPost,
    autoplayVideos,
    autoRefresh,
    type BaseRoute,
    busy,
    cacheImages,
    cacheMediaReading,
    cacheVideos,
    cleanDatabase,
    client,
    clock,
    closedCategories,
    currentPage,
    customPostFont,
    DEFAULT_MEDIA_STATISTICS,
    DEFAULT_REFRESH_STATISTICS,
    deviceSessions,
    experimentChoices,
    extensionState,
    fastPostsMaxAge,
    type FeedValue,
    floatingMenu,
    generalReader,
    getTables,
    hasCloud,
    hasSources,
    hasTelegram,
    isDemo,
    lastUsage,
    manyDeadFeeds,
    markReadOn,
    mediaErrors,
    mediaStatistics,
    type NetworkType,
    type NewCategory,
    newFeedPosts,
    type NewFilter,
    type NewReaction,
    type NewSample,
    nightLock,
    openWarnings,
    pages,
    type ParamlessRouteName,
    passkeyOnly,
    postFont,
    postLineHeight,
    type PostValue,
    recentPlaces,
    refreshErrors,
    refreshStatistics,
    refreshStatus,
    remindUseful,
    removeTrackers,
    requestMethod,
    saveDataMode,
    seenBuffer,
    serverInfo,
    showReadFeeds,
    showSensitiveMedia,
    showUsageBalance,
    signOut,
    startLocalUser,
    stopRefreshing,
    suggested,
    syncedSettingsLoading,
    syncStatus,
    testAccount,
    testFeed,
    testPost,
    textSize,
    theme,
    trackedErrors,
    trackSeen,
    trackUsage,
    updateMaxSeen,
    useReducedMotion,
    waitLoading,
    welcomeSteps,
    wrapperState
  } from '@slowreader/core'
  import { testCredentials } from '@slowreader/core/test'
  import { onDestroy, type Snippet } from 'svelte'

  import { canShare, canShareFiles } from '../lib/share.ts'
  import {
    extensionStore,
    installingExtension,
    selfHosted
  } from '../main/extension.ts'
  import { systemReducedMotion } from '../stores/media-queries.ts'
  import { hasHaptics, wrapperVersion } from '../wrapper/index.ts'
  import { isIos } from '../wrapper/ios.ts'
  import {
    baseRouter,
    type PreparedResponse,
    prepareResponses,
    setMediaCacheSize,
    setNetworkType,
    setPasskeySupport,
    systemFocusLock
  } from './environment.ts'
  import { databaseIdle, startScene } from './scene-loading.ts'

  let {
    accounts,
    categories,
    children,
    feeds,
    filters,
    network = 'free',
    oninit = () => {},
    passkeys = true,
    platform,
    posts,
    reactions,
    responses = [],
    route,
    samples,
    seen = {},
    share = true,
    user = true
  }: {
    accounts?: Partial<AccountValue>[]
    categories?: NewCategory[]
    children: Snippet
    feeds?: Partial<FeedValue>[]
    filters?: NewFilter[]
    network?: NetworkType
    oninit?: () => void
    passkeys?: boolean
    platform?: 'ios-side-menu' | 'ios'
    posts?: Partial<PostValue>[]
    reactions?: NewReaction[]
    responses?: [string, PreparedResponse | string][]
    route?: BaseRoute | Omit<BaseRoute, 'hash'> | ParamlessRouteName
    samples?: NewSample[]
    seen?: Record<string, number>
    share?: boolean
    user?: boolean
  } = $props()

  const IOS_MENU_INSETS = {
    'ios': { '--safe-bottom': '83px', '--safe-top': '59px' },
    'ios-side-menu': { '--safe-bottom': '20px', '--safe-right': '84px' }
  }

  let filled = $state(false)

  async function fillScene(): Promise<void> {
    baseRouter.set({ hash: '', params: {}, route: 'about' })
    lastUsage.set(undefined)
    seenBuffer.set(null)
    if (user) await startLocalUser(testCredentials())
    // Waits for the database too, so the app will not reset `busy`
    // and other stores, which the story sets in `oninit()`
    await cleanDatabase()
    // Settings from the database would replace ones from `oninit()`
    if (user) await waitLoading(syncedSettingsLoading)
    // Rows are added by a single action: a story with hundreds of posts
    // will be too slow with an action per row
    if (categories?.length) await addCategory(categories)
    if (accounts?.length) {
      await getTables().accounts.create(
        accounts.map(account => testAccount(account))
      )
    }
    if (feeds?.length) {
      let values = feeds.map(feed => testFeed(feed))
      // Missed avatar loads feed data, which is not a part of the story
      prepareResponses([
        ...values.map((feed): [string, PreparedResponse] => [
          feed.url,
          { status: 404 }
        ]),
        ...responses
      ])
      await addFeed(values)
    }
    if (posts?.length) {
      await addPost(
        posts.map((post, index) => {
          return testPost({
            id: `post-${index + 1}`,
            publishedAt: 1000 - index,
            ...post
          })
        })
      )
    }

    if (filters?.length) await getTables().filters.create(filters)
    if (reactions?.length) await getTables().reactions.create(reactions)
    if (samples?.length) await getTables().samples.create(samples)
    for (let [feedId, count] of Object.entries(seen)) trackSeen(feedId, count)
    if (user) await updateMaxSeen()

    // Page redirects or shows empty state by half-filled menu
    await databaseIdle()

    trackedErrors.set([])
    oninit()

    if (typeof route === 'string') {
      baseRouter.set({ hash: '', params: {}, route } as BaseRoute)
    } else {
      baseRouter.set(
        route
          ? ({ hash: '', ...route } as BaseRoute)
          : { hash: '', params: {}, route: 'slow' }
      )
    }
    await databaseIdle()
    filled = true
  }

  let unbindSyncStatus = syncStatus.listen(() => {})
  // Keeps the clock mounted, so the page will not reset it to the real time
  let unbindClock = clock.listen(() => {})

  $effect.pre(() => {
    currentPage.get().destroy()
    setPasskeySupport(passkeys)
    canShare.set(share)
    canShareFiles.set(share)
    setNetworkType({ online: true, saveData: false, type: network })
    if (user) {
      hasCloud.set(true)
    } else if (client.get()) {
      signOut()
    }
    prepareResponses(responses)
    isDemo.set(false)
    passkeyOnly.set(false)
    serverInfo.set(undefined)
    extensionState.set(false)
    wrapperState.set(platform ? 'connected' : false)
    isIos.set(!!platform)
    let insets = platform ? Object.entries(IOS_MENU_INSETS[platform]) : []
    for (let [name, value] of insets) {
      document.documentElement.style.setProperty(name, value)
    }
    wrapperVersion.set(undefined)
    hasHaptics.set(false)
    installingExtension.set(false)
    selfHosted.set(false)
    extensionStore.set('https://chromewebstore.google.com/')
    requestMethod.set(undefined)
    busy.set(false)
    clock.set(new Date(2026, 0, 1, 12))
    stopRefreshing()
    refreshStatus.set('no')
    refreshErrors.set([])
    manyDeadFeeds.set(false)
    suggested.set({})
    syncStatus.set('synchronized')
    refreshStatistics.set(DEFAULT_REFRESH_STATISTICS)
    mediaStatistics.set(DEFAULT_MEDIA_STATISTICS)
    mediaErrors.set([])
    hasSources.set(!!feeds?.length)
    welcomeSteps.set(undefined)
    closedCategories.set(new Set())
    deviceSessions.set({})
    experimentChoices.set({})
    hasTelegram.set(false)

    function updateTheme(): void {
      let classes = document.documentElement.classList
      if (classes.contains('is-light-theme')) {
        theme.set('light')
      } else if (classes.contains('is-dark-theme')) {
        theme.set('dark')
      }
    }

    updateTheme()

    let htmlObserver = new MutationObserver(() => {
      updateTheme()
    })

    htmlObserver.observe(document.documentElement, {
      attributeFilter: ['class'],
      attributes: true
    })

    onDestroy(() => {
      htmlObserver.disconnect()
      isIos.set(false)
      for (let [name] of insets) {
        document.documentElement.style.removeProperty(name)
      }
    })

    startScene(fillScene())
  })

  onDestroy(() => {
    unbindSyncStatus()
    unbindClock()
    busy.set(false)
    baseRouter.set({ hash: '', params: {}, route: 'slow' })
    for (let page of Object.values(pages)) {
      if (page.cache) page.cache = undefined
    }
    useReducedMotion.set(false)
    textSize.set(100)
    postFont.set('default')
    postLineHeight.set('normal')
    customPostFont.set('')
    showSensitiveMedia.set(false)
    floatingMenu.set(true)
    showReadFeeds.set(false)
    openWarnings.set(false)
    removeTrackers.set(true)
    showUsageBalance.set(false)
    remindUseful.set(true)
    trackUsage.set(true)
    fastPostsMaxAge.set(604800)
    generalReader.set('feed')
    markReadOn.set('open')
    newFeedPosts.set(10)
    nightLock.set({ enabled: false, from: 23, to: 4 })
    systemFocusLock.set(false)
    cacheMediaReading.set('all')
    autoRefresh.set('never')
    autoplayVideos.set('never')
    cacheImages.set('always')
    cacheVideos.set('never')
    saveDataMode.set('auto')
    recentPlaces.set([])
    setMediaCacheSize(0)
    setNetworkType({ online: true, saveData: false, type: 'free' })
    setPasskeySupport(true)
    // @ts-expect-error Hack for tests
    systemReducedMotion.set(false)
  })
</script>

{#if filled && (!user || $client)}
  {@render children()}
{/if}
