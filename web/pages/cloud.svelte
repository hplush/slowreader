<script lang="ts">
  import {
    mdiAccountPlus,
    mdiArrowRight,
    mdiCellphoneKey,
    mdiChevronLeft,
    mdiChevronRight,
    mdiCloudAlert,
    mdiEmailFast,
    mdiKeyPlus,
    mdiKeyVariant,
    mdiLockPlus,
    mdiLockReset,
    mdiLogin,
    mdiLogout,
    mdiRestartOff,
    mdiServer,
    mdiShieldLockOutline,
    mdiStickerCheckOutline,
    mdiTrashCanOutline
  } from '@mdi/js'
  import {
    authMessages,
    type CloudPage,
    formatTimeShort,
    i18nFormat,
    isDemo,
    router,
    type SessionItem,
    settingsMessages,
    signOut,
    syncError,
    syncStatus,
    cloudMessages as t,
    validPassword
  } from '@slowreader/core'

  import { getPopupLink, getURL } from '../stores/url-router.ts'
  import Button from '../ui/button.svelte'
  import Card from '../ui/card.svelte'
  import DemoNote from '../ui/demo-note.svelte'
  import ErrorText from '../ui/error-text.svelte'
  import Error from '../ui/error.svelte'
  import Form from '../ui/form.svelte'
  import Input from '../ui/input.svelte'
  import Links from '../ui/links.svelte'
  import Loader from '../ui/loader.svelte'
  import Note from '../ui/note.svelte'
  import Output from '../ui/output.svelte'
  import Page from '../ui/page.svelte'
  import Paper from '../ui/paper.svelte'
  import Stack from '../ui/stack.svelte'
  import Status from '../ui/status.svelte'
  import Switch from '../ui/switch.svelte'
  import Title from '../ui/title.svelte'

  let { page }: { page: CloudPage } = $props()
  let {
    deletingAccount,
    firstPassword,
    hasCloud,
    newPassword,
    newPasswordMailTo,
    newPasswordSaved,
    opened,
    passkeyOnly,
    passkeys,
    reauth,
    reauthError,
    reauthing,
    reauthPassword,
    serverInfo,
    sessions,
    sessionsOutdated,
    suggestSecondPasskey,
    unsavedData,
    userId
  } = $derived(page)

  let hasPasskeys = $derived(
    $passkeys.status === 'ready' && $passkeys.value.length > 0
  )

  let statusText = $derived.by(() => {
    if ($syncStatus === 'error') {
      return $t.errorStatus({ details: $syncError })
    } else if ($syncStatus === 'local') {
      return undefined
    } else {
      return $t[`${$syncStatus}Status`]
    }
  })

  let titles = $derived({
    addPasskey: $t.reauthAddPasskey,
    deletePasskey: $t.reauthDeletePasskey,
    newPassword: $passkeyOnly ? $t.reauthCreatePassword : $t.reauthNewPassword
  })

  function status(session: SessionItem): string {
    if (session.current) {
      return $t.thisDevice
    } else if (session.online) {
      return $t.online
    } else {
      return formatTimeShort($i18nFormat, session.usedAt)
    }
  }
</script>

