<script lang="ts" module>
  import { currentTime, pages, type Popup, popups } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'

  import AllFeedsPage from '../../pages/all-feeds.svelte'
  import FeedsPopupComponent from '../../popups/feeds.svelte'
  import { baseRouter } from '../environment.ts'
  import LoadedPopup from '../loaded-popup.svelte'
  import Scene from '../scene.svelte'

  let { Story } = defineMeta({
    component: FeedsPopupComponent,
    title: 'Popups/Feeds'
  })

  const NOW = Math.round(currentTime() / 1000)
  const OLD = NOW - 100 * 86400

  const ROUTE = {
    hash: 'feeds=1',
    params: {
      q: 'habr category:code reading:useful liked:<30 disliked:>20 seen:>37 last:>45',
      sort: '-seen'
    },
    route: 'allFeeds' as const
  }
</script>

<script lang="ts">
  let popup: Popup<'feeds'> | undefined = $state()
</script>

<Story
  name="Changed Mobile"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <Scene
    accounts={[{ handle: '@user@mastodon.social', id: 'account' }]}
    categories={[{ id: 'code', title: 'Code' }]}
    feeds={[
      {
        categoryId: 'code',
        id: 'habr',
        lastPublishedAt: OLD,
        reading: 'slow',
        title: 'Habr'
      },
      { categoryId: 'code', reading: 'slow', title: 'Habr Code' }
    ]}
    oninit={() => {
      baseRouter.set(ROUTE)
      popup = popups.feeds('1')
    }}
    route={ROUTE}
    reactions={Array.from({ length: 10 }, (_, i) => ({
      at: NOW,
      feedId: 'habr',
      id: `dislike-${i}`,
      type: 'dislike'
    }))}
    seen={{ habr: 40 }}
  >
    <AllFeedsPage page={pages.allFeeds()} />
    {#if popup}
      <LoadedPopup {popup}>
        {#snippet loaded(loadedPopup)}
          <FeedsPopupComponent popup={loadedPopup} />
        {/snippet}
      </LoadedPopup>
    {/if}
  </Scene>
</Story>
