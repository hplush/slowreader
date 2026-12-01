<script lang="ts">
  import {
    mdiChevronRight,
    mdiFilterPlusOutline,
    mdiScriptTextOutline
  } from '@mdi/js'
  import {
    type FilterListItem,
    getPopupId,
    type Loadable,
    router,
    filtersMessages as t
  } from '@slowreader/core'

  import { getPopupHash } from '../stores/url-router.ts'
  import Button from './button.svelte'
  import Label from './label.svelte'
  import Links from './links.svelte'
  import Loader from './loader.svelte'
  import Stack from './stack.svelte'

  let {
    filters,
    id,
    newFilter,
    syntax = false
  }: {
    filters: Loadable<FilterListItem[]>
    id: string
    newFilter: string
    syntax?: boolean
  } = $props()
</script>

<Stack gap="s">
  {#if filters.status === 'loading'}
    <Loader />
  {:else if filters.value.length > 0}
    <Label tag="h2">{$t.title}</Label>
    <Links
      {id}
      anchor="filter"
      links={filters.value.map(filter => ({
        controls: getPopupId('filter', filter.id),
        hint: filter.hint,
        href: getPopupHash($router, 'filter', filter.id),
        id: filter.id,
        item: filter,
        mark: mdiChevronRight,
        variant: filter.broken ? 'dangerous' : 'normal'
      }))}
    >
      {#snippet item(filter)}
        <span class="filter-list_query">{filter.query}</span>
      {/snippet}
    </Links>
  {/if}
  <div class="filter-list_buttons">
    <Button
      aria-controls={getPopupId('filter', newFilter)}
      aria-haspopup="dialog"
      href={getPopupHash($router, 'filter', newFilter)}
      icon={mdiFilterPlusOutline}
      variant="attention"
    >
      {$t.add}
    </Button>
    {#if syntax}
      <Button
        href="/docs/filters"
        icon={mdiScriptTextOutline}
        target="_blank"
        variant="secondary"
      >
        {$t.syntax}
      </Button>
    {/if}
  </div>
</Stack>

<style>
  :global {
    .filter-list_buttons {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }

    .filter-list_query {
      flex-shrink: 1;
      min-width: 0;
      font: var(--regular-weight) 0.875rem/1.4 var(--mono-family);
      white-space: pre-line;
    }
  }
</style>
