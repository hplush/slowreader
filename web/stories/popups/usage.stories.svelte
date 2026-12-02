<script lang="ts" module>
  import {
    GENERAL_CATEGORY,
    getTables,
    type Popup,
    popups,
    trackUsage
  } from '@slowreader/core'
  import { defineMeta } from '@storybook/addon-svelte-csf'

  import UsagePopupComponent from '../../popups/usage.svelte'
  import LoadedPopup from '../loaded-popup.svelte'
  import Scene from '../scene.svelte'

  let { Story } = defineMeta({
    component: UsagePopupComponent,
    title: 'Popups/Usage'
  })

  const HOUR = 60 * 60 * 1000

  function addUsage(): void {
    let end = new Date(2026, 0, 1, 12).getTime()
    void getTables().usages.create([
      {
        categoryId: 'news',
        from: end - 99 * HOUR,
        to: end - 96 * HOUR,
        type: 'fast'
      },
      {
        categoryId: 'news',
        from: end - 20 * HOUR,
        to: end - 19 * HOUR,
        type: 'slow'
      },
      {
        categoryId: GENERAL_CATEGORY,
        from: end - 3 * HOUR,
        to: end - 1.2 * HOUR,
        type: 'slow'
      },
      {
        categoryId: 'long',
        from: end - 0.3 * HOUR,
        to: end - 0.1 * HOUR,
        type: 'fast'
      }
    ])
  }
</script>

<script lang="ts">
  let popup: Popup<'usage'> | undefined = $state()
</script>

{#snippet usage()}
  {#if popup}
    <LoadedPopup {popup}>
      {#snippet loaded(loadedPopup)}
        <UsagePopupComponent popup={loadedPopup} />
      {/snippet}
    </LoadedPopup>
  {/if}
{/snippet}

<Story name="Categories" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    categories={[
      { id: 'news', title: 'News' },
      { id: 'long', title: 'Pneumonoultramicroscopicsilicovolcanoconiosis' }
    ]}
    oninit={() => {
      addUsage()
      popup = popups.usage('1')
    }}
    route="coach"
  >
    {@render usage()}
  </Scene>
</Story>

<Story
  name="Empty Mobile"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <Scene
    oninit={() => {
      popup = popups.usage('1')
    }}
    route="categories"
  >
    {@render usage()}
  </Scene>
</Story>

<Story name="Disabled" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    oninit={() => {
      trackUsage.set(false)
      popup = popups.usage('1')
    }}
    route="coach"
  >
    {@render usage()}
  </Scene>
</Story>
