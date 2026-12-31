<script lang="ts" module>
  import { currentTime, type FeedValue, pages } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'

  import AllFeedsPage from '../../pages/all-feeds.svelte'
  import Scene from '../scene.svelte'

  const NOW = Math.round(currentTime() / 1000)

  let { Story } = defineMeta({
    component: AllFeedsPage,
    title: 'Pages/AllFeeds'
  })

  const FEEDS: Partial<FeedValue>[] = [
    {
      avatar:
        'data:image/svg+xml,' +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">' +
            '<circle cx="8" cy="8" r="8" fill="#e66000"/></svg>'
        ),
      id: 'a',
      loader: 'atom',
      reading: 'slow',
      title: 'Local-first',
      url: 'https://example.com/news.atom'
    },
    {
      id: 'long',
      title:
        'Pneumonoultramicroscopicsilicovolcanoconiosis' +
        'Pneumonoultramicroscopicsilicovolcanoconiosis',
      url:
        'https://subdomain.very-long-domain-name-of-the-blog.example.com/' +
        'category/pneumonoultramicroscopicsilicovolcanoconiosis/feed.xml'
    },
    { id: 'silent', reading: 'slow', title: 'Silent blog' },
    {
      id: 'social',
      loader: 'mastodon',
      title: 'Smashing Magazine',
      url: 'https://mastodon.social/@smashingmagazine'
    }
  ]

  const ROUTE = {
    params: { q: 'via:rss', sort: '-liked' },
    route: 'allFeeds' as const
  }

  const REACTIONS = [
    { at: NOW, feedId: 'a', id: 'liked', type: 'like' as const },
    { at: NOW, feedId: 'a', id: 'opened', type: 'open' as const },
    { at: NOW, feedId: 'a', id: 'disliked', type: 'dislike' as const },
    { at: NOW, feedId: 'long', id: 'bad', type: 'dislike' as const }
  ]
</script>

<Story name="List" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    feeds={FEEDS}
    reactions={REACTIONS}
    route={ROUTE}
    seen={{ a: 12, long: 9, social: 30 }}
  >
    <AllFeedsPage page={pages.allFeeds()} />
  </Scene>
</Story>

<Story
  name="List Mobile"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <!-- Default sort is not a filter, but its change starts the search -->
  <Scene
    feeds={FEEDS}
    reactions={REACTIONS}
    route={{ params: { sort: 'title' }, route: 'allFeeds' }}
    seen={{ a: 12, long: 9, social: 1234 }}
  >
    <AllFeedsPage page={pages.allFeeds()} />
  </Scene>
</Story>

<Story name="Not Found" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    feeds={FEEDS}
    route={{ params: { q: 'nothing via:telegram' }, route: 'allFeeds' }}
  >
    <AllFeedsPage page={pages.allFeeds()} />
  </Scene>
</Story>
