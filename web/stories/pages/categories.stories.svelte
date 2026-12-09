<script lang="ts" module>
  import {
    currentTime,
    type FeedValue,
    GENERAL_CATEGORY,
    getTables,
    pages
  } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'

  import CategoriesPage from '../../pages/categories.svelte'
  import Scene from '../scene.svelte'

  const NOW = Math.round(currentTime() / 1000)

  let { Story } = defineMeta({
    component: CategoriesPage,
    title: 'Pages/Categories'
  })

  const FEEDS: Partial<FeedValue>[] = [
    {
      avatar:
        'data:image/svg+xml,' +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">' +
            '<circle cx="8" cy="8" r="8" fill="#e66000"/></svg>'
        ),
      categoryId: 'code',
      id: 'a',
      loader: 'atom',
      reading: 'slow',
      title: 'Local-first',
      url: 'https://example.com/news.atom'
    },
    {
      categoryId: 'code',
      id: 'long',
      title:
        'Pneumonoultramicroscopicsilicovolcanoconiosis' +
        'Pneumonoultramicroscopicsilicovolcanoconiosis',
      url:
        'https://subdomain.very-long-domain-name-of-the-blog.example.com/' +
        'category/pneumonoultramicroscopicsilicovolcanoconiosis/feed.xml'
    },
    { categoryId: 'long', title: 'Long category' },
    {
      avatar:
        'data:image/svg+xml,' +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">' +
            '<circle cx="8" cy="8" r="8" fill="#d33a2c"/></svg>'
        ),
      categoryId: 'design',
      id: 'popular',
      loader: 'mastodon',
      title: 'Smashing Magazine — For Web Designers And Developers',
      url: 'https://mastodon.social/@smashingmagazine'
    },
    { categoryId: 'unknown', title: 'Broken category' },
    { reading: 'slow', title: 'My friend' }
  ]

  function addUsage(): void {
    let end = new Date(2026, 0, 1, 12).getTime()
    let hour = 60 * 60 * 1000
    void getTables().usages.create([
      {
        categoryId: 'code',
        from: end - 30 * hour,
        to: end - 28 * hour,
        type: 'slow'
      },
      {
        categoryId: 'code',
        from: end - 5 * hour,
        to: end - 4.5 * hour,
        type: 'fast'
      },
      {
        categoryId: 'design',
        from: end - 3 * hour,
        to: end - 2.8 * hour,
        type: 'fast'
      },
      {
        categoryId: GENERAL_CATEGORY,
        from: end - 2 * hour,
        to: end - 1 * hour,
        type: 'slow'
      }
    ])
  }

  const CATEGORIES = [
    { id: 'code', title: 'Code' },
    { id: 'empty', title: 'Empty' },
    { id: 'design', title: 'Design and typography' },
    {
      id: 'long',
      title:
        'Pneumonoultramicroscopicsilicovolcanoconiosis' +
        'Pneumonoultramicroscopicsilicovolcanoconiosis'
    }
  ]
</script>

<Story name="Empty" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene feeds={[]}>
    <CategoriesPage page={pages.categories()} />
  </Scene>
</Story>

<Story name="List" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    categories={CATEGORIES}
    feeds={FEEDS}
    oninit={() => {
      addUsage()
      pages.categories().toggle('code')
      pages.categories().toggle('empty')
      pages.categories().toggle('design')
    }}
    reactions={[
      { at: NOW, feedId: 'a', id: 'liked', type: 'like' },
      { at: NOW, feedId: 'a', id: 'opened', type: 'open' },
      { at: NOW, feedId: 'a', id: 'disliked', type: 'dislike' },
      { at: NOW, feedId: 'long', id: 'bad', type: 'dislike' }
    ]}
    seen={{ a: 12, long: 9, popular: 30 }}
  >
    <CategoriesPage page={pages.categories()} />
  </Scene>
</Story>

<Story
  name="List Mobile"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <Scene
    categories={CATEGORIES}
    feeds={FEEDS}
    oninit={() => {
      pages.categories().toggle('code')
    }}
  >
    <CategoriesPage page={pages.categories()} />
  </Scene>
</Story>

<Story name="Syncing Follows" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    accounts={[{ id: 'mastodon', service: 'mastodon' }]}
    categories={[{ id: 'code', title: 'Code' }]}
    feeds={FEEDS}
    responses={[['*', { loading: true }]]}
  >
    <CategoriesPage page={pages.categories()} />
  </Scene>
</Story>
