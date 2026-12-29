<script lang="ts" module>
  import {
    type FilterPopup,
    filtersMessages,
    type NewFilter,
    type NewSample,
    type Popup,
    popups,
    type ReactionType
  } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'
  import type { StoryContext } from 'storybook/internal/types'
  import { waitFor } from 'storybook/test'

  import FilterPopupComponent from '../../popups/filter.svelte'
  import Textarea from '../../ui/textarea.svelte'
  import LoadedPopup from '../loaded-popup.svelte'
  import Scene from '../scene.svelte'
  import Section from '../section.svelte'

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
    },
    {
      action: 'fast',
      feedId: 'blog',
      id: 'memes',
      priority: 10,
      query: 'title:"meme"'
    },
    {
      action: 'slow',
      feedId: 'blog',
      id: 'releases',
      priority: 20,
      query: 'title:"release"'
    }
  ]

  const REACTIONS: ReactionType[] = ['like', 'open', 'dislike']

  const SAMPLES: NewSample['post'][] = [
    { intro: 'New phone', title: 'Sponsored: phone' },
    { intro: 'Funny picture', title: 'Meme of the day' },
    { intro: 'What is new', title: 'Release notes' },
    { title: 'Svelte 6' }
  ]

  const WRONG_QUERIES = [
    '# Only comment',
    '"erid" or "#ad',
    '"erid" or ""',
    '"erid" "#ad"',
    '"erid" or',
    '("erid" or "#ad"',
    '"erid" or "#ad")',
    'ad.name:"erid"',
    'title:',
    'has:cat',
    'length:500',
    `${'('.repeat(21)}"a"${')'.repeat(21)}`,
    Array.from({ length: 101 }, () => '"a"').join(' or '),
    `"a"${' '.repeat(2000)}`
  ]

  function getError(popup: FilterPopup, query: string): string | undefined {
    popup.query.set(query)
    return popup.queryError.get()
  }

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
      {
        feedId: 'blog',
        id: 'post-3',
        reading: 'fast',
        title: 'Release notes'
      },
      {
        feedId: 'blog',
        id: 'post-4',
        reading: 'slow',
        title: 'Meme of the day'
      }
    ]}
    reactions={REACTIONS.flatMap(type => {
      return SAMPLES.map((_, i) => ({
        at: 1,
        feedId: 'blog',
        id: `${type}-${i}`,
        type
      }))
    })}
    route="feeds"
    samples={REACTIONS.flatMap(type => {
      return SAMPLES.map((post, i) => ({ id: `${type}-${i}`, post }))
    })}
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

<Story name="Errors" asChild>
  <Scene route="filters">
    <Section stack width={300}>
      {#each WRONG_QUERIES as query (query)}
        <LoadedPopup popup={popups.filter('new:global')}>
          {#snippet loaded(loadedPopup)}
            <Textarea
              error={getError(loadedPopup, query)}
              font="mono"
              label={filtersMessages.get().query}
              oninput={() => {}}
              value={query}
            />
          {/snippet}
        </LoadedPopup>
      {/each}
    </Section>
  </Scene>
</Story>
