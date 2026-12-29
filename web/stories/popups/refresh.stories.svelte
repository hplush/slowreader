<script lang="ts" module>
  import {
    accountsMessages,
    HTTPStatusError,
    manyDeadFeeds,
    mediaErrors,
    mediaStatistics,
    NetworkError,
    organizeMessages,
    ParseError,
    refreshErrors,
    refreshStatistics,
    refreshStatus,
    testFeed,
    UserFacingError
  } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'

  import RefreshPopup from '../../popups/refresh.svelte'
  import Scene from '../scene.svelte'

  let { Story } = defineMeta({
    component: RefreshPopup,
    title: 'Popups/Refresh'
  })

  const HTTP_ERRORS: [status: number, response: string][] = [
    [202, ''],
    [400, ''],
    [400, 'getaddrinfo ENOTFOUND example.com'],
    [403, ''],
    [418, ''],
    [451, '']
  ]
</script>

<Story name="Initial" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene>
    <RefreshPopup />
  </Scene>
</Story>

<Story name="Stopped" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    oninit={() => {
      refreshStatus.set('done')
      refreshStatistics.set({
        errorFeeds: 0,
        errorRequests: 0,
        foundFast: 0,
        foundSlow: 0,
        initializing: false,
        processedFeeds: 100,
        totalFeeds: 100
      })
      mediaStatistics.set({ done: 117, failed: 3, total: 120 })
    }}
  >
    <RefreshPopup />
  </Scene>
</Story>

<Story name="Another Device" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    oninit={() => {
      refreshStatus.set('other')
    }}
  >
    <RefreshPopup />
  </Scene>
</Story>

<Story name="Preparing" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    oninit={() => {
      refreshStatus.set('refreshing')
      refreshStatistics.set({
        errorFeeds: 0,
        errorRequests: 0,
        foundFast: 0,
        foundSlow: 0,
        initializing: 'lock',
        processedFeeds: 0,
        totalFeeds: 0
      })
    }}
  >
    <RefreshPopup />
  </Scene>
</Story>

<Story name="Saving Media" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    oninit={() => {
      refreshStatus.set('refreshing')
      refreshStatistics.set({
        errorFeeds: 0,
        errorRequests: 0,
        foundFast: 15,
        foundSlow: 2,
        initializing: false,
        processedFeeds: 100,
        totalFeeds: 100
      })
      mediaStatistics.set({ done: 40, failed: 2, total: 120 })
    }}
  >
    <RefreshPopup />
  </Scene>
</Story>

<Story name="Running" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    oninit={() => {
      refreshStatus.set('refreshing')
      refreshStatistics.set({
        errorFeeds: 0,
        errorRequests: 0,
        foundFast: 15,
        foundSlow: 2,
        initializing: false,
        processedFeeds: 31,
        totalFeeds: 100
      })
    }}
  >
    <RefreshPopup />
  </Scene>
</Story>

<Story name="Errors" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    oninit={() => {
      refreshStatus.set('refreshing')
      manyDeadFeeds.set(true)
      refreshStatistics.set({
        errorFeeds: 13,
        errorRequests: 13,
        foundFast: 15,
        foundSlow: 2,
        initializing: false,
        processedFeeds: 31,
        totalFeeds: 100
      })
      refreshErrors.set([
        {
          error: new NetworkError(new TypeError('fetch failed')),
          feed: testFeed()
        },
        {
          account: {
            handle: '@sitnik@mastodon.social',
            id: 'account',
            service: 'mastodon'
          },
          error: new UserFacingError(accountsMessages.get().signInExpired)
        },
        {
          account: { handle: '@sitnik', id: 'telegram', service: 'telegram' },
          error: new UserFacingError(accountsMessages.get().notSignedInHere)
        },
        {
          error: new HTTPStatusError(500, 'server is down', '', new Headers()),
          feed: testFeed({
            title:
              'Veryveryverylongfeedtitletooverflowthelistinthepopupcontentareaattheleftpfthepage'
          })
        },
        ...HTTP_ERRORS.map(([status, response]) => ({
          error: new HTTPStatusError(
            status,
            'https://example.com/feed',
            response,
            new Headers()
          ),
          feed: testFeed()
        })),
        { error: new ParseError('Unexpected end'), feed: testFeed() },
        { error: new Error(''), feed: testFeed() },
        {
          error: new UserFacingError(organizeMessages.get().extractStopped),
          feed: testFeed()
        }
      ])
      mediaErrors.set([
        {
          error: new HTTPStatusError(
            404,
            'https://img.example.com/1.jpg',
            '',
            new Headers()
          ),
          type: 'file',
          url: 'https://img.example.com/1.jpg'
        },
        {
          error: new HTTPStatusError(
            413,
            'https://video.example.com/very/long/path/to/the/video/file.mp4',
            'Response too large',
            new Headers()
          ),
          type: 'file',
          url: 'https://video.example.com/very/long/path/to/the/video/file.mp4'
        },
        {
          error: new DOMException('', 'QuotaExceededError'),
          type: 'quota'
        }
      ])
    }}
  >
    <RefreshPopup />
  </Scene>
</Story>

<Story
  name="Mobile"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <Scene
    oninit={() => {
      refreshStatus.set('refreshing')
      refreshStatistics.set({
        errorFeeds: 2,
        errorRequests: 2,
        foundFast: 15,
        foundSlow: 2,
        initializing: false,
        processedFeeds: 31,
        totalFeeds: 100
      })
      refreshErrors.set([
        {
          error: new NetworkError(new TypeError('fetch failed')),
          feed: testFeed()
        },
        {
          error: new HTTPStatusError(
            401,
            'https://example.com/feed',
            '',
            new Headers()
          ),
          feed: testFeed()
        }
      ])
    }}
  >
    <RefreshPopup />
  </Scene>
</Story>
