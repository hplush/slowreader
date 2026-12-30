<script lang="ts">
  import {
    mdiArrowLeft,
    mdiArrowRight,
    mdiCheckboxMultipleMarkedOutline,
    mdiFire
  } from '@mdi/js'
  import { router, feedsMessages as t } from '@slowreader/core'

  import { HOTKEYS } from '../lib/hotkeys.ts'
  import { getPaginationURL, getURL } from '../stores/url-router.ts'
  import Button from './button.svelte'
  import Stack from './stack.svelte'

  let {
    loader,
    next,
    onread,
    page,
    prev,
    useful
  }: {
    loader: boolean
    next: string | undefined
    onread: () => void
    page: number
    prev: string | undefined
    useful: boolean
  } = $props()

  let readJoined = $derived.by((): 'end' | 'middle' | 'start' | undefined => {
    if (prev && next) return 'middle'
    if (prev) return 'end'
    if (next) return 'start'
    return undefined
  })
</script>

{#if page > 0 && useful}
  <Stack padding="xl" reading="slow">
    <Button
      anchor="go-useful"
      aria-controls="page"
      href={getURL('slow')}
      icon={mdiFire}
      size="wide"
    >
      {$t.goUseful}
    </Button>
  </Stack>
{/if}

<Stack gap="s" row>
  {#if prev}
    <Button
      aria-controls="page"
      href={getPaginationURL($router, prev)}
      icon={mdiArrowLeft}
      joined="start"
      size="icon"
    >
      {$t.prevPage}
    </Button>
  {/if}
  <Button
    alwaysHint
    anchor="read-page"
    aria-controls="page"
    hotkey={HOTKEYS.readPage}
    icon={mdiCheckboxMultipleMarkedOutline}
    joined={readJoined}
    {loader}
    onclick={onread}
    size="wide"
    variant={loader ? 'secondary' : 'attention'}
  >
    {#if next}
      {$t.readPageAndNext}
    {:else}
      {$t.readPage}
    {/if}
  </Button>
  {#if next}
    <Button
      anchor="next-page"
      aria-controls="page"
      href={getPaginationURL($router, next)}
      icon={mdiArrowRight}
      joined="end"
      size="icon"
    >
      {$t.nextPage}
    </Button>
  {/if}
</Stack>
