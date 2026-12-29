<script lang="ts" module>
  import {
    currentTime,
    organizeMessages,
    type Popup,
    popups
  } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'
  import type { StoryContext } from 'storybook/internal/types'

  import StatsPopupComponent from '../../popups/stats.svelte'
  import LoadedPopup from '../loaded-popup.svelte'
  import Scene from '../scene.svelte'

  let { Story } = defineMeta({
    component: StatsPopupComponent,
    title: 'Popups/Stats'
  })

  const NOW = Math.round(currentTime() / 1000)
  const YESTERDAY = Math.round(
    new Date(currentTime() - 86400 * 1000).setHours(10, 0, 0, 0) / 1000
  )

  const ICON =
    'data:image/svg+xml,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">' +
        '<rect width="16" height="16" fill="#0060df"/></svg>'
    )

  const STATUSES = [1, 2].map(id => ({
    account: {
      acct: 'jane',
      avatar: '',
      display_name: 'Jane',
      id: 'jane',
      url: 'https://mastodon.social/@jane',
      username: 'jane'
    },
    card: null,
    content: `<p>Post number ${id}</p>`,
    created_at: new Date(currentTime() - id * 86400 * 1000).toISOString(),
    edited_at: null,
    id: `${id}`,
    in_reply_to_account_id: null,
    in_reply_to_id: null,
    media_attachments: [],
    poll: null,
    reblog: null,
    sensitive: false,
    spoiler_text: '',
    uri: `https://mastodon.social/users/jane/statuses/${id}`,
    url: `https://mastodon.social/@jane/${id}`
  }))

  async function openDisliked({
    canvas,
    userEvent
  }: StoryContext): Promise<void> {
    await userEvent.click(
      await canvas.findByRole('tab', {
        name: organizeMessages.get().dislikedPosts
      })
    )
  }
</script>

<script lang="ts">
  let popup: Popup<'stats'> | undefined = $state()
</script>

<Story name="Web" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    feeds={[
      {
        avatar: ICON,
        id: 'news',
        loader: 'releases',
        title: 'Example News',
        url: 'https://example.com/news.atom'
      },
      { id: 'popular', url: 'https://example.com/popular.atom' }
    ]}
    oninit={() => {
      popup = popups.stats('news')
    }}
    reactions={[
      {
        at: YESTERDAY,
        feedId: 'news',
        id: 'old',
        type: 'like',
        url: 'https://example.com/news/2020/very-long-post-address-to-wrap'
      },
      {
        at: 1600000000,
        feedId: 'news',
        id: 'bad',
        type: 'dislike',
        url: 'https://example.com/news/1'
      },
      { at: NOW, feedId: 'news', id: 'liked1', type: 'like' },
      { at: NOW, feedId: 'news', id: 'liked2', type: 'like' },
      { at: NOW, feedId: 'news', id: 'disliked', type: 'dislike' },
      { at: NOW, feedId: 'news', id: 'opened1', type: 'open' },
      { at: NOW, feedId: 'news', id: 'opened2', type: 'link' },
      { at: NOW, feedId: 'news', id: 'opened3', type: 'share' }
    ]}
    samples={[
      {
        id: 'liked1',
        post: {
          intro: '<p>Sample keeps the text after the post deletion.</p>',
          title: 'Liked post'
        }
      },
      {
        id: 'opened1',
        post: {
          author: { title: 'Jane' },
          intro: '<p>Opened post with an author.</p>'
        }
      }
    ]}
    seen={{ news: 24, popular: 40 }}
  >
    {#if popup}
      <LoadedPopup {popup}>
        {#snippet loaded(loadedPopup)}
          <StatsPopupComponent popup={loadedPopup} />
        {/snippet}
      </LoadedPopup>
    {/if}
  </Scene>
</Story>

<Story
  name="Social"
  asChild
  parameters={{ layout: 'fullscreen' }}
  play={openDisliked}
>
  <Scene
    feeds={[
      {
        id: 'jane',
        loader: 'mastodon',
        title: 'Jane',
        url: 'https://mastodon.social/@jane'
      }
    ]}
    oninit={() => {
      popup = popups.stats('jane')
    }}
    reactions={[
      {
        at: NOW,
        feedId: 'jane',
        id: 'liked1',
        type: 'like',
        url: 'https://mastodon.social/@jane/1'
      },
      {
        at: NOW - 1,
        feedId: 'jane',
        id: 'liked2',
        type: 'like',
        url: 'https://mastodon.social/@jane/2'
      },
      {
        at: NOW - 2,
        feedId: 'jane',
        id: 'deleted',
        type: 'like',
        url: 'https://mastodon.social/@jane/404'
      }
    ]}
    responses={[
      [
        'https://mastodon.social/api/v1/accounts/lookup?acct=jane',
        {
          body: JSON.stringify(STATUSES[0]!.account),
          contentType: 'application/json'
        }
      ],
      [
        'https://mastodon.social/api/v1/statuses/1',
        { body: JSON.stringify(STATUSES[0]), contentType: 'application/json' }
      ],
      [
        'https://mastodon.social/api/v1/statuses/2',
        { body: JSON.stringify(STATUSES[1]), contentType: 'application/json' }
      ],
      ['https://mastodon.social/api/v1/statuses/404', { status: 404 }]
    ]}
    seen={{ jane: 10 }}
  >
    {#if popup}
      <LoadedPopup {popup}>
        {#snippet loaded(loadedPopup)}
          <StatsPopupComponent popup={loadedPopup} />
        {/snippet}
      </LoadedPopup>
    {/if}
  </Scene>
</Story>
