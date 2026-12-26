<script lang="ts">
  import { mdiRefresh, mdiRssOff, mdiStop } from '@mdi/js'
  import {
    addMessages,
    deadFeedsMessages,
    errorToMessage,
    extensionState,
    isRefreshing,
    layoutType,
    manyDeadFeeds,
    mediaCacheEnabled,
    mediaErrors,
    mediaProgress,
    mediaStatistics,
    pageNames,
    refreshErrors,
    refreshPosts,
    refreshProgress,
    refreshStatistics,
    refreshStatus,
    router,
    stoppableRefreshing,
    stopRefreshing,
    refreshMessages as t,
    wrapperState
  } from '@slowreader/core'

  import { extensionStore } from '../main/extension.ts'
  import { getPopupHash, getURL } from '../stores/url-router.ts'
  import Button from '../ui/button.svelte'
  import ErrorList from '../ui/error-list.svelte'
  import InstallExtension from '../ui/install-extension.svelte'
  import Label from '../ui/label.svelte'
  import Loader from '../ui/loader.svelte'
  import Note from '../ui/note.svelte'
  import PageIcon from '../ui/page-icon.svelte'
  import Popup from '../ui/popup.svelte'
  import ReadingNumbers from '../ui/reading-numbers.svelte'
  import Stack from '../ui/stack.svelte'
  import Title from '../ui/title.svelte'
</script>

<Popup id="refresh">
  {#snippet header()}
    {#if $stoppableRefreshing}
      <Button
        color="dangerous"
        icon={mdiStop}
        onclick={stopRefreshing}
        variant="toolbar"
      >
        {$t.stop}
      </Button>
    {:else}
      <Button
        disabled={$refreshStatus === 'other'}
        icon={mdiRefresh}
        onclick={() => refreshPosts()}
        variant="toolbar"
      >
        {$t.start}
      </Button>
    {/if}
  {/snippet}
  {#if $refreshStatus === 'other'}
    <Stack gap="s">
      <Label>{$t.other}</Label>
      <Loader size="wide" track="refresh-popup" />
    </Stack>
  {:else if $refreshStatistics.totalFeeds === 0 && !$isRefreshing}
    <Stack align="center" gap="xl">
      <PageIcon path={mdiRefresh} />
    </Stack>
  {:else}
    <Stack align="center" gap="xxl">
      <Stack gap="s">
        <Label>
          {#if !$isRefreshing}
            {$t.checked({
              all: $refreshStatistics.processedFeeds
            })}
          {:else if $refreshStatistics.initializing === 'sync'}
            {$t.initializingSync}
          {:else if $refreshStatistics.initializing === 'lock'}
            {$t.initializingLock}
          {:else if $refreshStatistics.initializing === 'follows'}
            {$t.initializingFollows}
          {:else if $refreshStatistics.initializing === 'feeds'}
            {$t.initializingFeeds}
          {:else}
            {$t.count({
              all: $refreshStatistics.totalFeeds,
              done: $refreshStatistics.processedFeeds
            })}
          {/if}
        </Label>
        <Loader
          size="wide"
          track="refresh-popup"
          value={$refreshStatistics.initializing ? undefined : $refreshProgress}
        />
      </Stack>
      <ReadingNumbers
        fast={$refreshStatistics.foundFast}
        note={$t.postsLoaded}
        slow={$refreshStatistics.foundSlow}
      />
      {#if $mediaCacheEnabled || $mediaStatistics.total > 0}
        <Stack gap="s">
          <Label>
            {#if $isRefreshing && $mediaStatistics.total === 0}
              {$t.mediaWaiting}
            {:else if $isRefreshing}
              {$t.media({
                all: $mediaStatistics.total,
                done: $mediaStatistics.done + $mediaStatistics.failed
              })}
            {:else}
              {$t.mediaDone({ done: $mediaStatistics.done })}
            {/if}
          </Label>
          <Loader
            size="wide"
            track="refresh-media"
            value={
              !$isRefreshing && $mediaStatistics.total === 0
                ? 1
                : $mediaProgress
            }
          />
        </Stack>
      {/if}
      {#if $manyDeadFeeds}
        <Note icon={mdiRssOff} variant="neutral">
          {$t.deadFeeds}
          <Button href={getURL('deadFeeds')} size="wide">
            {$deadFeedsMessages.title}
          </Button>
        </Note>
      {/if}
      {#if $refreshErrors.length > 0 || $mediaErrors.length > 0}
        <Stack>
          <Title>{$t.errors}</Title>
          {#if
            $extensionStore &&
            $refreshErrors.length + $mediaErrors.length > 1 &&
            !$extensionState &&
            !$wrapperState &&
            $layoutType !== 'mobile'
          }
            <InstallExtension text={$t.extension} />
          {/if}
          <ErrorList
            list={[
              ...$refreshErrors.map(item => {
                if ('account' in item) {
                  return {
                    errorText: errorToMessage(item.error),
                    title: `${$addMessages[`${item.account.service}Loader`]} ${item.account.handle}`,
                    url: getPopupHash($router, 'account', item.account.id)
                  }
                } else {
                  return {
                    errorText: errorToMessage(item.error),
                    feedId: item.feed.id,
                    title: item.feed.title,
                    url: getPopupHash($router, 'feed', item.feed.url)
                  }
                }
              }),
              ...$mediaErrors.map(item => {
                if (item.type === 'quota') {
                  return {
                    errorText: errorToMessage(item.error),
                    title: $pageNames.storage,
                    url: getURL('storage')
                  }
                } else {
                  return {
                    errorText: errorToMessage(item.error),
                    target: '_blank' as const,
                    title: item.url,
                    url: item.url
                  }
                }
              })
            ]}
          />
        </Stack>
      {/if}
    </Stack>
  {/if}
</Popup>
