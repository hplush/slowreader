<script lang="ts" module>
  import { type NewFilter, type Popup, popups } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'
  import type { StoryContext } from 'storybook/internal/types'
  import { waitFor } from 'storybook/test'

  import FilterPopupComponent from '../../popups/filter.svelte'
  import LoadedPopup from '../loaded-popup.svelte'
  import Scene from '../scene.svelte'

  let { Story } = defineMeta({
    component: FilterPopupComponent,
    title: 'Popups/Filter'
  })

  const FILTERS: NewFilter[] = [
    {
      action: 'delete',
      feedId: 'blog',
      id: 'ads',
      priority: 100,
      query: '# Ads by law\n"erid" or "#ad"\nor title:"sponsored"'
    },
    {
      action: 'slow',
      feedId: 'blog',
      id: 'broken',
      priority: 200,
      query: 'include(svelte)'
    }
  ]

  async function waitForCheck({ canvasElement }: StoryContext): Promise<void> {
    await waitFor(
      () => {
        if (!canvasElement.querySelector('.filter-popup_check')) {
          throw new Error('Filter was not checked')
        }
      },
      { timeout: 5000 }
    )
  }
</script>

<script lang="ts">
  let popup: Popup<'filter'> | undefined = $state()
</script>

<Story
  name="Edit"
  asChild
  parameters={{ layout: 'fullscreen' }}
  play={waitForCheck}
>
  <Scene
    feeds={[{ id: 'blog', title: 'Blog' }]}
    filters={FILTERS}
    oninit={() => {
      popup = popups.filter('ads')
    }}
    posts={[
      { feedId: 'blog', id: 'post-1', title: 'Sponsored: new phone' },
      { feedId: 'blog', id: 'post-2', title: 'Svelte 6' },
      { feedId: 'blog', id: 'post-3', title: 'Release notes' }
    ]}
    reactions={[
      { at: 1, feedId: 'blog', id: 'like', type: 'like' },
      { at: 1, feedId: 'blog', id: 'dislike', type: 'dislike' },
      { at: 1, feedId: 'blog', id: 'open', type: 'open' }
    ]}
    route="feeds"
    samples={[
      { id: 'like', post: { title: 'Svelte 6' } },
      { id: 'dislike', post: { title: 'Sponsored: new phone' } },
      { id: 'open', post: { intro: 'Code with #ad inside' } }
    ]}
  >
    {#if popup}
      <LoadedPopup {popup}>
        {#snippet loaded(loadedPopup)}
          <FilterPopupComponent popup={loadedPopup} />
        {/snippet}
      </LoadedPopup>
    {/if}
  </Scene>
</Story>

<Story
  name="Broken"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <Scene
    feeds={[{ id: 'blog', title: 'Blog' }]}
    filters={FILTERS}
    oninit={() => {
      popup = popups.filter('broken')
    }}
    route="feeds"
  >
    {#if popup}
      <LoadedPopup {popup}>
        {#snippet loaded(loadedPopup)}
          <FilterPopupComponent popup={loadedPopup} />
        {/snippet}
      </LoadedPopup>
    {/if}
  </Scene>
</Story>

<Story name="New" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene route="filters">
    <LoadedPopup popup={popups.filter('new:global')}>
      {#snippet loaded(loadedPopup)}
        <FilterPopupComponent popup={loadedPopup} />
      {/snippet}
    </LoadedPopup>
  </Scene>
</Story>
