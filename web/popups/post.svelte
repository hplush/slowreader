<script lang="ts">
  import {
    mdiArrowDownBoldBoxOutline,
    mdiBookmarkCheck,
    mdiBookmarkPlusOutline,
    mdiCircleOutline,
    mdiCursorDefaultClick,
    mdiEyeCheck,
    mdiEyeCheckOutline,
    mdiOpenInNew,
    mdiShareVariantOutline,
    mdiThumbDown,
    mdiThumbUp,
    mdiTrashCanOutline
  } from '@mdi/js'
  import {
    getPopupId,
    hasPersonAvatar,
    humanizeUrl,
    laterMessages,
    layoutType,
    type PostPopup,
    router,
    setPostReaction,
    postMessages as t,
    trackInterest,
    viewOf
  } from '@slowreader/core'
  import { onMount } from 'svelte'

  import { autoplayOnlyInside } from '../lib/media.ts'
  import { trackPostLinks } from '../lib/post-links.ts'
  import { canShare, shareUrl } from '../lib/share.ts'
  import { onNextVisibility } from '../lib/visitibility.ts'
  import { getPopupHash } from '../stores/url-router.ts'
  import Announce from '../ui/announce.svelte'
  import Button from '../ui/button.svelte'
  import Error from '../ui/error.svelte'
  import FeedLink from '../ui/feed-link.svelte'
  import Popup from '../ui/popup.svelte'
  import PostCoach from '../ui/post/coach.svelte'
  import Post from '../ui/post/index.svelte'
  import PostLikes from '../ui/post/likes.svelte'
  import PostShare from '../ui/post/share.svelte'
  import PostThreadPart from '../ui/post/thread-part.svelte'
  import Radio from '../ui/radio.svelte'
  import SmallLink from '../ui/small-link.svelte'
  import Stack from '../ui/stack.svelte'
  import Switch from '../ui/switch.svelte'
  import Toggle from '../ui/toggle.svelte'
  import { playHaptic } from '../wrapper/index.ts'

  let { popup }: { popup: PostPopup } = $props()

  let {
    extractStatus,
    feed,
    later,
    laterLocked,
    laterSaving,
    page,
    post,
    publishedAt,
    reacted,
    reaction,
    read,
    removing,
    thread,
    userPostUrl,
    viewerSource
  } = $derived(popup)

  let readControl = $derived(
    read &&
      viewOf(
        read,
        value => value,
        value => {
          playHaptic(value ? 'read' : 'unread')
          read.set(value)
        }
      )
  )

  let url = $derived($userPostUrl($post))
  let openLink: HTMLElement | undefined

  async function extract(event: MouseEvent): Promise<void> {
    let focused = document.activeElement === event.currentTarget
    if ((await popup.extract()) && focused) {
      openLink?.focus({ preventScroll: true })
    }
  }

  let extractAnnounce = $derived.by(() => {
    if ($extractStatus?.status === 'done') return $t.extracted
    if ($extractStatus?.status === 'failed') return $extractStatus.error
    return ''
  })
  // Post in Read later keeps its feed in the author
  let dateInByline = $derived(
    !!$post.repostedBy || (!!$post.later && !!$post.author)
  )
  let deletable = $derived(!!$post.later && $laterLocked)
  let coach = $derived(
    popup.loader === 'coach' && 'reading' in $post ? $post : undefined
  )
  let alreadyLiked = $derived(
    { dislike: false, like: true, none: undefined, open: undefined }[$reaction]
  )

  onMount(() => {
    if (popup.read) onNextVisibility(popup.seen)
  })
</script>

