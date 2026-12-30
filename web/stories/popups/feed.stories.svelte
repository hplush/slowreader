<script lang="ts" module>
  import {
    COACH_FEED,
    currentTime,
    floatingMenu,
    popups,
    suggested
  } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'

  import FeedPopupComponent from '../../popups/feed.svelte'
  import LoadedPopup from '../loaded-popup.svelte'
  import Scene from '../scene.svelte'

  let { Story } = defineMeta({
    component: FeedPopupComponent,
    title: 'Popups/Feed'
  })

  const NOW = Math.round(currentTime() / 1000)

  const ICON =
    'data:image/svg+xml,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">' +
        '<rect width="16" height="16" fill="#0060df"/></svg>'
    )

  const ATOM = {
    body: `<?xml version="1.0" encoding="utf-8"?>
    <feed xmlns="http://www.w3.org/2005/Atom">
      <title>Example News</title>
      <icon>${ICON}</icon>
      <updated>2021-01-01T00:00:00Z</updated>
      <id>https://example.com/news.atom</id>
      <entry>
        <title>A big changes for Example with <i>XSS</i></title>
        <link href="https://example.com/news/1" />
        <id>https://example.com/news/1</id>
        <updated>2021-01-01T00:00:00Z</updated>
      </entry>
      <entry>
        <title>Other news</title>
        <link href="https://example.com/news/2" />
        <id>https://example.com/news/2</id>
        <updated>2021-01-01T00:00:00Z</updated>
      </entry>
    </feed>`,
    contentType: 'application/atom+xml'
  }

  const FREQUENT_ATOM = {
    body: `<?xml version="1.0" encoding="utf-8"?>
    <feed xmlns="http://www.w3.org/2005/Atom">
      <title>Example Hourly</title>
      <id>https://example.com/hourly.atom</id>
      ${Array.from({ length: 12 }, (_, i) => {
        let date = new Date(currentTime() - i * 2 * 3600 * 1000).toISOString()
        return `<entry>
          <title>Hourly news ${i + 1}</title>
          <link href="https://example.com/hourly/${i + 1}" />
          <id>https://example.com/hourly/${i + 1}</id>
          <updated>${date}</updated>
        </entry>`
      }).join('')}
    </feed>`,
    contentType: 'application/atom+xml'
  }

  const QUIET_ATOM = {
    body: ATOM.body.replaceAll(
      '2021-01-01T00:00:00Z',
      new Date(currentTime() - 240 * 86400 * 1000).toISOString()
    ),
    contentType: 'application/atom+xml'
  }

  const ABANDONED_ATOM = {
    body: ATOM.body.replaceAll(
      '2021-01-01T00:00:00Z',
      new Date(currentTime() - 400 * 86400 * 1000).toISOString()
    ),
    contentType: 'application/atom+xml'
  }

  const MASTODON_API = 'https://mastodon.social/api/v1/accounts'

  const JANE = {
    acct: 'jane',
    avatar: '',
    display_name: 'Jane',
    id: 'jane',
    url: 'https://mastodon.social/@jane',
    username: 'jane'
  }

  const [WEEKLY_STATUSES, MONTHLY_STATUSES] = [2, 20].map(days => {
    return [1, 2, 3].map(id => ({
      account: JANE,
      card: null,
      content: `<p>Post number ${id}</p>`,
      created_at: new Date(
        currentTime() - id * days * 86400 * 1000
      ).toISOString(),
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
  })

  const ACCOUNTS = [
    {
      handle: '@me@mastodon.social',
      id: 'account-me',
      title: 'Me',
      url: 'https://mastodon.social/@me'
    },
    {
      handle: '@work@mastodon.social',
      id: 'account-work',
      title: 'Work',
      url: 'https://mastodon.social/@work'
    }
  ]
</script>

<Story name="New" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    responses={[
      ['https://example.com/news.atom', ATOM],
      [ICON, { contentType: 'image/svg+xml' }]
    ]}
  >
    <LoadedPopup popup={popups.feed('https://example.com/news.atom')}>
      {#snippet loaded(popup)}
        <FeedPopupComponent {popup} />
      {/snippet}
    </LoadedPopup>
  </Scene>
</Story>

<Story name="New Closed" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    responses={[
      [
        'https://fedi.example.com/@jane',
        '<!DOCTYPE html><html><head>' +
          '<meta content="Jane (@jane@example.com)" property="og:title">' +
          '<meta content="https://fedi.example.com/@jane" property="og:url">' +
          '<link href="/users/jane" rel="alternate" ' +
          'type="application/activity+json">' +
          '</head></html>'
      ],
      [
        'https://fedi.example.com/api/v1/accounts/lookup?acct=jane',
        {
          body: '{"error":"Unauthorized: token not supplied"}',
          contentType: 'application/json',
          status: 401
        }
      ]
    ]}
  >
    <LoadedPopup popup={popups.feed('https://fedi.example.com/@jane')}>
      {#snippet loaded(popup)}
        <FeedPopupComponent {popup} />
      {/snippet}
    </LoadedPopup>
  </Scene>
</Story>

<Story name="Added" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    categories={[
      { id: 'long', title: 'Very long category name for every news site' }
    ]}
    feeds={[
      {
        avatar: ICON,
        categoryId: 'long',
        id: 'news',
        loader: 'atom',
        url: 'https://example.com/news.atom'
      },
      { id: 'popular', url: 'https://example.com/popular.atom' }
    ]}
    oninit={() => {
      suggested.set({ news: 'toUseful' })
    }}
    reactions={[
      {
        at: 1600000000,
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
    responses={[
      ['https://example.com/news.atom', QUIET_ATOM],
      [ICON, { contentType: 'image/svg+xml' }]
    ]}
    seen={{ news: 24, popular: 40 }}
  >
    <LoadedPopup popup={popups.feed('https://example.com/news.atom')}>
      {#snippet loaded(popup)}
        <FeedPopupComponent {popup} />
      {/snippet}
    </LoadedPopup>
  </Scene>
</Story>

<Story name="Added Loading" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    feeds={[
      { id: 'news', loader: 'atom', url: 'https://example.com/news.atom' }
    ]}
    oninit={() => {
      suggested.set({ news: 'unfollow' })
    }}
    responses={[['https://example.com/news.atom', { loading: true }]]}
  >
    <LoadedPopup popup={popups.feed('https://example.com/news.atom')}>
      {#snippet loaded(popup)}
        <FeedPopupComponent {popup} />
      {/snippet}
    </LoadedPopup>
  </Scene>
</Story>

<Story name="Added Loading More" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    accounts={ACCOUNTS}
    feeds={[
      {
        id: 'jane',
        loader: 'mastodon',
        url: 'https://mastodon.social/@jane'
      }
    ]}
    oninit={() => {
      suggested.set({ jane: 'toFun' })
    }}
    responses={[
      [
        'https://mastodon.social/@jane',
        '<!DOCTYPE html><html><head>' +
          '<meta content="Jane (@jane@mastodon.social)" property="og:title">' +
          '</head></html>'
      ],
      [
        `${MASTODON_API}/lookup?acct=jane`,
        {
          body: JSON.stringify(JANE),
          contentType: 'application/json'
        }
      ],
      [
        `${MASTODON_API}/jane/statuses?exclude_replies=true`,
        {
          body: JSON.stringify(WEEKLY_STATUSES),
          contentType: 'application/json'
        }
      ],
      [
        `${MASTODON_API}/jane/statuses?exclude_replies=true&max_id=3`,
        { loading: true }
      ]
    ]}
  >
    <LoadedPopup popup={popups.feed('https://mastodon.social/@jane')}>
      {#snippet loaded(popup)}
        <FeedPopupComponent {popup} />
        {#if !popup.coach}
          {#await popup.posts.loading.then(popup.posts.next)}{/await}
        {/if}
      {/snippet}
    </LoadedPopup>
  </Scene>
</Story>

<Story
  name="New Mobile"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <Scene responses={[['https://example.com/news.atom', ABANDONED_ATOM]]}>
    <LoadedPopup popup={popups.feed('https://example.com/news.atom')}>
      {#snippet loaded(popup)}
        <FeedPopupComponent {popup} />
      {/snippet}
    </LoadedPopup>
  </Scene>
</Story>

<Story
  name="Added Not Floating Mobile"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <Scene
    feeds={[
      {
        id: 'hourly',
        loader: 'atom',
        reading: 'fast',
        title: 'Very long feed name of the hourly news to check how it wraps',
        url: 'https://example.com/news/hourly/feeds/very-long-path/atom.xml'
      }
    ]}
    oninit={() => {
      floatingMenu.set(false)
    }}
    reactions={[
      { at: NOW, feedId: 'hourly', id: 'liked', type: 'like' },
      { at: NOW, feedId: 'hourly', id: 'disliked', type: 'dislike' },
      { at: NOW, feedId: 'hourly', id: 'opened1', type: 'open' },
      { at: NOW, feedId: 'hourly', id: 'opened2', type: 'link' }
    ]}
    responses={[
      [
        'https://example.com/news/hourly/feeds/very-long-path/atom.xml',
        FREQUENT_ATOM
      ]
    ]}
    seen={{ hourly: 30 }}
  >
    <LoadedPopup
      popup={popups.feed(
        'https://example.com/news/hourly/feeds/very-long-path/atom.xml'
      )}
    >
      {#snippet loaded(popup)}
        <FeedPopupComponent {popup} />
      {/snippet}
    </LoadedPopup>
  </Scene>
</Story>

<Story name="Virtual" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    accounts={ACCOUNTS}
    feeds={[
      {
        accountId: 'account-work',
        categoryId: null,
        id: 'jane',
        loader: 'mastodon',
        reading: null,
        url: 'https://mastodon.social/@jane'
      }
    ]}
    oninit={() => {
      suggested.set({ jane: 'filter' })
    }}
    responses={[
      [
        'https://mastodon.social/@jane',
        '<!DOCTYPE html><html><head>' +
          '<meta content="Jane (@jane@mastodon.social)" property="og:title">' +
          '</head></html>'
      ],
      [
        `${MASTODON_API}/lookup?acct=jane`,
        {
          body: JSON.stringify(JANE),
          contentType: 'application/json'
        }
      ],
      [
        `${MASTODON_API}/jane/statuses?exclude_replies=true`,
        {
          body: JSON.stringify(MONTHLY_STATUSES),
          contentType: 'application/json'
        }
      ]
    ]}
  >
    <LoadedPopup popup={popups.feed('https://mastodon.social/@jane')}>
      {#snippet loaded(popup)}
        <FeedPopupComponent {popup} />
      {/snippet}
    </LoadedPopup>
  </Scene>
</Story>

<Story name="Coach" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    categories={[{ id: 'slowreader', title: 'Slow Reader' }]}
    feeds={[
      {
        categoryId: 'slowreader',
        id: COACH_FEED,
        loader: 'coach',
        loaderData: JSON.stringify({ muted: ['deadFeeds'], sentAt: NOW }),
        originTitle: 'Slow Reader Coach',
        reading: 'slow',
        title: 'Slow Reader Coach',
        url: 'slowreader:coach'
      }
    ]}
  >
    <LoadedPopup popup={popups.feed('slowreader:coach')}>
      {#snippet loaded(popup)}
        <FeedPopupComponent {popup} />
      {/snippet}
    </LoadedPopup>
  </Scene>
</Story>
