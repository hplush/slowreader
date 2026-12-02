<script lang="ts">
  import {
    type FiltersPage,
    settingsMessages,
    filtersMessages as t
  } from '@slowreader/core'

  import Feeds from '../ui/feeds.svelte'
  import FilterList from '../ui/filter-list.svelte'
  import PopupablePage from '../ui/popupable-page.svelte'
  import Stack from '../ui/stack.svelte'
  import Title from '../ui/title.svelte'

  let { page }: { page: FiltersPage } = $props()
  let { feedHints, feeds, filters, openedFeed } = $derived(page)
</script>

<PopupablePage padding title={[$t.title, $settingsMessages.commonTitle]}>
  <Stack gap="xxl">
    <Stack gap="l">
      <p>{$t.globalNote}</p>
      <FilterList
        id="global-filters"
        filters={$filters}
        newFilter={page.newFilter}
        syntax
      />
    </Stack>
    {#if $feeds.length > 0}
      <Stack role="menu">
        <Stack controls="filtered-feeds" role="menuitem">
          <Title>{$t.feeds}</Title>
        </Stack>
        <Feeds
          id="filtered-feeds"
          current={$openedFeed}
          hints={$feedHints}
          list={$feeds}
          popup="feedSettings"
        />
      </Stack>
    {/if}
  </Stack>
</PopupablePage>
