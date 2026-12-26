<script lang="ts">
  import {
    mdiAccount,
    mdiAlertCircleOutline,
    mdiCancel,
    mdiChevronDown,
    mdiFilterPlusOutline,
    mdiFire,
    mdiFood,
    mdiLightbulbOnOutline,
    mdiOpenInNew,
    mdiPlusCircleOutline,
    mdiRssOff,
    mdiSleep,
    mdiTrashCanOutline,
    mdiTune
  } from '@mdi/js'
  import {
    type CoachFeedPopup,
    coachMessages,
    deadFeedsMessages,
    errorToMessage,
    type FeedPopup,
    filtersMessages,
    getPopupId,
    type PostsListValue,
    router,
    suggestionsMessages,
    organizeMessages as t
  } from '@slowreader/core'

  import { autoplayOnlyInside } from '../lib/media.ts'
  import { getPopupHash } from '../stores/url-router.ts'
  import Button from '../ui/button.svelte'
  import CategorySelect from '../ui/category-select.svelte'
  import FeedInfo from '../ui/feed-info.svelte'
  import FeedStats from '../ui/feed-stats.svelte'
  import Feed from '../ui/feed/index.svelte'
  import Input from '../ui/input.svelte'
  import Label from '../ui/label.svelte'
  import Loader from '../ui/loader.svelte'
  import Note from '../ui/note.svelte'
  import Popup from '../ui/popup.svelte'
  import Radio from '../ui/radio.svelte'
  import Stack from '../ui/stack.svelte'
  import Switch from '../ui/switch.svelte'

  let { popup }: { popup: CoachFeedPopup | FeedPopup } = $props()

  let { categories, feed, reading } = $derived(popup)
  let {
    accountError,
    activity,
    adding,
    advice,
    avatar,
    deleting,
    likes,
    owner,
    posts,
    previews,
    site,
    stats,
    userPostUrl
  } = $derived(popup.coach ? ({} as Partial<FeedPopup>) : popup)

  function unfollow(): void {
    if (popup.coach) return
    if (
      confirm(
        popup.finalUnfollow && $owner ? $t.deleteFinalConform : $t.deleteConform
      )
    ) {
      void popup.remove()
    }
  }
</script>

