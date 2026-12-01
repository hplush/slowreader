<script lang="ts">
  import {
    type FiltersPage,
    settingsMessages,
    filtersMessages as t
  } from '@slowreader/core'

  import FilterList from '../ui/filter-list.svelte'
  import PopupablePage from '../ui/popupable-page.svelte'
  import Stack from '../ui/stack.svelte'

  let { page }: { page: FiltersPage } = $props()
  let { filters } = $derived(page)
</script>

<PopupablePage padding title={[$t.title, $settingsMessages.commonTitle]}>
  <Stack gap="l">
    <p>{$t.globalNote}</p>
    <FilterList
      id="global-filters"
      filters={$filters}
      newFilter={page.newFilter}
      syntax
    />
  </Stack>
</PopupablePage>
