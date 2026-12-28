<script lang="ts">
  import { mdiChartBar, mdiPencilOutline, mdiPlusCircleOutline } from '@mdi/js'
  import {
    type CategoriesPage,
    coachMessages,
    commonMessages as common,
    layoutType,
    router,
    organizeMessages as t
  } from '@slowreader/core'

  import { HOTKEYS } from '../lib/hotkeys.ts'
  import { focusGroup } from '../lib/tab-stop.ts'
  import { getPopupLink } from '../stores/url-router.ts'
  import Button from '../ui/button.svelte'
  import Feeds from '../ui/feeds.svelte'
  import Foldable from '../ui/foldable.svelte'
  import Loader from '../ui/loader.svelte'
  import NoFeeds from '../ui/no-feeds.svelte'
  import Page from '../ui/page.svelte'
  import Stack from '../ui/stack.svelte'
  import Title from '../ui/title.svelte'
  import UsageBar from '../ui/usage-bar.svelte'

  let { page }: { page: CategoriesPage } = $props()

  let { expanded, groups, opened, readings, scrollTarget, stats, sync, usage } =
    $derived(page)

  function scrollHere(element: HTMLDivElement): void {
    element.scrollIntoView()
    page.scrolled()
  }
</script>

<Page padding title={[$t.categoriesTitle, $t.feedsTitle]}>
  <Stack gap="m">
    <Title>
      {$t.categoriesTitle}
      {#snippet action()}
        <Stack gap="s" row width="auto">
          <Button
            {...getPopupLink($router, 'usage', '1')}
            icon={mdiChartBar}
            size={$layoutType === 'mobile' ? 'icon' : 'inline'}
          >
            {$coachMessages.usageShort}
          </Button>
          <Button
            icon={mdiPlusCircleOutline}
            onclick={() => {
              let title = prompt($common.categoryName)
              if (title) page.add(title)
            }}
          >
            {$layoutType === 'mobile' ? $t.addShort : $t.addCategory}
          </Button>
        </Stack>
      {/snippet}
    </Title>
    {#if $sync !== 'none'}
      <Loader
        finished={$sync === 'done'}
        label={$t.syncingFollows}
        track="follows-sync"
      />
    {/if}
    {#if $groups.length === 0}
      <Stack align="center">
        <NoFeeds />
      </Stack>
    {:else}
      <Stack gap="s" jump role="toolbar">
        {#each $groups as [category, feeds] (category.id)}
          {#snippet actions(describedby: string)}
            <Button
              aria-describedby={describedby}
              {...focusGroup('none')}
              hotkey={HOTKEYS.editCategory}
              {...getPopupLink($router, 'category', category.id)}
              icon={mdiPencilOutline}
              size="icon"
              tabindex={-1}
            >
              {$t.editCategory}
            </Button>
          {/snippet}
          {#snippet extra()}
            <UsageBar compact parts={$usage.get(category.id) ?? []} />
          {/snippet}
          <Foldable
            id={`${category.id}-feeds`}
            {@attach category.id === $scrollTarget && scrollHere}
            {actions}
            disabled={feeds.length === 0}
            extra={$usage.has(category.id) ? extra : undefined}
            hint={$t.feedsCount(feeds.length)}
            onexpand={() => {
              page.expand(category.id)
            }}
            ontoggle={() => {
              page.toggle(category.id)
            }}
            open={$expanded.has(category.id)}
            short={String(feeds.length)}
            title={category.title}
          >
            <Feeds
              current={$opened}
              handles
              label={category.title}
              list={feeds}
              nested
              readings={$readings}
              stats={$stats}
            />
          </Foldable>
        {/each}
      </Stack>
    {/if}
  </Stack>
</Page>
