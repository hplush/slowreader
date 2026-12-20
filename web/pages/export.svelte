<script lang="ts">
  import {
    mdiArchiveArrowDownOutline,
    mdiDatabase,
    mdiTruckDeliveryOutline
  } from '@mdi/js'
  import {
    type ExportPage,
    organizeMessages,
    exportMessages as t
  } from '@slowreader/core'

  import Button from '../ui/button.svelte'
  import PageIcon from '../ui/page-icon.svelte'
  import Page from '../ui/page.svelte'
  import Stack from '../ui/stack.svelte'
  import Title from '../ui/title.svelte'

  let { page }: { page: ExportPage } = $props()
  let { exportingBackup, exportingOpml } = $derived(page)
</script>

<Page padding thin title={[$organizeMessages.feedsTitle, $t.title]}>
  <Stack align="center" gap="l">
    <PageIcon path={mdiArchiveArrowDownOutline} />
    <Stack gap="xxl">
      <Stack gap="m">
        <Title>{$t.backupTitle}</Title>
        <p>{$t.descBackup}</p>
        <Button
          icon={mdiDatabase}
          loader={$exportingBackup}
          onclick={page.exportBackup}
          size="big"
          variant="main"
        >
          {$t.submitBackup}
        </Button>
      </Stack>
      <Stack gap="m">
        <Title>{$t.opmlTitle}</Title>
        <p>{$t.descOPML}</p>
        <Button
          icon={mdiTruckDeliveryOutline}
          loader={$exportingOpml}
          onclick={page.exportOpml}
          size="wide"
        >
          {$t.submitOPML}
        </Button>
      </Stack>
    </Stack>
  </Stack>
</Page>
