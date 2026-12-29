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
    commonMessages,
    errorToMessage,
    getPopupId,
    getPostTitle,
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

  import { HOTKEYS } from '../lib/hotkeys.ts'
  import { autoplayOnlyInside } from '../lib/media.ts'
  import { photoHotkey } from '../lib/photo-hotkey.ts'
  import {
    createShareButton,
    getLikeButtons,
    getReactionText
  } from '../lib/post-buttons.ts'
  import { trackPostLinks } from '../lib/post-links.ts'
  import { canShare, shareUrl } from '../lib/share.ts'
  import { onNextVisibility } from '../lib/visitibility.ts'
  import { getPopupLink } from '../stores/url-router.ts'
  import Announce from '../ui/announce.svelte'
  import Button from '../ui/button.svelte'
  import Error from '../ui/error.svelte'
  import FeedLink from '../ui/feed-link.svelte'
  import Popup from '../ui/popup.svelte'
  import PostCoach from '../ui/post/coach.svelte'
  import Post from '../ui/post/index.svelte'
  import PostPhotoHint from '../ui/post/photo-hint.svelte'
  import PostThreadPart from '../ui/post/thread-part.svelte'
  import Radio from '../ui/radio.svelte'
  import SmallLink from '../ui/small-link.svelte'
  import Stack from '../ui/stack.svelte'
  import Switch from '../ui/switch.svelte'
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

  let url = $derived($userPostUrl($post))
  let openLink: HTMLElement | undefined
  let announce = $state('')
  let photo = $state.raw<HTMLElement>()
  let openPhotoByKey = photoHotkey(next => {
    photo = next
  })

  async function extract(event: MouseEvent): Promise<void> {
    let focused = document.activeElement === event.currentTarget
    if ((await popup.extract()) && focused) {
      openLink?.focus({ preventScroll: true })
    }
  }

  let extractError = $derived(
    errorToMessage(
      $extractStatus?.status === 'failed' ? $extractStatus.error : undefined
    )
  )
  let extractAnnounce = $derived.by(() => {
    if ($extractStatus?.status === 'done') return $t.extracted
    if ($extractStatus?.status === 'failed') return $extractError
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
  let savable = $derived(!coach && !$post.expiresAt)
  let alreadyLiked = $derived(
    { dislike: false, like: true, none: undefined, open: undefined }[$reaction]
  )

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

  let { copied, share: shareButton } = createShareButton(
    () => reacted,
    () => url!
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
  buttons={[
    reacted &&
      getLikeButtons($t, reacted, alreadyLiked, liked => {
        announce = getReactionText($t, liked)
        popup.readOnDislike(liked === false)
      }),
    readControl &&
      !$post.later && {
        hideFirst: true,
        hotkey: HOTKEYS.read,
        icon: $read ? mdiEyeCheck : mdiEyeCheckOutline,
        iconOnly: true,
        id: 'read',
        name: $read ? $t.unread : $t.read,
        onclick() {
          announce = $read ? $t.markedUnread : $t.markedRead
          readControl.set(!$read)
        },
        pressed: $read
      },
    savable && {
      color: $later ? 'accent' : undefined,
      disabled: $laterLocked,
      hotkey: HOTKEYS.later,
      icon: $later ? mdiBookmarkCheck : mdiBookmarkPlusOutline,
      iconOnly: true,
      id: 'later',
      loader: $laterSaving,
      name: $later ? $laterMessages.saved : $laterMessages.save,
      onclick() {
        announce = $later ? $laterMessages.removed : $laterMessages.saved
        later.set(!$later)
      },
      pressed: $later
    },
    url && [
      $shareButton,
      {
        hotkey: HOTKEYS.open,
        href: url,
        icon: mdiOpenInNew,
        iconOnly: true,
        id: 'open',
        name: $t.url
      }
    ]
  ]}
  label={getPostTitle($post)}
  scrollable
  {@attach autoplayOnlyInside}
  {@attach openPhotoByKey}
  {@attach trackPostLinks(reacted)}
>
  <Announce text={$copied ? $commonMessages.copied : announce} />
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
            {...getPopupLink($router, 'feed', $feed!.url)}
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
            repostLink={feed && getPopupLink($router, 'feed', $feed!.url)}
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
              <Error>{$extractError}</Error>
            {/if}
            <Announce text={extractAnnounce} />
          </Stack>
        {/if}
        {#if
          reacted || (readControl && !$post.later) || (savable && !deletable)
        }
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
            {#if savable && !deletable}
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
  <PostPhotoHint {photo} />
</Popup>