{#snippet loading(value: PostsListValue, next: () => void)}
  {#if value.isLoading && value.list.length === 0}
    <Loader delayed track="feed-popup-posts" />
  {:else}
    {#if value.error && !value.isLoading}
      <Note icon={mdiAlertCircleOutline} variant="dangerous">
        {errorToMessage(value.error)}
      </Note>
    {/if}
    {#if value.hasNext}
      <Button
        icon={mdiChevronDown}
        loader={value.isLoading}
        onclick={next}
        size="wide"
      >
        {$t.morePosts}
      </Button>
    {/if}
  {/if}
{/snippet}

{#snippet recent(usual: FeedPopup)}
  <Stack gap="s">
    {#if $previews!.length > 0}
      <Feed
        feedUrl={usual.param}
        highlight={false}
        likes={$likes!}
        posts={$previews!}
        userPostUrl={$userPostUrl!}
      />
    {/if}
    {@render loading($posts!, usual.posts.next)}
  </Stack>
{/snippet}

<Popup
  id={getPopupId(popup.name, popup.param)}
  {@attach autoplayOnlyInside}
  reading={$feed ? $reading : undefined}
>
  {#snippet header(iconsOnly)}
    {#if !popup.coach}
      {#if $feed}
        <Button
          anchor="feed-settings"
          aria-controls={getPopupId('feedSettings', $feed.id)}
          aria-haspopup="dialog"
          href={getPopupHash($router, 'feedSettings', $feed.id)}
          icon={mdiTune}
          size={iconsOnly ? 'icon' : undefined}
          variant="toolbar"
        >
          {$t.settings}
        </Button>
        <Button
          color="dangerous"
          icon={mdiTrashCanOutline}
          loader={$deleting}
          onclick={unfollow}
          variant="toolbar"
        >
          {$t.unfollow}
        </Button>
      {:else}
        <Button
          anchor="add-feed"
          icon={mdiPlusCircleOutline}
          loader={$adding}
          onclick={popup.add}
          variant="toolbar-main"
        >
          {$t.follow}
        </Button>
      {/if}
      {#if $site}
        <Button
          href={$site}
          icon={mdiOpenInNew}
          size="icon"
          target="_blank"
          variant="toolbar"
        >
          {$t.openWebsite}
        </Button>
      {/if}
    {/if}
  {/snippet}
  <Stack gap={popup.coach ? 'l' : 'm'}>
    {#if popup.coach}
      <Input
        label={$t.title}
        onchange={title => {
          void popup.rename(title)
        }}
        placeholder={$feed!.originTitle ?? undefined}
        value={$feed!.title}
      />
    {:else if $feed}
      <FeedInfo
        avatar={$avatar ?? $feed.avatar}
        controls={getPopupId('feedSettings', $feed.id)}
        edit={$t.settings}
        feedId={$feed.id}
        href={getPopupHash($router, 'feedSettings', $feed.id)}
        loader={popup.loader}
        title={$feed.title}
        url={popup.param}
      />
    {:else}
      <FeedInfo
        avatar={$avatar}
        loader={popup.loader}
        title={popup.title}
        url={popup.param}
      />
    {/if}
    {#if $accountError}
      <Note icon={mdiAlertCircleOutline} variant="dangerous">
        {$accountError}
      </Note>
    {/if}
    {#if $advice && $feed && !popup.coach}
      <Note icon={mdiLightbulbOnOutline} variant="warning">
        {$suggestionsMessages[`${$advice}Note`]}
        <Stack gap="s" row wrap>
          {#if $advice === 'unfollow'}
            <Button
              color="dangerous"
              icon={mdiTrashCanOutline}
              loader={$deleting}
              onclick={unfollow}
            >
              {$t.unfollow}
            </Button>
          {:else if $advice === 'filter'}
            <Button
              aria-controls={getPopupId('filter', `new:feed:${$feed.id}`)}
              aria-haspopup="dialog"
              href={getPopupHash($router, 'filter', `new:feed:${$feed.id}`)}
              icon={mdiFilterPlusOutline}
            >
              {$filtersMessages.add}
            </Button>
          {:else}
            <Button
              icon={$advice === 'toUseful' ? mdiFire : mdiFood}
              onclick={popup.move}
            >
              {$suggestionsMessages.move}
            </Button>
          {/if}
          <Button icon={mdiCancel} onclick={popup.keep} variant="plain">
            {$suggestionsMessages.keep}
          </Button>
        </Stack>
      </Note>
    {/if}
    {#if $feed}
      {#snippet typeRadio(
        values: ['account' | 'fast' | 'slow', string, string][]
      )}
        <Radio
          label={$t.type}
          onchange={value => {
            popup.change({ reading: value === 'account' ? null : value })
          }}
          size="wide"
          value={$feed?.reading ?? ($owner ? 'account' : 'fast')}
          {values}
        />
      {/snippet}
      {#if $owner}
        {@render typeRadio([
          ['account', $t.accountReading, mdiAccount],
          ['slow', $t.slow, mdiFire],
          ['fast', $t.fast, mdiFood]
        ])}
        <CategorySelect
          onchange={categoryId => {
            popup.change({ categoryId: categoryId || null })
          }}
          value={$feed.categoryId ?? ''}
          values={[['', $t.sameAsAccount], ...$categories]}
        />
      {:else}
        <Stack row="if-fits">
          {@render typeRadio([
            ['slow', $t.slow, mdiFire],
            ['fast', $t.fast, mdiFood]
          ])}
          <CategorySelect
            onchange={categoryId => {
              popup.change({ categoryId })
            }}
            value={$feed.categoryId ?? ''}
            values={$categories}
          />
        </Stack>
      {/if}
    {/if}
    {#if popup.coach}
      <Stack gap="xs">
        <Label tag="h2">{$coachMessages.messages}</Label>
        <Switch
          icon={mdiLightbulbOnOutline}
          label={$suggestionsMessages.title}
          store={popup.suggestions}
        />
        <Switch
          icon={mdiRssOff}
          label={$deadFeedsMessages.title}
          store={popup.deadFeeds}
        />
      </Stack>
    {:else if $feed}
      {#if $stats}
        <FeedStats
          activity={$activity}
          controls={getPopupId('stats', $feed.id)}
          href={getPopupHash($router, 'stats', $feed.id)}
          simplified
          stats={$stats}
          variant="legend"
        />
      {/if}
      {@render recent(popup)}
    {:else}
      <Stack gap="xs">
        {#if $activity}
          <Label
            dangerous={$activity.silence === 'twoYears'}
            hint={$activity.hint}
            icon={$activity.silence ? mdiSleep : undefined}
            tag="div"
            warning={$activity.warning}
          />
        {/if}
        {@render recent(popup)}
      </Stack>
    {/if}
  </Stack>
</Popup>
