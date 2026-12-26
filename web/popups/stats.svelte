<script lang="ts">
  import {
    mdiAlertCircleOutline,
    mdiChevronDown,
    mdiCursorDefaultClick,
    mdiCursorDefaultClickOutline,
    mdiThumbDown,
    mdiThumbDownOutline,
    mdiThumbUp,
    mdiThumbUpOutline,
    mdiTrashCanOutline
  } from '@mdi/js'
  import {
    errorToMessage,
    getPopupId,
    router,
    type StatsPopup,
    organizeMessages as t,
    toPreviewPost
  } from '@slowreader/core'

  import { autoplayOnlyInside } from '../lib/media.ts'
  import { getPopupHash } from '../stores/url-router.ts'
  import Button from '../ui/button.svelte'
  import FeedInfo from '../ui/feed-info.svelte'
  import FeedStats from '../ui/feed-stats.svelte'
  import Feed from '../ui/feed/index.svelte'
  import Loader from '../ui/loader.svelte'
  import Note from '../ui/note.svelte'
  import Popup from '../ui/popup.svelte'
  import PostReactions from '../ui/post/reactions.svelte'
  import Stack from '../ui/stack.svelte'
  import Tabs from '../ui/tabs.svelte'

  let { popup }: { popup: StatsPopup } = $props()

  let {
    dislikedPosts,
    feed,
    likedPosts,
    openedPosts,
    reactions,
    resetting,
    stats,
    userPostUrl
  } = $derived(popup)

  let list = $state<'disliked' | 'liked' | 'opened'>('liked')
  // Posts are loaded from the service only when user opens their tab
  let cards = $derived.by(() => {
    if (list === 'liked') return $likedPosts
    if (list === 'disliked') return $dislikedPosts
    return $openedPosts
  })
  let links = $derived($reactions.filter(i => i.type === list))
</script>

<Popup id={getPopupId(popup.name, popup.param)} {@attach autoplayOnlyInside}>
  {#snippet header(iconsOnly)}
    <Button
      color="dangerous"
      icon={mdiTrashCanOutline}
      loader={$resetting}
      onclick={() => {
        if (confirm($t.resetStatsConfirm)) popup.reset()
      }}
      size={iconsOnly ? 'icon' : undefined}
      variant="toolbar"
    >
      {$t.resetStats}
    </Button>
  {/snippet}
  <Stack gap="l">
    <FeedInfo
      avatar={$feed.avatar}
      controls={getPopupId('feed', $feed.url)}
      feedId={$feed.id}
      href={getPopupHash($router, 'feed', $feed.url)}
      loader={$feed.loader}
      title={$feed.title}
      url={$feed.url}
    />
    {#if $stats}
      <FeedStats stats={$stats} variant="legend" />
    {/if}
    <Tabs
      label={$t.postsList}
      onchange={value => {
        list = value
      }}
      value={list}
      values={[
        ['liked', $t.likedPosts, mdiThumbUp],
        ['opened', $t.openedPosts, mdiCursorDefaultClick],
        ['disliked', $t.dislikedPosts, mdiThumbDown]
      ]}
    >
      <Stack gap="s">
        {#if cards && $cards}
          {#if $cards.list.length > 0}
            <Feed
              feedUrl={$feed.url}
              highlight={false}
              posts={$cards.list.map(i => toPreviewPost(i, $feed.loader))}
              userPostUrl={$userPostUrl}
            />
          {/if}
          {#if $cards.isLoading && $cards.list.length === 0}
            <Loader track="stats-popup-posts" />
          {:else}
            {#if $cards.error && !$cards.isLoading}
              <Note icon={mdiAlertCircleOutline} variant="dangerous">
                {errorToMessage($cards.error)}
              </Note>
            {/if}
            {#if $cards.hasNext}
              <Button
                icon={mdiChevronDown}
                loader={$cards.isLoading}
                onclick={cards.next}
                size="wide"
              >
                {$t.morePosts}
              </Button>
            {/if}
          {/if}
        {/if}
        {#if !cards || links.length > 0}
          {#if list === 'liked'}
            <PostReactions
              empty={$t.noLikedPosts}
              icon={mdiThumbUpOutline}
              list={links}
            />
          {:else if list === 'opened'}
            <PostReactions
              empty={$t.noOpenedPosts}
              icon={mdiCursorDefaultClickOutline}
              list={links}
            />
          {:else}
            <PostReactions
              empty={$t.noDislikedPosts}
              icon={mdiThumbDownOutline}
              list={links}
            />
          {/if}
        {/if}
      </Stack>
    </Tabs>
  </Stack>
</Popup>
