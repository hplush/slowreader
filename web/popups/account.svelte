<script lang="ts">
  import {
    mdiAccount,
    mdiAccountAlert,
    mdiCellphoneLink,
    mdiLogin,
    mdiRefresh,
    mdiRss,
    mdiTrashCanOutline
  } from '@mdi/js'
  import {
    type AccountPopup,
    getPopupId,
    organizeMessages as organize,
    accountsMessages as t
  } from '@slowreader/core'

  import { getURL } from '../stores/url-router.ts'
  import Button from '../ui/button.svelte'
  import CategorySelect from '../ui/category-select.svelte'
  import ErrorText from '../ui/error-text.svelte'
  import Error from '../ui/error.svelte'
  import FeedAvatar from '../ui/feed-avatar.svelte'
  import Note from '../ui/note.svelte'
  import Output from '../ui/output.svelte'
  import Popup from '../ui/popup.svelte'
  import Radio from '../ui/radio.svelte'
  import Stack from '../ui/stack.svelte'
  import Switch from '../ui/switch.svelte'

  let { popup }: { popup: AccountPopup } = $props()
  let {
    account,
    categories,
    expired,
    needsDeviceSignIn,
    signInError,
    signingIn
  } = $derived(popup)
</script>

<Popup
  id={getPopupId(popup.name, popup.param)}
  buttons={[
    {
      color: 'dangerous',
      icon: mdiTrashCanOutline,
      id: 'delete',
      name: $t.deleteAccount,
      onclick() {
        if (confirm($t.deleteConfirm)) popup.remove()
      }
    }
  ]}
>
  {#if $account.value}
    {let row = $derived($account.value)}
    {let canUpdate = $derived(!$expired && !$needsDeviceSignIn)}
    <Stack gap="l">
      <Stack align="end" gap="s" row>
        <FeedAvatar avatar={row.avatar} icon={mdiAccount} round size="large" />
        <Output font="normal" label={$t.name} value={row.title} />
      </Stack>
      <Output label={$t.handle} value={row.handle} />
      <Stack row="if-fits">
        <Radio
          label={$t.feedsType}
          onchange={popup.changeReading}
          size="wide"
          value={row.reading}
          values={[
            ['slow', $organize.slow],
            ['fast', $organize.fast]
          ]}
        />
        <CategorySelect
          onchange={popup.changeCategory}
          value={row.categoryId}
          values={$categories}
        />
      </Stack>
      <Stack gap="s" row>
        <Button
          href={getURL({ params: { q: popup.feedsQuery }, route: 'allFeeds' })}
          icon={mdiRss}
          joined={canUpdate ? 'start' : undefined}
          size="wide"
        >
          {$organize.showFeeds}
        </Button>
        {#if canUpdate}
          <Button icon={mdiRefresh} joined="end" onclick={popup.updateFollows}>
            {$t.updateFollows}
          </Button>
        {/if}
      </Stack>
      <Switch label={$t.follow} note={$t.followNote} store={popup.follow} />
      {#if $expired}
        <Note icon={mdiAccountAlert} variant="warning">
          {$t.signInExpired}
          <Button
            icon={mdiLogin}
            loader={$signingIn}
            onclick={popup.signInAgain}
          >
            {$t.signInAgain}
          </Button>
          {#if $signInError}
            <Error><ErrorText error={$signInError} /></Error>
          {/if}
        </Note>
      {:else if $needsDeviceSignIn}
        <Note icon={mdiCellphoneLink} variant="neutral">
          {$t.deviceSignInNote}
          <Button icon={mdiLogin} onclick={popup.signInAgain}>
            {$t.signInOnDevice}
          </Button>
        </Note>
      {/if}
    </Stack>
  {/if}
</Popup>
