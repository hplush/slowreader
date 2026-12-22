<script lang="ts">
  import {
    mdiBroom,
    mdiCloudDownloadOutline,
    mdiDatabaseExport,
    mdiImageRemoveOutline,
    mdiTrashCanOutline
  } from '@mdi/js'
  import {
    fastPostsMaxAge,
    formatSize,
    i18nFormat,
    isDemo,
    pageNames,
    settingsMessages,
    signOut,
    type StoragePage,
    storageMessages as t
  } from '@slowreader/core'

  import Button from '../ui/button.svelte'
  import DemoNote from '../ui/demo-note.svelte'
  import Output from '../ui/output.svelte'
  import Page from '../ui/page.svelte'
  import Radio from '../ui/radio.svelte'
  import Stack from '../ui/stack.svelte'
  import Title from '../ui/title.svelte'

  let { page }: { page: StoragePage } = $props()
  let { dumpDatabase, hasCloud, mediaSize, size } = $derived(page)
</script>

<Page padding thin title={[$pageNames.storage, $settingsMessages.commonTitle]}>
  <Stack gap="xl">
    {#if $isDemo}
      <DemoNote type="storage" />
    {/if}
    <Stack>
      <Output
        font="normal"
        label={$t.size}
        value={
          $size === undefined ? $t.sizeLoading : formatSize($i18nFormat, $size)
        }
      />
      <Stack gap="s" row>
        <Button
          icon={mdiBroom}
          joined={dumpDatabase ? 'start' : undefined}
          onclick={page.compact}
          size="wide"
        >
          {$t.compact}
        </Button>
        {#if dumpDatabase}
          <Button
            icon={mdiDatabaseExport}
            joined="end"
            onclick={dumpDatabase}
            size="wide"
          >
            {$t.dump}
          </Button>
        {/if}
      </Stack>
    </Stack>
    <Stack>
      <Output
        font="normal"
        label={$t.mediaSize}
        value={
          $mediaSize === undefined
            ? $t.sizeLoading
            : formatSize($i18nFormat, $mediaSize)
        }
      />
      <Button
        icon={mdiImageRemoveOutline}
        onclick={page.clearMedia}
        size="wide"
      >
        {$t.clearMedia}
      </Button>
    </Stack>
    <Radio
      label={$t.fastLifetime}
      onchange={value => {
        fastPostsMaxAge.set(Number(value))
      }}
      size="wide"
      value={String($fastPostsMaxAge)}
      values={[
        ['172800', $t.fastLifetimeDays],
        ['604800', $t.fastLifetimeWeek],
        ['0', $t.fastLifetimeForever]
      ]}
    />
    <Stack>
      <Title>{$t.dangerousTitle}</Title>
      {#if $hasCloud}
        <Button
          icon={mdiCloudDownloadOutline}
          onclick={() => {
            if (confirm(t.get().rebuildWarning)) {
              page.resetDatabase()
            }
          }}
          size="wide"
          variant="secondary"
        >
          {$t.rebuild}
        </Button>
      {:else}
        <Button
          color="dangerous"
          icon={mdiTrashCanOutline}
          onclick={() => {
            if (confirm(t.get().deleteWarning)) {
              signOut()
            }
          }}
          size="wide"
        >
          {$t.deleteData}
        </Button>
      {/if}
    </Stack>
  </Stack>
</Page>
