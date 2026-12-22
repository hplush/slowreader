<script lang="ts">
  import {
    mdiChevronLeft,
    mdiEmailSearchOutline,
    mdiHome,
    mdiRestartOff,
    mdiRss
  } from '@mdi/js'
  import {
    type ForgotPasswordPage,
    authMessages as t,
    userId
  } from '@slowreader/core'

  import { getURL } from '../stores/url-router.ts'
  import Button from '../ui/button.svelte'
  import HomeButton from '../ui/home-button.svelte'
  import Note from '../ui/note.svelte'
  import Output from '../ui/output.svelte'
  import Page from '../ui/page.svelte'
  import Stack from '../ui/stack.svelte'
  import Title from '../ui/title.svelte'

  let { page }: { page: ForgotPasswordPage } = $props()
  let { serverInfo } = $derived(page)
</script>

<HomeButton />

<Page align="center" padding thin title={$t.forgotTitle}>
  <Stack align="center" gap="xl">
    <Title center>{$t.forgotTitle}</Title>
    <Stack gap="m">
      <Note
        icon={mdiRestartOff}
        title={$t.forgotNoRecovery}
        variant="dangerous"
      >
        {$t.forgotDesc}
      </Note>
      <Note
        icon={mdiEmailSearchOutline}
        title={$t.forgotEmailTitle}
        variant="neutral"
      >
        {$t.forgotEmailSearch}
        <Output
          font="normal"
          hiddenLabel
          label={$t.forgotEmailSubject}
          value={page.recoverySubject}
        />
      </Note>
      {#if !$serverInfo?.signUpDisabled}
        <Note icon={mdiRss} variant="good">
          {$t.forgotAgainDesc}
          {#if !$userId}
            <Button
              icon={mdiHome}
              onclick={page.startLocal}
              size="pill"
              variant="secondary"
            >
              {$t.forgotAgain}
            </Button>
          {/if}
        </Note>
      {/if}
    </Stack>
    <Button
      href={getURL('start')}
      icon={mdiChevronLeft}
      size="wide"
      variant="secondary"
    >
      {$t.backToSignIn}
    </Button>
  </Stack>
</Page>
