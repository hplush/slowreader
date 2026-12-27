<script lang="ts">
  import {
    mdiArrowLeft,
    mdiBookOpenPageVariant,
    mdiBug,
    mdiCellphoneOff,
    mdiCloudAlert,
    mdiCloudDownloadOutline,
    mdiDatabaseAlert,
    mdiDatabaseOff,
    mdiDeleteAlert,
    mdiFire,
    mdiReload,
    mdiTimerSandComplete,
    mdiUpdate
  } from '@mdi/js'
  import {
    type FatalPage,
    getEnvironment,
    getIssueURL,
    hasCloud,
    fatalMessages as t
  } from '@slowreader/core'

  import { addDebugInfo } from '../lib/debug.ts'
  import {
    checkClientUpdate,
    clientUpdate,
    forgetLocalDataAndAppFiles
  } from '../stores/client-update.ts'
  import { getURL } from '../stores/url-router.ts'
  import Button from '../ui/button.svelte'
  import Output from '../ui/output.svelte'
  import PageIcon from '../ui/page-icon.svelte'
  import Page from '../ui/page.svelte'
  import Stack from '../ui/stack.svelte'
  import Title from '../ui/title.svelte'
  import { reopenUrl } from '../wrapper/android.ts'
  import { isIos } from '../wrapper/ios.ts'

  const ICONS = {
    brokenDatabase: mdiDatabaseAlert,
    crash: mdiBug,
    lostWrapper: mdiCellphoneOff,
    noDb: mdiDatabaseOff,
    notFound: mdiBookOpenPageVariant,
    outdated: mdiTimerSandComplete,
    outdatedWrapper: mdiTimerSandComplete,
    rejected: mdiCloudAlert
  }

  let { page }: { page: FatalPage } = $props()
  let { reason, resetDatabase } = $derived(page)
  let deleting = $state(false)
  let hasUpdate = $derived(
    $clientUpdate === 'available' || $clientUpdate === 'updating'
  )

  $effect(() => {
    let type = $reason.type
    if (type === 'brokenDatabase' || type === 'crash' || type === 'noDb') {
      void checkClientUpdate()
    }
  })

  async function deleteLocalData(): Promise<void> {
    deleting = true
    await forgetLocalDataAndAppFiles()
    deleting = false
  }
</script>

{#snippet updateButton()}
  <Button
    icon={mdiUpdate}
    loader={$clientUpdate === 'updating'}
    onclick={getEnvironment().updateClient}
    size="big"
    variant="main"
  >
    {$t.newVersionButton}
  </Button>
{/snippet}

{#snippet reportButton(
  error: string | undefined,
  variant: 'main' | 'secondary' = 'secondary'
)}
  <Button
    href={getIssueURL(
      $t[`${$reason.type}Text`],
      addDebugInfo(error, page.appVersion)
    )}
    icon={mdiBug}
    loader={$clientUpdate === 'checking'}
    size="big"
    target="_blank"
    {variant}
  >
    {$t.reportButton}
  </Button>
{/snippet}

{#snippet debugInfo(error: string)}
  <Output
    label={$t.error}
    multiline
    rows={12}
    value={addDebugInfo(error, page.appVersion)}
  />
{/snippet}

<Page align="center" padding thin title={$t[`${$reason.type}Title`]}>
  <Stack align="center" gap="xl">
    <PageIcon
      extra={$reason.type === 'notFound' ? mdiFire : undefined}
      path={ICONS[$reason.type]}
    />
    <Stack align="center" gap="l">
      <Title center>{$t[`${$reason.type}Text`]}</Title>
      {#if $reason.type === 'brokenDatabase'}
        <p>{$t.brokenDatabaseDescription}</p>
        {#if $reason.error}
          {@render debugInfo($reason.error)}
        {/if}
        {#if hasUpdate}
          {@render updateButton()}
        {/if}
        <Button
          color={hasUpdate ? 'dangerous' : undefined}
          icon={mdiDeleteAlert}
          loader={deleting}
          onclick={deleteLocalData}
          size="big"
          variant={hasUpdate ? 'secondary' : 'main'}
        >
          {$t.cleanButton}
        </Button>
        {#if !hasUpdate}
          {@render reportButton($reason.error)}
        {/if}
      {:else if $reason.type === 'crash'}
        <p>{$t.crashDescription}</p>
        {@render debugInfo($reason.error)}
        {#if hasUpdate}
          {@render updateButton()}
        {:else}
          {@render reportButton($reason.error, 'main')}
        {/if}
        {#if !hasUpdate || $hasCloud}
          <Stack align="center" gap="s" justify="center" row wrap>
            {#if !hasUpdate}
              <Button
                icon={mdiReload}
                onclick={getEnvironment().restartApp}
                size="pill"
                variant="secondary"
              >
                {$t.reloadButton}
              </Button>
            {/if}
            {#if $hasCloud}
              <Button
                color="dangerous"
                icon={mdiDeleteAlert}
                loader={deleting}
                onclick={deleteLocalData}
                size="pill"
              >
                {$t.cleanButton}
              </Button>
            {/if}
          </Stack>
        {/if}
      {:else if $reason.type === 'noDb'}
        <p>{$t.noDbDescription}</p>
        {#if $reason.error}
          {@render debugInfo($reason.error)}
        {/if}
        {#if hasUpdate}
          {@render updateButton()}
        {:else}
          {@render reportButton($reason.error)}
        {/if}
      {:else if $reason.type === 'rejected'}
        {@render debugInfo($reason.error)}
        <Button
          icon={mdiCloudDownloadOutline}
          onclick={resetDatabase}
          size="big"
          variant="main"
        >
          {$t.downloadButton}
        </Button>
      {:else if $reason.type === 'outdated'}
        <Button
          icon={mdiReload}
          loader={$clientUpdate === 'checking' || $clientUpdate === 'updating'}
          onclick={getEnvironment().updateClient}
          size="big"
          variant="main"
        >
          {$t.updateButton}
        </Button>
      {:else if $reason.type === 'lostWrapper'}
        {@render debugInfo($reason.error)}
        <Button href={reopenUrl} icon={mdiReload} size="big" variant="main">
          {$t.restartButton}
        </Button>
      {:else if $reason.type === 'outdatedWrapper'}
        {#if !$isIos}
          <Button
            href="https://github.com/hplush/slowreader/releases"
            icon={mdiUpdate}
            size="big"
            target="_blank"
            variant="main"
          >
            {$t.newVersionButton}
          </Button>
        {/if}
      {:else}
        <Button
          href={getURL('home')}
          icon={mdiArrowLeft}
          size="big"
          variant="secondary"
        >
          {$t.home}
        </Button>
      {/if}
    </Stack>
  </Stack>
</Page>
