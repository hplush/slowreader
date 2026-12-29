<script lang="ts" module>
  import { pages } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'

  import FiltersPage from '../../pages/filters.svelte'
  import Scene from '../scene.svelte'

  let { Story } = defineMeta({
    component: FiltersPage,
    title: 'Pages/Filters'
  })
</script>

<Story name="Empty" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene route="filters">
    <FiltersPage page={pages.filters()} />
  </Scene>
</Story>

<Story
  name="List"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <Scene
    feeds={[
      { id: 'news', title: 'News', url: 'https://news.com/' },
      { id: 'blog', title: 'Blog', url: 'https://blog.com/' }
    ]}
    filters={[
      { action: 'delete', id: 'a', priority: 100, query: '"erid" or "#ad"' },
      {
        action: 'slow',
        id: 'b',
        priority: 200,
        query:
          '# Spanish media\n(has:photo or has:video) and lang:es\nand not ("svelte" or "react")'
      },
      { action: 'fast', id: 'c', priority: 300, query: 'include(text)' },
      { action: 'fast', id: 'g', priority: 400, query: 'title:"meme"' },
      {
        action: 'delete',
        feedId: 'news',
        id: 'd',
        priority: 100,
        query: '"a"'
      },
      { action: 'slow', feedId: 'news', id: 'e', priority: 200, query: '"b"' },
      { action: 'fast', feedId: 'blog', id: 'f', priority: 100, query: '"c"' }
    ]}
    route="filters"
  >
    <FiltersPage page={pages.filters()} />
  </Scene>
</Story>
