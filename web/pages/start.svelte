<script lang="ts">
  import {
    mdiBinoculars,
    mdiCloud,
    mdiHome,
    mdiShieldLockOutline
  } from '@mdi/js'
  import {
    locale,
    type StartPage,
    authMessages as t,
    wrapperState
  } from '@slowreader/core'

  import { getURL } from '../stores/url-router.ts'
  import Button from '../ui/button.svelte'
  import Card from '../ui/card.svelte'
  import ChangeServer from '../ui/change-server.svelte'
  import HomeButton from '../ui/home-button.svelte'
  import Note from '../ui/note.svelte'
  import SignInForm from '../ui/sign-in-form.svelte'
  import Stack from '../ui/stack.svelte'
  import TwoOptionsPage from '../ui/two-options-page.svelte'
  import { isIos } from '../wrapper/ios.ts'

  let { page }: { page: StartPage } = $props()
  let { serverInfo } = $derived(page)
</script>

<HomeButton />

<TwoOptionsPage align="center" title={$t.startTitle}>
  {#snippet one()}
    <Stack align="stretch">
      <Card>
        <SignInForm {page} submit={$t.oldUser} />
      </Card>
      {#if $wrapperState && !$isIos}
        <ChangeServer />
      {/if}
    </Stack>
  {/snippet}
  {#snippet two()}
    <Card variant="transparent">
      {#if $serverInfo?.signUpDisabled}
        <Note icon={mdiShieldLockOutline} variant="good">
          {$t.signUpDisabled}
        </Note>
      {:else}
        <Stack gap="l">
          <Stack gap="s">
            <p>{$t.localDescription1}</p>
            <p>{$t.localDescription2}</p>
            <Button
              href={`/copy-demo-db?locale=${$locale}`}
              icon={mdiBinoculars}
              rel="external"
              size="wide"
              variant="secondary"
            >
              {$t.demo}
            </Button>
          </Stack>
          <Stack align="center">
            <Stack align="center" gap="s">
              {$t.createEmpty}
              <Stack gap="s" row>
                <Button
                  icon={mdiHome}
                  joined="start"
                  onclick={page.startLocal}
                  size="wide"
                  variant="secondary"
                >
                  {$t.startLocal}
                </Button>
                <Button
                  href={getURL('signUp')}
                  icon={mdiCloud}
                  joined="end"
                  size="wide"
                  variant="secondary"
                >
                  {$t.createAccount}
                </Button>
              </Stack>
            </Stack>
          </Stack>
        </Stack>
      {/if}
    </Card>
  {/snippet}
</TwoOptionsPage>