<Page padding thin title={[$t.pageTitle, $settingsMessages.commonTitle]}>
  <Stack gap="xl">
    {#if $hasCloud && $reauth}
      <Stack gap="l">
        <Title>{titles[$reauth.type]}</Title>
        {#if $passkeyOnly}
          <p>
            {$reauth.passwordOnly
              ? $t.createPasswordFirst
              : $t.reauthByPasskeyDesc}
          </p>
          {#if $reauthError}
            <Error><ErrorText error={$reauthError} /></Error>
          {/if}
        {:else}
          <p>{$reauth.passwordOnly ? $t.lastPasskeyDesc : $t.reauthDesc}</p>
          <Form loading={$reauthing} onsubmit={page.confirmByPassword}>
            <Stack>
              <input
                name="username"
                class="sr-only"
                autocomplete="username"
                readonly
                tabindex="-1"
                type="text"
                value={$userId}
              />
              <Input
                name="password"
                autocomplete="current-password"
                disabled={$reauthing}
                errorId={$reauthError ? 'cloud-reauth-error' : undefined}
                font="mono"
                label={$authMessages.password}
                required
                type="password"
                validate={validPassword}
                bind:value={$reauthPassword}
              />
              {#if $reauthError}
                <Error id="cloud-reauth-error">
                  <ErrorText error={$reauthError} />
                </Error>
              {/if}
              <Stack gap="s" row>
                <Button
                  color="secondary"
                  disabled={$reauthing}
                  icon={mdiChevronLeft}
                  onclick={page.cancelReauth}
                  size="wide"
                  variant="plain"
                >
                  {$t.cancel}
                </Button>
                <Button
                  icon={mdiLogin}
                  loader={$reauthing ? $t.confirming : undefined}
                  size="wide"
                  type="submit"
                  variant="main"
                >
                  {$t.confirm}
                </Button>
              </Stack>
            </Stack>
          </Form>
        {/if}
        {#if $passkeyOnly || (page.passkeySupport && hasPasskeys)}
          <Stack>
            {#if page.passkeySupport && hasPasskeys}
              {#if $reauth.passwordOnly && $passkeyOnly}
                <Button
                  disabled={$reauthing}
                  icon={mdiLockPlus}
                  onclick={page.generateNewPassword}
                  size="wide"
                  variant="main"
                >
                  {$t.createPassword}
                </Button>
              {:else if $reauth.passwordOnly}
                <p>{$t.lostPassword}</p>
                <Button
                  disabled={$reauthing}
                  icon={mdiLockReset}
                  onclick={page.generateNewPassword}
                  size="wide"
                >
                  {$t.generateNewPassword}
                </Button>
              {:else}
                <Button
                  disabled={$reauthing}
                  icon={mdiKeyVariant}
                  onclick={page.confirmByPasskey}
                  size="wide"
                >
                  {$t.confirmByPasskey}
                </Button>
              {/if}
            {/if}
            {#if $passkeyOnly}
              <Button
                color="secondary"
                disabled={$reauthing}
                onclick={page.cancelReauth}
                size="wide"
                variant="plain"
              >
                {$t.cancel}
              </Button>
            {/if}
          </Stack>
        {/if}
      </Stack>
    {:else if $hasCloud && $newPassword}
      <Stack align="center" gap="xxl">
        <Stack align="center" gap="s">
          <Title center>
            {hasPasskeys
              ? $authMessages.saveBackupPassword
              : $authMessages.savePassword}
          </Title>
          <p>{$firstPassword ? $t.firstPasswordDesc : $t.newPasswordDesc}</p>
        </Stack>
        <Stack align="center" gap="s">
          <Paper
            lines={[
              { label: $authMessages.paperUser, value: $userId ?? '' },
              { label: $authMessages.password, value: $newPassword }
            ]}
          />
          <Button
            href={$newPasswordMailTo}
            icon={mdiEmailFast}
            onclick={() => {
              newPasswordSaved.set(true)
            }}
            size="wide"
            target="_blank"
            variant={$newPasswordSaved ? undefined : 'main'}
          >
            {$authMessages.toEmail}
          </Button>
        </Stack>
        <Stack align="center" gap="s">
          <Note
            icon={mdiRestartOff}
            title={$authMessages.noRecoveryTitle}
            variant="dangerous"
          >
            {$authMessages.noRecoveryDesc}
          </Note>
          <Switch
            icon={mdiStickerCheckOutline}
            label={$authMessages.savedPromise}
            store={newPasswordSaved}
          />
          <Stack row="half-end">
            <Button
              disabled={!$newPasswordSaved}
              icon={mdiArrowRight}
              onclick={page.finishNewPassword}
              size="wide"
              variant={$newPasswordSaved ? 'main' : 'secondary'}
            >
              {$authMessages.continue}
            </Button>
          </Stack>
        </Stack>
      </Stack>
    {:else if $hasCloud}
      <Stack>
        <Output label={$t.userId} value={$userId} />
        {#if statusText}
          <Status label={$t.status}>{statusText}</Status>
        {/if}
        {#if $unsavedData}
          <Button
            color="dangerous"
            icon={mdiTrashCanOutline}
            onclick={() => {
              if (confirm($t.deleteWarning)) {
                signOut()
              }
            }}
            size="wide"
          >
            {$t.exitWaitSync}
          </Button>
        {:else}
          <Button
            icon={mdiLogout}
            onclick={signOut}
            size="wide"
            variant="secondary"
          >
            {$t.exit}
          </Button>
        {/if}
      </Stack>
      <Stack>
        <Title>{$t.passkeysTitle}</Title>
        {#if $passkeys.status === 'loading'}
          <Loader />
        {:else if $passkeys.value.length === 0}
          <p>{$t.noPasskeys}</p>
        {:else}
          <Links
            anchor="passkey"
            current={$opened}
            links={$passkeys.value.map(passkey => ({
              ...getPopupLink($router, 'passkey', passkey.id),
              hint: passkey.synced ? undefined : $t.deviceBound,
              id: passkey.id,
              item: passkey,
              mark: mdiChevronRight
            }))}
          >
            {#snippet item(passkey)}
              {passkey.name}
            {/snippet}
          </Links>
        {/if}
        {#if $suggestSecondPasskey}
          <Note
            icon={mdiCellphoneKey}
            title={$t.secondPasskeyTitle}
            variant="warning"
          >
            {$t.secondPasskeyDesc}
          </Note>
        {/if}
        {#if page.passkeySupport}
          <Button icon={mdiKeyPlus} onclick={page.addPasskey} size="wide">
            {$t.addPasskey}
          </Button>
        {/if}
        {#if !$passkeyOnly}
          <Stack align="center">
            <Button
              icon={mdiLockReset}
              onclick={page.generateNewPassword}
              size="pill"
            >
              {$t.generateNewPassword}
            </Button>
          </Stack>
        {/if}
      </Stack>
      {#if $passkeyOnly}
        <Stack>
          <Title>{$t.passwordTitle}</Title>
          <p>{$t.passkeyOnlyDesc}</p>
          <Button
            icon={mdiLockPlus}
            onclick={page.generateNewPassword}
            size="wide"
          >
            {$t.createPassword}
          </Button>
        </Stack>
      {/if}
      <Stack>
        <Title>
          {$t.sessionsTitle}
          {#snippet action()}
            {#if $sessionsOutdated && $sessions.status === 'ready'}
              <Loader align="end" label={statusText} />
            {/if}
          {/snippet}
        </Title>
        {#if $sessions.status === 'loading'}
          <Loader />
        {:else}
          <Links
            anchor="session"
            current={$opened}
            links={$sessions.value.map(session => ({
              ...getPopupLink($router, 'session', session.id),
              hint: status(session),
              id: session.id,
              item: session,
              mark: mdiChevronRight
            }))}
          >
            {#snippet item(session)}
              {session.name}
            {/snippet}
          </Links>
          {#if $sessions.value.some(i => !i.current)}
            <Button
              color="dangerous"
              icon={mdiLogout}
              onclick={page.deleteOtherSessions}
              size="wide"
            >
              {$t.signOutOthers}
            </Button>
          {/if}
        {/if}
      </Stack>
      <Stack>
        <Title>{$t.dangerousTitle}</Title>
        <Button
          color="dangerous"
          icon={mdiTrashCanOutline}
          loader={$deletingAccount}
          onclick={() => {
            if (confirm($t.deleteWarning)) {
              void page.deleteAccount()
            }
          }}
          size="wide"
        >
          {$t.deleteAccount}
        </Button>
      </Stack>
    {:else if $serverInfo?.signUpDisabled}
      <Card>
        <Stack>
          <Title>{$t.noCloudTitle}</Title>
          <p>{$t.noCloudDesc1}</p>
        </Stack>
      </Card>
      <Note icon={mdiShieldLockOutline} variant="good">
        {$authMessages.signUpDisabled}
      </Note>
    {:else if $isDemo}
      <DemoNote type="cloud" />
    {:else}
      {#if page.stagingServer}
        <Note icon={mdiCloudAlert} variant="warning">
          <Stack>
            {$t.stagingDesc}
            <Button
              href="https://slowreader.app/app"
              icon={mdiServer}
              size="wide"
              variant="secondary"
            >
              {$t.stableServer}
            </Button>
          </Stack>
        </Note>
      {/if}
      <Card>
        <Stack>
          <Title>{$t.noCloudTitle}</Title>
          <p>{$t.noCloudDesc1}</p>
          <p>{$t.noCloudDesc2}</p>
          <Button
            href={getURL('signUp')}
            icon={mdiAccountPlus}
            size="wide"
            variant="main"
          >
            {$t.createAccount}
          </Button>
        </Stack>
      </Card>
    {/if}
  </Stack>
</Page>
