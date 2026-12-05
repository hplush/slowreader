<script lang="ts">
  import { mdiFilterRemoveOutline, mdiFilterVariant, mdiMagnify } from '@mdi/js'
  import {
    type AllFeedsPage,
    getPopupId,
    layoutType,
    organizeMessages,
    router,
    allFeedsMessages as t
  } from '@slowreader/core'

  import { getPopupHash } from '../stores/url-router.ts'
  import Button from '../ui/button.svelte'
  import Feeds from '../ui/feeds.svelte'
  import Input from '../ui/input.svelte'
  import NoFeeds from '../ui/no-feeds.svelte'
  import NumberPagination from '../ui/number-pagination.svelte'
  import PageIcon from '../ui/page-icon.svelte'
  import PopupablePage from '../ui/popupable-page.svelte'
  import Stack from '../ui/stack.svelte'
  import StatusLine from '../ui/status-line.svelte'

  let { page }: { page: AllFeedsPage } = $props()

  let {
    all,
    canReset,
    changes,
    feeds,
    found,
    opened,
    pages,
    readings,
    result,
    stats,
    text
  } = $derived(page)
</script>

<PopupablePage padding title={[$t.title, $organizeMessages.feedsTitle]}>
  <Stack gap="m">
    <Stack gap="s" row>
      <Input
        aria-controls="all-feeds-list"
        autofocus
        label={$t.search}
        labelless
        oninput={value => {
          page.inputText(value)
        }}
        placeholder={$t.search}
        type="search"
        value={$text}
      />
      <Button
        aria-controls={getPopupId('feeds', '1')}
        href={getPopupHash($router, 'feeds', '1')}
        icon={mdiFilterVariant}
        size={$layoutType === 'mobile' ? 'icon' : 'inline'}
        variant={$changes > 0 ? 'main' : 'secondary'}
      >
        {$changes > 0
          ? $t.sortAndFilterChanged({ count: $changes })
          : $t.sortAndFilter}
      </Button>
    </Stack>
    {#if $result === 'empty'}
      <Stack align="center">
        <NoFeeds />
      </Stack>
    {:else}
      <Stack align="center" gap="s" row>
        <StatusLine>
          {$found === $all
            ? $t.total($all)
            : $t.foundOf({ all: $all, found: $found })}
        </StatusLine>
        {#if $canReset}
          <Button
            icon={mdiFilterRemoveOutline}
            onclick={page.reset}
            size="pill"
          >
            {$t.showAllFeeds}
          </Button>
        {/if}
      </Stack>
      {#if $result === 'notFound'}
        <Stack align="center">
          <PageIcon path={mdiMagnify}>{$t.notFound}</PageIcon>
        </Stack>
      {:else}
        <Feeds
          id="all-feeds-list"
          current={$opened}
          handles
          list={$feeds}
          readings={$readings}
          stats={$stats}
        />
        <NumberPagination pages={$pages} />
      {/if}
    {/if}
  </Stack>
</PopupablePage>
