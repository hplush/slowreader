<script lang="ts">
  import { mdiChartBar, mdiHeadHeartOutline } from '@mdi/js'
  import {
    getPopupId,
    coachMessages as t,
    trackUsage,
    type UsagePopup
  } from '@slowreader/core'

  import { getURL } from '../stores/url-router.ts'
  import Button from '../ui/button.svelte'
  import PageIcon from '../ui/page-icon.svelte'
  import Popup from '../ui/popup.svelte'
  import Stack from '../ui/stack.svelte'
  import Title from '../ui/title.svelte'
  import UsageCategories from '../ui/usage-categories.svelte'

  let { popup }: { popup: UsagePopup } = $props()
  let { categories } = $derived(popup)
</script>

<Popup id={getPopupId(popup.name, popup.param)}>
  <Stack align="stretch" gap="l">
    <Title>{$t.usageCategories}</Title>
    {#if !$trackUsage}
      <PageIcon path={mdiChartBar}>
        <Stack align="center" gap="m">
          {$t.usageDisabled}
          <Button href={getURL('coach')} icon={mdiHeadHeartOutline}>
            {$t.usageTurnOn}
          </Button>
        </Stack>
      </PageIcon>
    {:else if $categories.length === 0}
      <PageIcon path={mdiChartBar}>{$t.usageEmpty}</PageIcon>
    {:else}
      <UsageCategories categories={$categories} />
    {/if}
  </Stack>
</Popup>
