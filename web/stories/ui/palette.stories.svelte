<script lang="ts" module>
  import { recentPlaces } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'
  import type { StoryContext } from 'storybook/internal/types'

  import Palette from '../../ui/palette.svelte'
  import Scene from '../scene.svelte'

  let { Story } = defineMeta({
    component: Palette,
    title: 'UI/Palette'
  })

  const CATEGORIES = [{ id: 'science', title: 'Science' }]

  const FEEDS = [
    {
      categoryId: 'science',
      id: 'aeon',
      reading: 'slow' as const,
      title: 'Aeon'
    },
    {
      categoryId: 'science',
      id: 'nature',
      reading: 'fast' as const,
      title:
        'Nature Science Updates with very long name, which does not fit the row'
    }
  ]

  function search(query: string) {
    return async ({ userEvent }: StoryContext): Promise<void> => {
      await userEvent.type(document.querySelector('.palette_field')!, query)
    }
  }
</script>

<Story name="Base" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    categories={CATEGORIES}
    feeds={FEEDS}
    oninit={() => {
      recentPlaces.set(['slow:aeon', 'fast:nature', 'filters'])
    }}
  >
    <Palette />
  </Scene>
</Story>

<Story
  name="Search"
  asChild
  parameters={{ layout: 'fullscreen', themes: { themeOverride: 'dark' } }}
  play={search('sci')}
>
  <Scene categories={CATEGORIES} feeds={FEEDS} route="about">
    <Palette />
  </Scene>
</Story>

<Story
  name="Not Found"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
  play={search('First line{Shift>}{Enter}{/Shift}Second line')}
>
  <Scene>
    <Palette />
  </Scene>
</Story>
