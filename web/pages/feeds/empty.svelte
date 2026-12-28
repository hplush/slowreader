<script lang="ts">
  import { mdiFire, mdiReload, mdiThumbUp, mdiWhiteBalanceSunny } from '@mdi/js'
  import {
    type EmptyReader,
    isRefreshing,
    refreshPosts,
    refreshProgress,
    welcomeMessages as t
  } from '@slowreader/core'

  import { getURL } from '../../stores/url-router.ts'
  import Button from '../../ui/button.svelte'
  import PageIcon from '../../ui/page-icon.svelte'
  import Stack from '../../ui/stack.svelte'

  let { reader }: { reader: EmptyReader } = $props()
  let { allRead } = $derived(reader)
</script>

{#if $allRead}
  {#if reader.reading === 'fast'}
    <PageIcon path={mdiWhiteBalanceSunny}>
      <Stack align="center" gap="l">
        {reader.category ? $t.fastCategoryEmpty : $t.fastEmpty}
        <Stack align="center" reading="slow">
          <Button
            aria-controls="page"
            data-keyux-jump
            href={getURL('slow')}
            icon={mdiFire}
          >
            {$t.openSlow}
          </Button>
        </Stack>
      </Stack>
    </PageIcon>
  {:else}
    <PageIcon path={mdiThumbUp}>
      <Stack align="center" gap="l">
        {$t.slowEmpty}
        <Stack align="center" reading="slow">
          <Button
            data-keyux-jump
            icon={mdiReload}
            loader={$isRefreshing ? $refreshProgress || true : undefined}
            onclick={() => refreshPosts()}
          >
            {$t.refresh}
          </Button>
        </Stack>
      </Stack>
    </PageIcon>
  {/if}
{/if}
