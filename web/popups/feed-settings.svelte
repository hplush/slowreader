<script lang="ts">
  import {
    mdiAlertCircleOutline,
    mdiFormatListChecks,
    mdiHandHeartOutline,
    mdiPageLayoutHeaderFooter,
    mdiTextBoxOutline
  } from '@mdi/js'
  import {
    addMessages as add,
    type FeedSettingsPopup,
    getPopupId,
    isAccountService,
    router,
    organizeMessages as t
  } from '@slowreader/core'

  import { getPopupLink } from '../stores/url-router.ts'
  import Announce from '../ui/announce.svelte'
  import ErrorText from '../ui/error-text.svelte'
  import FeedInfo from '../ui/feed-info.svelte'
  import FilterList from '../ui/filter-list.svelte'
  import Input from '../ui/input.svelte'
  import Note from '../ui/note.svelte'
  import Popup from '../ui/popup.svelte'
  import Radio from '../ui/radio.svelte'
  import Select from '../ui/select.svelte'
  import SpaceLoader from '../ui/space-loader.svelte'
  import Stack from '../ui/stack.svelte'
  import Switch from '../ui/switch.svelte'

  let { popup }: { popup: FeedSettingsPopup } = $props()

  let {
    accountError,
    extract,
    extractProgress,
    extractStatus,
    feed,
    filters,
    reader
  } = $derived(popup)

  let extractAnnounce = $derived.by(() => {
    if ($extractStatus === 'checking') return $t.extractChecking
    if ($extractStatus === 'downloading') return $t.extractDownloading
    if ($extractStatus === 'blocked') return $t.extractBlocked
    if ($extractStatus === 'enabled') return $t.extractDonate
    return ''
  })
</script>

<Popup id={getPopupId(popup.name, popup.param)}>
  <Stack gap="l">
    <FeedInfo
      avatar={$feed.avatar}
      feedId={$feed.id}
      {...getPopupLink($router, 'feed', $feed.url)}
      loader={$feed.loader}
      title={$feed.title}
      url={$feed.url}
    />
    <Input
      label={$t.title}
      onchange={title => {
        popup.rename(title)
      }}
      placeholder={$feed.originTitle ?? undefined}
      value={$feed.title}
    />
    <Stack row="half-if-fits">
      <Radio
        anchor="reader"
        label={$t.view}
        onchange={popup.changeReader}
        size="wide"
        value={$reader}
        values={[
          ['list', $t.viewList, mdiFormatListChecks],
          ['feed', $t.viewFeed, mdiPageLayoutHeaderFooter]
        ]}
      />
      {#if isAccountService($feed.loader)}
        <Select
          label={$t.account({ service: $add[`${$feed.loader}Loader`] })}
          onchange={accountId => {
            popup.changeAccount(accountId || undefined)
          }}
          value={$feed.accountId ?? ''}
          values={[
            ...(popup.noAnonymous
              ? []
              : [['', $t.anonymous] as [string, string]]),
            ...popup.accounts.map(i => [i.id, i.handle] as [string, string])
          ]}
        />
      {/if}
    </Stack>
    {#if $accountError}
      <Note icon={mdiAlertCircleOutline} variant="dangerous">
        <ErrorText error={$accountError} />
      </Note>
    {/if}
    {#if popup.canExtract}
      <Stack gap="xs">
        <Switch icon={mdiTextBoxOutline} label={$t.extract} store={extract} />
        {#if $extractStatus === 'checking'}
          <SpaceLoader label={$t.extractChecking} track="robots-check">
            <Note icon={mdiHandHeartOutline} variant="warning">
              {$t.extractDonate}
            </Note>
          </SpaceLoader>
        {:else if $extractStatus === 'downloading'}
          <SpaceLoader
            label={$t.extractDownloading}
            track="extract-unread"
            value={$extractProgress}
          >
            <Note icon={mdiHandHeartOutline} variant="warning">
              {$t.extractDonate}
            </Note>
          </SpaceLoader>
        {:else if $extractStatus === 'blocked'}
          <Note icon={mdiAlertCircleOutline} variant="dangerous">
            {$t.extractBlocked}
          </Note>
        {:else if $extractStatus === 'enabled'}
          <Note icon={mdiHandHeartOutline} variant="warning">
            {$t.extractDonate}
          </Note>
        {/if}
        <Announce text={extractAnnounce} />
      </Stack>
    {/if}
    {#if popup.canFilter}
      <FilterList
        id={`${$feed.id}-filters`}
        filters={$filters}
        newFilter={popup.newFilter}
      />
    {/if}
  </Stack>
</Popup>
