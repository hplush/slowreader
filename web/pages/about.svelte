<script lang="ts">
  import {
    mdiAirplane,
    mdiBug,
    mdiCellphoneArrowDown,
    mdiCheck,
    mdiCheckDecagram,
    mdiContentCopy,
    mdiEye,
    mdiFlaskOutline,
    mdiGift,
    mdiRefresh,
    mdiShieldSearch
  } from '@mdi/js'
  import {
    type AboutPage,
    commonMessages,
    getEnvironment,
    getIssueURL,
    getLocalePath,
    locale,
    router,
    saveData,
    settingsMessages,
    aboutMessages as t
  } from '@slowreader/core'
  import { onMount } from 'svelte'

  import { createClipboard } from '../lib/clipboard.ts'
  import { addDebugInfo } from '../lib/debug.ts'
  import { checkClientUpdate, clientUpdate } from '../stores/client-update.ts'
  import { installApp, mobileInstall } from '../stores/install.ts'
  import { getPopupLink } from '../stores/url-router.ts'
  import Announce from '../ui/announce.svelte'
  import AppIcon from '../ui/app-icon.svelte'
  import Button from '../ui/button.svelte'
  import Note from '../ui/note.svelte'
  import Output from '../ui/output.svelte'
  import Page from '../ui/page.svelte'
  import RichText from '../ui/rich-text.svelte'
  import Stack from '../ui/stack.svelte'
  import Status from '../ui/status.svelte'
  import Title from '../ui/title.svelte'
  import Version from '../ui/version.svelte'

  let { page }: { page: AboutPage } = $props()
  let { errors, hasExperiments } = $derived(page)
  let debug = $derived(addDebugInfo(undefined, page.appVersion))
  let checkByClick = $derived(
    $clientUpdate === 'unchecked' || ($saveData && $clientUpdate === 'checking')
  )
  let { copied, copy } = createClipboard()

  onMount(() => {
    if (!saveData.get()) void checkClientUpdate()
  })
</script>

<Page padding thin title={[$t.pageTitle, $settingsMessages.commonTitle]}>
  <Stack gap="xl">
    <Stack align="center" gap="s">
      <AppIcon />
      <Title center>{$t.appName}</Title>
    </Stack>
    <Stack gap="s">
      <Output label={$t.version} value={page.appVersion}>
        <Version value={page.appVersion} />
      </Output>
      {#if checkByClick}
        <Button
          icon={mdiRefresh}
          loader={$clientUpdate === 'checking'}
          onclick={checkClientUpdate}
          size="wide"
          variant="secondary"
        >
          {$t.checkUpdates}
        </Button>
      {:else if $clientUpdate === 'latest'}
        <Button
          href={`https://slowreader.app${getLocalePath($locale, `/releases/${page.appVersion}`)}`}
          icon={mdiGift}
          size="wide"
          target="_blank"
          variant="secondary"
        >
          {$t.latest}
        </Button>
      {:else if $clientUpdate === 'offline'}
        <Status icon={mdiAirplane}>{$t.offline}</Status>
      {:else if $clientUpdate === 'checking'}
        <Button
          icon={mdiRefresh}
          loader
          onclick={getEnvironment().updateClient}
          size="wide"
          variant="secondary"
        >
          {$t.update}
        </Button>
      {:else if $clientUpdate}
        <Button
          icon={mdiRefresh}
          loader={$clientUpdate === 'updating'}
          onclick={getEnvironment().updateClient}
          size="wide"
          variant="main"
        >
          {$t.update}
        </Button>
      {/if}
    </Stack>
    {#if $mobileInstall.type === 'prompt'}
      <Button
        icon={mdiCellphoneArrowDown}
        onclick={installApp}
        size="big"
        variant="main"
      >
        {$t.install}
      </Button>
    {:else if $mobileInstall.type === 'guide'}
      <Button
        href={$mobileInstall.help}
        icon={mdiCellphoneArrowDown}
        size="big"
        target="_blank"
        variant="main"
      >
        {$t.install}
      </Button>
    {/if}
    <Note icon={mdiShieldSearch} variant="good">
      <RichText text={$t.opensource} />
      {#snippet footer()}
        <Stack gap="s" row>
          <Button
            href="https://github.com/hplush/slowreader"
            icon={mdiEye}
            joined="start"
            size="wide"
            target="_blank"
            variant="secondary"
          >
            {$t.source}
          </Button>
          <Button
            href="https://hplush.gitlab.io/slowreader-verifier/"
            icon={mdiCheckDecagram}
            joined="end"
            size="wide"
            target="_blank"
            variant="secondary"
          >
            {$t.verification}
          </Button>
        </Stack>
      {/snippet}
    </Note>
    <Stack gap="s" row>
      <Button
        href={getIssueURL('', debug)}
        icon={mdiBug}
        joined={$errors ? 'start' : undefined}
        size="wide"
        target="_blank"
        variant="secondary"
      >
        {$t.reportIssue}
      </Button>
      {#if $errors}
        <Button
          color={$copied ? 'success' : undefined}
          icon={$copied ? mdiCheck : mdiContentCopy}
          joined="end"
          onclick={() => {
            void copy(addDebugInfo($errors, page.appVersion))
          }}
          size="wide"
          variant="secondary"
        >
          {$copied ? $commonMessages.copied : $t.copyErrors}
        </Button>
      {/if}
    </Stack>
    <Announce text={$copied ? $commonMessages.copied : ''} />
    {#if $hasExperiments}
      <Stack align="center">
        <Button
          {...getPopupLink($router, 'experiments', '1')}
          icon={mdiFlaskOutline}
          size="pill"
        >
          {$t.experiments}
        </Button>
      </Stack>
    {/if}
  </Stack>
</Page>
