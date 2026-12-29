<script lang="ts" module>
  import {
    COACH_FEED,
    organizeMessages,
    type Popup,
    popups
  } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'
  import type { StoryContext } from 'storybook/internal/types'

  import FeedSettingsPopupComponent from '../../popups/feed-settings.svelte'
  import LoadedPopup from '../loaded-popup.svelte'
  import Scene from '../scene.svelte'

  let { Story } = defineMeta({
    component: FeedSettingsPopupComponent,
    title: 'Popups/Feed Settings'
  })

  const ICON =
    'data:image/svg+xml,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">' +
        '<rect width="16" height="16" fill="#0060df"/></svg>'
    )

  async function enableExtract({
    canvas,
    userEvent
  }: StoryContext): Promise<void> {
    await userEvent.click(
      await canvas.findByRole('checkbox', {
        name: name => name.includes(organizeMessages.get().extract)
      })
    )
  }
</script>

<script lang="ts">
  let popup: Popup<'feedSettings'> | undefined = $state()
</script>

{#snippet settings()}
  {#if popup}
    <LoadedPopup {popup}>
      {#snippet loaded(loadedPopup)}
        <FeedSettingsPopupComponent popup={loadedPopup} />
      {/snippet}
    </LoadedPopup>
  {/if}
{/snippet}

<Story
  name="Enabled"
  asChild
  parameters={{ layout: 'fullscreen' }}
  play={enableExtract}
>
  <Scene
    feeds={[
      {
        avatar: ICON,
        id: 'news',
        originTitle: 'Example News',
        reader: 'list',
        title: 'My news',
        url: 'https://example.com/news.atom'
      }
    ]}
    oninit={() => {
      popup = popups.feedSettings('news')
    }}
    responses={[['https://example.com/robots.txt', { status: 404 }]]}
  >
    {@render settings()}
  </Scene>
</Story>

<Story
  name="Blocked"
  asChild
  parameters={{ layout: 'fullscreen' }}
  play={enableExtract}
>
  <Scene
    feeds={[{ id: 'news', url: 'https://example.com/news.atom' }]}
    oninit={() => {
      popup = popups.feedSettings('news')
    }}
    responses={[
      [
        'https://example.com/robots.txt',
        { body: 'User-agent: *\nDisallow: /\n', contentType: 'text/plain' }
      ]
    ]}
  >
    {@render settings()}
  </Scene>
</Story>

<Story
  name="Downloading Mobile"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
  play={enableExtract}
>
  <Scene
    feeds={[
      {
        id: 'hourly',
        title: 'Very long feed name of the hourly news to check how it wraps',
        url: 'https://example.com/news/hourly/feeds/very-long-path/atom.xml'
      }
    ]}
    oninit={() => {
      popup = popups.feedSettings('hourly')
    }}
    posts={[
      { feedId: 'hourly', url: 'https://example.com/hourly/1' },
      { feedId: 'hourly', url: 'https://example.com/hourly/2' }
    ]}
    responses={[
      ['https://example.com/robots.txt', { status: 404 }],
      ['https://example.com/hourly/1', { status: 404 }],
      ['https://example.com/hourly/2', { loading: true }]
    ]}
  >
    {@render settings()}
  </Scene>
</Story>

<Story name="Social" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    accounts={[
      {
        handle: '@me@mastodon.social',
        id: 'me',
        title: 'Me',
        url: 'https://mastodon.social/@me'
      }
    ]}
    feeds={[
      {
        accountId: 'me',
        id: 'jane',
        loader: 'mastodon',
        title: 'Jane',
        url: 'https://mastodon.social/@jane'
      }
    ]}
    oninit={() => {
      popup = popups.feedSettings('jane')
    }}
    responses={[
      [
        'https://mastodon.social/api/v1/accounts/lookup?acct=jane',
        {
          body: JSON.stringify({
            acct: 'jane',
            avatar: '',
            display_name: 'Jane',
            id: 'jane',
            url: 'https://mastodon.social/@jane',
            username: 'jane'
          }),
          contentType: 'application/json'
        }
      ]
    ]}
  >
    {@render settings()}
  </Scene>
</Story>

<Story name="Coach" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    feeds={[
      {
        id: COACH_FEED,
        loader: 'coach',
        reading: 'slow',
        title: 'Slow Reader Coach',
        url: 'slowreader:coach'
      }
    ]}
    oninit={() => {
      popup = popups.feedSettings(COACH_FEED)
    }}
  >
    {@render settings()}
  </Scene>
</Story>
