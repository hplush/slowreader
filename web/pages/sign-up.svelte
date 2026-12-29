<script lang="ts">
  import {
    mdiArrowRight,
    mdiCellphoneKey,
    mdiCheckCircleOutline,
    mdiChevronLeft,
    mdiDiceMultipleOutline,
    mdiEmailFast,
    mdiEyeOff,
    mdiFormTextboxPassword,
    mdiKeyPlus,
    mdiKeyVariant,
    mdiLogin,
    mdiPiggyBankOutline,
    mdiRestartOff,
    mdiScriptTextOutline,
    mdiShieldCheckOutline,
    mdiShieldLockOutline,
    mdiStickerCheckOutline
  } from '@mdi/js'
  import {
    getLocalePath,
    locale,
    type SignUpPage,
    authMessages as t,
    userId as currentUserId
  } from '@slowreader/core'

  import { getURL } from '../stores/url-router.ts'
  import Button from '../ui/button.svelte'
  import Card from '../ui/card.svelte'
  import ErrorText from '../ui/error-text.svelte'
  import Error from '../ui/error.svelte'
  import Form from '../ui/form.svelte'
  import HomeButton from '../ui/home-button.svelte'
  import Note from '../ui/note.svelte'
  import Output from '../ui/output.svelte'
  import Page from '../ui/page.svelte'
  import Paper from '../ui/paper.svelte'
  import Stack from '../ui/stack.svelte'
  import Switch from '../ui/switch.svelte'
  import Title from '../ui/title.svelte'
  import TwoOptionsPage from '../ui/two-options-page.svelte'

  let { page }: { page: SignUpPage } = $props()
  let {
    error,
    mailTo,
    password,
    saved,
    serverInfo,
    signingUp,
    step,
    usePassword,
    userId
  } = $derived(page)
</script>

<HomeButton />

{#if $step.type !== 'form'}
  <Page align="center" padding thin title={$t.signupTitle}>
    <Stack align="center" gap="xxl">
      {#if $step.type === 'passkey'}
        <Note
          icon={mdiCheckCircleOutline}
          title={
            $step.provider
              ? $t.passkeySavedIn({ provider: $step.provider })
              : $t.passkeySaved
          }
          variant="good"
        >
          {$t.passkeySavedDesc}
        </Note>
      {/if}
      <Stack align="center" gap="s">
        <Title center>
          {$step.type === 'passkey' ? $t.saveBackupPassword : $t.savePassword}
        </Title>
        <Paper
          lines={[
            { label: $t.paperUser, value: $userId },
            { label: $t.password, value: $password }
          ]}
        />
        <Button
          href={$mailTo}
          icon={mdiEmailFast}
          onclick={() => {
            saved.set(true)
          }}
          size="wide"
          target="_blank"
          variant={$saved ? undefined : 'main'}
        >
          {$t.toEmail}
        </Button>
      </Stack>
      <Stack align="center" gap="s">
        {#if $step.type === 'passkey'}
          <Note
            icon={mdiCellphoneKey}
            title={$t.deviceOnlyTitle}
            variant="dangerous"
          >
            {$t.deviceOnlyDesc}
          </Note>
        {:else}
          <Note
            icon={mdiRestartOff}
            title={$t.noRecoveryTitle}
            variant="dangerous"
          >
            {$t.noRecoveryDesc}
          </Note>
        {/if}
        <Switch
          icon={mdiStickerCheckOutline}
          label={$t.savedPromise}
          store={saved}
        />
        <Stack row="half-end">
          <Button
            disabled={!$saved}
            icon={mdiArrowRight}
            onclick={page.finish}
            size="wide"
            variant={$saved ? 'main' : 'secondary'}
          >
            {$t.continue}
          </Button>
        </Stack>
        {#if $step.type === 'passkey'}
          <Button
            icon={mdiKeyPlus}
            onclick={page.addAnotherPasskey}
            size="wide"
            variant="secondary"
          >
            {$t.addAnotherPasskey}
          </Button>
        {/if}
      </Stack>
    </Stack>
  </Page>
{:else if $serverInfo?.signUpDisabled}
  <Page align="center" padding thin title={$t.signupTitle}>
    <Stack align="center" gap="xl">
      <Title center>{$t.signupTitle}</Title>
      <Note icon={mdiShieldLockOutline} variant="good">
        {$t.signUpDisabled}
      </Note>
      {#if !$currentUserId}
        <Button
          href={getURL('start')}
          icon={mdiChevronLeft}
          size="wide"
          variant="secondary"
        >
          {$t.backToSignIn}
        </Button>
      {/if}
    </Stack>
  </Page>
{:else}
  <TwoOptionsPage align="center" title={$t.signupTitle}>
    {#snippet one()}
      <Card>
        <Form loading={$signingUp} onsubmit={page.submit}>
          <Stack align="center">
            <Output
              name="username"
              autocomplete="username"
              label={$t.signUpUserId}
              value={$userId}
            />
            {#if $usePassword}
              <Output
                name="password"
                autocomplete="new-password"
                label={$t.generatedPassword}
                type="text"
                value={$password}
              />
            {/if}
            {#if $error}
              <Error id="start-server-error">
                <ErrorText error={$error} />
              </Error>
            {/if}
            <Button
              icon={$usePassword ? mdiLogin : mdiKeyVariant}
              loader={$signingUp ? $t.signingUp : undefined}
              size="wide"
              type="submit"
              variant="main"
            >
              {$usePassword ? $t.signup : $t.signupWithPasskey}
            </Button>
            {#if page.passkeySupport}
              <Button
                disabled={$signingUp}
                icon={$usePassword ? mdiKeyVariant : mdiFormTextboxPassword}
                onclick={() => {
                  error.set(undefined)
                  usePassword.set(!$usePassword)
                }}
                size="wide"
                variant="secondary"
              >
                {$usePassword ? $t.usePasskey : $t.usePassword}
              </Button>
            {/if}
          </Stack>
        </Form>
      </Card>
    {/snippet}
    {#snippet two()}
      <Card padding="no-top" variant="transparent">
        <Stack gap="m">
          <Note icon={mdiEyeOff} variant="good">
            {$t.randomNote}
            <Button
              disabled={$signingUp}
              icon={mdiDiceMultipleOutline}
              onclick={() => {
                page.regenerate()
              }}
              size="pill"
              variant="secondary"
            >
              {$t.regenerateCredentials}
            </Button>
          </Note>
          <Note icon={mdiShieldCheckOutline} variant="good">
            {$t.privacyNote}
            <Button
              href={getLocalePath($locale, '/docs/privacy')}
              icon={mdiScriptTextOutline}
              size="pill"
              target="_blank"
              variant="secondary"
            >
              {$t.privacyPolicy}
            </Button>
          </Note>
          <Note icon={mdiPiggyBankOutline} variant="neutral">
            {$t.payWarning}
          </Note>
        </Stack>
      </Card>
    {/snippet}
  </TwoOptionsPage>
{/if}