{#snippet share()}
  {#if $canShare && url}
    <Button
      icon={mdiShareVariantOutline}
      joined="end"
      onclick={() => {
        if (reacted) trackInterest(reacted, 'share')
        shareUrl(url)
      }}
      variant={popup.whole ? undefined : 'attention'}
    >
      {$t.shareMedia}
    </Button>
  {/if}
{/snippet}

{#snippet date()}
  <SmallLink href={url} target="_blank">
    {$publishedAt}
  </SmallLink>
{/snippet}

<Popup
  id={getPopupId(popup.name, popup.param)}
  {@attach autoplayOnlyInside}
  {@attach trackPostLinks(reacted)}
>
  {#snippet header()}
    {#if reacted}
      <PostLikes
        liked={alreadyLiked}
        onreact={liked => {
          popup.readOnDislike(liked === false)
        }}
        post={reacted}
        variant="toolbar"
      />
    {/if}
    {#if readControl && !$post.later}
      <Toggle
        icon={$read ? mdiEyeCheck : mdiEyeCheckOutline}
        label={$read ? $t.unread : $t.read}
        size="icon"
        store={readControl}
        variant="toolbar"
      />
    {/if}
    {#if !coach}
      <Toggle
        color={$later ? 'accent' : undefined}
        disabled={$laterLocked}
        icon={$later ? mdiBookmarkCheck : mdiBookmarkPlusOutline}
        label={$later ? $laterMessages.saved : $laterMessages.save}
        loader={$laterSaving}
        size="icon"
        store={later}
        variant="toolbar"
      />
    {/if}
    {#if url}
      <Stack gap="none" row width="auto">
        <PostShare joined="start" post={reacted} {url} variant="toolbar" />
        <Button
          href={url}
          icon={mdiOpenInNew}
          joined="end"
          size="icon"
          target="_blank"
          variant="toolbar"
        >
          {$t.url}
        </Button>
      </Stack>
    {/if}
  {/snippet}
  <Stack>
    {#if !dateInByline}
      <Stack justify="space-between" row width="stretch">
        {#if feed}
          <FeedLink
            avatar={$feed!.avatar}
            avatarRound={hasPersonAvatar($feed!.loader)}
            avatarSize="medium"
            feedId={$feed!.id}
            handle={coach ? undefined : humanizeUrl($feed!.url, $feed!.loader)}
            href={getPopupHash($router, 'feed', $feed!.url)}
            title={$feed!.title}
            variant="secondary"
          />
        {:else if $page}
          <FeedLink
            avatar={$page.avatar ?? null}
            avatarRound={false}
            avatarSize="medium"
            handle={$page.url ? humanizeUrl($page.url, undefined) : undefined}
            title={$page.title}
            variant="secondary"
          />
        {:else}
          <div></div>
        {/if}
        {@render date()}
      </Stack>
    {/if}
    <Stack gap="xxl">
      <Stack gap="s">
        {#if coach}
          <PostCoach post={coach} title={coach.title ?? undefined} />
        {:else}
          <Post
            aside={dateInByline ? date : undefined}
            loader={popup.loader}
            post={$post}
            protect={
              (feed && $feed!.protected) ||
              ('protected' in $post && $post.protected)
            }
            {reacted}
            repostHref={feed && getPopupHash($router, 'feed', $feed!.url)}
            userPostUrl={$userPostUrl}
            viewerSource={$viewerSource}
          />
        {/if}
        {#each $thread as part (part.id)}
          <PostThreadPart
            afterFirst={part.afterFirstText}
            loader={popup.loader}
            post={part}
            publishedAt={part.publishedAtText}
            userPostUrl={$userPostUrl}
          />
        {/each}
      </Stack>
      <Stack gap="l">
        {#if url}
          <Stack align="center" gap="m">
            {#if popup.whole}
              <Stack gap="none" row>
                <Button
                  href={url}
                  icon={mdiOpenInNew}
                  joined={$canShare ? 'start' : undefined}
                  size="wide"
                  target="_blank"
                >
                  {$t.openInApp}
                </Button>
                {@render share()}
              </Stack>
            {:else if
              $extractStatus &&
              $extractStatus.status !== 'done' &&
              (!$canShare || $layoutType === 'desktop')
            }
              <Stack gap="xs" row>
                <Button
                  {@attach link => {
                    openLink = link
                  }}
                  href={url}
                  icon={mdiOpenInNew}
                  joined="start"
                  size="wide"
                  target="_blank"
                  variant="attention"
                >
                  {$t.url}
                </Button>
                <Button
                  icon={mdiArrowDownBoldBoxOutline}
                  joined={$canShare ? 'middle' : 'end'}
                  loader={$extractStatus.status === 'downloading'}
                  onclick={extract}
                  variant="attention"
                >
                  {$t.extract}
                </Button>
                {@render share()}
              </Stack>
            {:else}
              <Stack gap="xs" row>
                <Button
                  {@attach link => {
                    openLink = link
                  }}
                  href={url}
                  icon={mdiOpenInNew}
                  joined={$canShare ? 'start' : undefined}
                  size="wide"
                  target="_blank"
                  variant="attention"
                >
                  {$t.url}
                </Button>
                {@render share()}
              </Stack>
              {#if $extractStatus && $extractStatus.status !== 'done'}
                <Button
                  icon={mdiArrowDownBoldBoxOutline}
                  loader={$extractStatus.status === 'downloading'}
                  onclick={extract}
                  size="wide"
                  variant="secondary"
                >
                  {$t.extractPill}
                </Button>
              {/if}
            {/if}
            {#if $extractStatus?.status === 'failed'}
              <Error>{$extractStatus.error}</Error>
            {/if}
            <Announce text={extractAnnounce} />
          </Stack>
        {/if}
        {#if reacted || !deletable}
          <Stack>
            {#if reacted}
              <Radio
                label={$t.reaction}
                onchange={value => {
                  setPostReaction(reacted, value)
                  popup.readOnDislike(value === 'dislike')
                }}
                size="wide"
                value={$reaction}
                values={[
                  ['like', $t.like, mdiThumbUp],
                  ['open', $t.openReaction, mdiCursorDefaultClick],
                  ['none', $t.noReaction, mdiCircleOutline],
                  ['dislike', $t.dislike, mdiThumbDown]
                ]}
              />
            {/if}
            {#if !deletable && !coach}
              <Switch
                disabled={$laterLocked}
                icon={mdiBookmarkPlusOutline}
                label={$laterMessages.save}
                store={later}
              />
            {/if}
            {#if readControl && !$post.later}
              <Switch
                icon={mdiEyeCheckOutline}
                label={$t.readCheckbox}
                store={readControl}
              />
            {/if}
          </Stack>
        {/if}
        {#if deletable}
          <Stack align="center">
            <Button
              color="dangerous"
              icon={mdiTrashCanOutline}
              loader={$removing}
              onclick={popup.remove}
              size="pill"
            >
              {$laterMessages.delete}
            </Button>
          </Stack>
        {/if}
      </Stack>
    </Stack>
  </Stack>
</Popup>
