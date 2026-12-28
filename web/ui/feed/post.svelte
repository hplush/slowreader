<script lang="ts">
  import {
    mdiBookmarkCheck,
    mdiBookmarkPlusOutline,
    mdiCashLock,
    mdiChevronRight,
    mdiEyeCheck,
    mdiEyeCheckOutline,
    mdiOpenInNew,
    mdiPuzzleOutline
  } from '@mdi/js'
  import {
    changeRead,
    disableHotkeyHints,
    type FeedAuthor,
    formatPublishedDay,
    getMediaOutsideText,
    getPostIntro,
    getPostPopupParam,
    getPostPopupParamStore,
    getReadOnDislike,
    getViewerItems,
    hasPhotos,
    i18nFormat,
    isOpenedPost,
    laterMessages,
    likedPosts,
    moveToLaterById,
    openedPost,
    postMessages,
    type PreviewPost,
    type ReaderPost,
    returnFromLaterById,
    router,
    feedsMessages as t,
    type UserPostUrl
  } from '@slowreader/core'
  import type { Snippet } from 'svelte'
  import type { Attachment } from 'svelte/attachments'
  import { on } from 'svelte/events'

  import { HOTKEYS } from '../../lib/hotkeys.ts'
  import { autoplayInFocus } from '../../lib/media.ts'
  import { photoHotkey } from '../../lib/photo-hotkey.ts'
  import { getReactionText } from '../../lib/post-buttons.ts'
  import { trackPostLinks } from '../../lib/post-links.ts'
  import { type PostSwipe, swipePostReaction } from '../../lib/post-swipe.ts'
  import { focusGroup, skipTabInside } from '../../lib/tab-stop.ts'
  import { openViewerFrom } from '../../lib/viewer.ts'
  import { getPopupLink } from '../../stores/url-router.ts'
  import { playHaptic } from '../../wrapper/index.ts'
  import Button from '../button.svelte'
  import FeedLink from '../feed-link.svelte'
  import FormattedText from '../formatted-text.svelte'
  import ListArrows from '../list-arrows.svelte'
  import PostByline from '../post/byline.svelte'
  import PostCoach from '../post/coach.svelte'
  import PostLikes from '../post/likes.svelte'
  import PostMedia from '../post/media.svelte'
  import PostOpenNote from '../post/open-note.svelte'
  import PostPhotoHint from '../post/photo-hint.svelte'
  import PostPoll from '../post/poll.svelte'
  import PostPreview from '../post/preview.svelte'
  import PostQuote from '../post/quote.svelte'
  import PostShare from '../post/share.svelte'
  import PostWarning from '../post/warning.svelte'
  import SmallLink from '../small-link.svelte'

  let {
    author,
    autoread,
    feedUrl,
    highlight,
    later,
    likes,
    onannounce,
    onswipe,
    post,
    userPostUrl
  }: {
    author: FeedAuthor | undefined
    autoread: boolean
    feedUrl: string | undefined
    highlight: boolean
    later: boolean
    likes: ReadonlyMap<string, boolean> | undefined
    onannounce: (text: string) => void
    onswipe: (swipe: PostSwipe | undefined) => void
    post: PreviewPost | ReaderPost
    userPostUrl: UserPostUrl
  } = $props()

  let [intro, more] = $derived(getPostIntro(post))
  let param = $derived(getPostPopupParamStore(post, autoread))
  let current = $derived(highlight && isOpenedPost($openedPost, post))

  let url = $derived(userPostUrl(post))
  let hasByline = $derived(!!(author || post.author || post.repostedBy))
  let feedInHeader = $derived(!!author && !post.repostedBy)
  let dynamic = $derived('dynamic' in post ? post.dynamic : undefined)
  let coach = $derived(
    post.loader === 'coach' && !('origin' in post) ? post : undefined
  )
  let reacted = $derived.by(() => {
    if (coach || post.expiresAt) return undefined
    if ('origin' in post) return post.reacted
    return post.feedId
      ? { feedId: post.feedId, id: post.id, url: post.url }
      : undefined
  })
  let tracked = $derived('origin' in post ? undefined : reacted)
  let movable = $derived(!('origin' in post) && !post.later)
  let readable = $derived(movable && !later)
  let moving = $state(false)

  let stored = $derived('read' in post && post.read > 0)
  let marked = $state<boolean>()
  let read = $derived(marked ?? stored)
  $effect(() => {
    if (marked === stored) marked = undefined
  })

  let readByDislike = false

  async function changeCardRead(value: boolean): Promise<void> {
    marked = value
    try {
      await changeRead([post.id], value)
    } catch (e) {
      marked = undefined
      throw e
    }
  }

  function toggleRead(): Promise<void> {
    readByDislike = false
    playHaptic(read ? 'unread' : 'read')
    onannounce(read ? $postMessages.markedUnread : $postMessages.markedRead)
    return changeCardRead(!read)
  }

  async function readOnDislike(disliked: boolean): Promise<void> {
    let next = getReadOnDislike(read, readByDislike, disliked)
    if (!readable || next === undefined) return
    readByDislike = next
    await changeCardRead(next)
  }

  async function toggleLater(): Promise<void> {
    moving = true
    try {
      if (later) {
        await returnFromLaterById(post.id, 'read' in post && post.read > 0)
        onannounce($laterMessages.removed)
      } else {
        await moveToLaterById(post.id)
        onannounce($laterMessages.saved)
      }
    } finally {
      moving = false
    }
  }
  let alreadyLiked = $derived.by(() => {
    if (!post.url) return $likedPosts?.get(post.id)
    if ('origin' in post) return likes?.get(post.url)
    return $likedPosts?.get(post.id) ?? $likedPosts?.get(post.url)
  })

  let states = $derived(
    [
      alreadyLiked === undefined
        ? ''
        : getReactionText($postMessages, alreadyLiked),
      later && $laterMessages.saved,
      readable && read && $postMessages.readCheckbox
    ]
      .filter(i => !!i)
      .join(', ')
  )
  let hotkeys = $derived(
    [
      'Enter',
      hasPhotos(post, post.quoted, post.replied) && HOTKEYS.photo,
      reacted && [HOTKEYS.like, HOTKEYS.dislike],
      readable && HOTKEYS.read,
      movable && !post.expiresAt && HOTKEYS.later,
      url && [HOTKEYS.share, HOTKEYS.open]
    ]
      .flat()
      .filter(i => !!i)
      .join(' ')
  )

  let postLink = $derived(
    $param
      ? getPopupLink(highlight ? undefined : $router, 'post', $param)
      : undefined
  )

  let focused = $state(false)

  let photo = $state.raw<HTMLElement>()
  let openPhotoByKey = photoHotkey(next => {
    photo = next
  })

  let focusable: Attachment<HTMLElement> = card => {
    function takeFocus(): void {
      let active = document.activeElement
      if (active !== card && card.contains(active)) {
        card.focus({ preventScroll: true })
      }
    }

    let unbindClick = on(card, 'click', takeFocus)
    let unbindFocusIn = on(card, 'focusin', () => {
      if (document.activeElement?.matches(':focus-visible')) takeFocus()
    })
    let unbindFocus = on(card, 'focus', event => {
      let previous = event.relatedTarget as Node | null
      if (card.matches(':focus-visible') && !card.contains(previous)) {
        let fromList = card.parentElement!.contains(previous)
        // Firefox does not scroll to a card, which is partly on the screen
        card.scrollIntoView({
          block:
            fromList && card.offsetHeight > innerHeight ? 'start' : 'nearest'
        })
      }
    })
    return () => {
      unbindClick()
      unbindFocusIn()
      unbindFocus()
    }
  }

  let swiping = $state(false)
  // New handler cuts the running swipe, so post updates must not recreate it
  let swipeable = $derived(!!reacted && !dynamic)
  let swipeReaction = $derived(
    swipeable &&
      swipePostReaction(
        () => reacted,
        () => alreadyLiked,
        swipe => {
          swiping = !!swipe
          onswipe(swipe)
          if (swipe && swipe.thumb !== 'swiping') {
            void readOnDislike(swipe.type === 'dislike' && swipe.pressed)
          }
        }
      )
  )
  let viewerSource = $derived(
    'origin' in post ? undefined : getPostPopupParam(post)
  )

  function openPhoto(photoUrl: string, opener: HTMLElement): void {
    openViewerFrom(
      opener,
      {
        items: getViewerItems(post.media),
        postId: viewerSource,
        protect: !!post.protected,
        published: post.publishedAt
      },
      photoUrl,
      tracked
    )
  }
</script>

{#snippet byline(aside: Snippet | undefined)}
  <PostByline
    {aside}
    author={post.author}
    bigAvatar={!!author && !feedInHeader}
    repostLink={feedUrl ? getPopupLink($router, 'feed', feedUrl) : undefined}
    repostedBy={post.repostedBy}
  />
{/snippet}

{#snippet time(publishedAt: number)}
  <time
    datetime={new Date(publishedAt * 1000).toISOString()}
    title={$i18nFormat.time(new Date(publishedAt * 1000), {
      dateStyle: 'medium',
      timeStyle: 'short'
    })}
  >
    {formatPublishedDay($i18nFormat, publishedAt)}
  </time>
{/snippet}

{#snippet date()}
  {#if post.publishedAt}
    <span class={{ 'feed-post_date': true, 'is-floating': !hasByline }}>
      {#if url}
        <SmallLink href={url} tabindex={-1} target="_blank">
          {@render time(post.publishedAt)}
        </SmallLink>
      {:else}
        {@render time(post.publishedAt)}
      {/if}
    </span>
  {/if}
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<li
  class={{
    'feed-post': true,
    'is-ad': dynamic,
    'is-coach': !!coach,
    'is-current': current,
    'is-protected': post.protected,
    'is-read': read,
    'is-swiping': swiping
  }}
  {@attach trackPostLinks(tracked)}
  {@attach swipeReaction}
  {@attach !dynamic && skipTabInside}
  {@attach !dynamic && focusable}
  {@attach !dynamic && openPhotoByKey}
  {@attach focused && autoplayInFocus}
  aria-current={current ? 'page' : null}
  aria-describedby={states ? `feed-states-${post.id}` : undefined}
  aria-keyshortcuts={dynamic || coach || $disableHotkeyHints ? null : hotkeys}
  aria-label={coach ? (post.title ?? undefined) : undefined}
  aria-labelledby={coach || dynamic ? undefined : `feed-content-${post.id}`}
  data-keyux-ignore-hotkeys
  onblur={() => {
    focused = false
  }}
  oncopy={event => {
    if (post.protected) event.preventDefault()
  }}
  onfocus={() => {
    focused = true
  }}
  tabindex={dynamic ? undefined : 0}
>
  {#if !dynamic}
    <a
      class="feed-post_link"
      aria-keyshortcuts="enter"
      aria-label={coach ? (post.title ?? undefined) : undefined}
      aria-labelledby={coach ? undefined : `feed-content-${post.id}`}
      data-anchor="post"
      {...postLink}
      onclick={() => {
        if (!current) onannounce($postMessages.opened)
      }}
    ></a>
  {/if}
  <article
    class="feed-post_content"
    {...focusGroup(dynamic ? undefined : 'none')}
  >
    <div id={`feed-content-${post.id}`} class="feed-post_text">
      {#if dynamic}
        <p class="feed-post_label">{$t[dynamic]}</p>
      {/if}
      {#if !hasByline}
        <div class={{ 'feed-post_heading': true, 'is-date-only': !post.title }}>
          {@render date()}
          {#if post.title}
            <h2 class="feed-post_title">
              <FormattedText
                html={post.title}
                lang={post.lang}
                scroll={false}
              />
            </h2>
          {/if}
        </div>
      {:else if author || post.publishedAt}
        <header class="feed-post_header">
          {#if author && feedInHeader}
            <div class="feed-post_author">
              <FeedLink
                avatar={author.avatar}
                avatarRound={author.round}
                avatarSize="medium"
                feedId={author.page ? undefined : author.feedId}
                handle={coach ? undefined : author.handle}
                {...
                  author.page
                    ? undefined
                    : getPopupLink($router, 'feed', author.url)
                }
                title={author.title}
                variant="secondary"
              />
            </div>
            {@render date()}
          {:else}
            <div class="feed-post_byline">
              {@render byline(date)}
            </div>
          {/if}
        </header>
      {/if}
      {#if hasByline && (feedInHeader || !post.publishedAt)}
        {@render byline(undefined)}
      {/if}
      {#if hasByline && post.title}
        <h2 class="feed-post_title">
          <FormattedText html={post.title} lang={post.lang} scroll={false} />
        </h2>
      {/if}
      {#if post.replied && !post.replied.missing}
        <PostQuote
          caption={$postMessages.replyingTo}
          loader={post.loader}
          protect={post.protected}
          quoted={post.replied}
          {userPostUrl}
          viewerSource={viewerSource && `replied:${viewerSource}`}
        />
      {/if}
      {#if coach}
        <PostCoach post={coach} />
      {:else}
        <PostWarning
          lang={post.lang}
          photos={hasPhotos(post, post.quoted)}
          warning={post.warning}
        >
          <FormattedText
            html={intro}
            lang={post.lang}
            loader={post.loader}
            onopen={openPhoto}
            published={post.publishedAt}
            simple
          />
          {#if post.poll}
            <PostPoll lang={post.lang} poll={post.poll} {post} {userPostUrl} />
          {/if}
          <PostMedia
            collage
            media={getMediaOutsideText(post.media, intro, post.intro === null)}
            onopen={openPhoto}
            postUrl={url}
            protect={post.protected}
            published={post.publishedAt}
            videos="viewer"
          />
          {#if post.quoted}
            <PostQuote
              loader={post.loader}
              protect={post.protected}
              quoted={post.quoted}
              {userPostUrl}
              viewerSource={viewerSource && `quoted:${viewerSource}`}
            />
          {/if}
          {#if post.preview}
            <PostPreview
              loader={post.loader}
              preview={post.preview}
              protect={post.protected}
              published={post.publishedAt}
            />
          {/if}
        </PostWarning>
        {#if post.paid}
          <PostOpenNote
            icon={mdiCashLock}
            text={$postMessages.paid}
            {url}
            variant="good"
          />
        {/if}
        {#if post.unsupported}
          <PostOpenNote
            icon={mdiPuzzleOutline}
            text={$postMessages.unsupported}
            {url}
            variant="warning"
          />
        {/if}
      {/if}
    </div>
    {#if !dynamic && !coach}
      <footer class="feed-post_actions">
        {#if reacted}
          <div class="feed-post_action">
            <PostLikes
              liked={alreadyLiked}
              onreact={liked => {
                onannounce(getReactionText($postMessages, liked))
                void readOnDislike(liked === false)
              }}
              post={reacted}
            />
          </div>
        {/if}
        <div class="feed-post_fill"></div>
        {#if readable}
          <div class="feed-post_action">
            <Button
              hotkey={HOTKEYS.read}
              icon={read ? mdiEyeCheck : mdiEyeCheckOutline}
              onclick={toggleRead}
              size="icon"
              variant="plain"
            >
              {read ? $postMessages.unread : $postMessages.read}
            </Button>
          </div>
        {/if}
        {#if movable && !post.expiresAt}
          <div class="feed-post_action">
            <Button
              aria-pressed={later}
              color={later ? 'accent' : undefined}
              hotkey={HOTKEYS.later}
              icon={later ? mdiBookmarkCheck : mdiBookmarkPlusOutline}
              loader={moving}
              onclick={toggleLater}
              size="icon"
              variant="plain"
            >
              {$laterMessages.save}
            </Button>
          </div>
        {/if}
        <div class="feed-post_action">
          {#if url}
            <PostShare joined="start" post={tracked} {url} />
            <Button
              hotkey={HOTKEYS.open}
              href={url}
              icon={mdiOpenInNew}
              joined={more ? 'middle' : 'end'}
              size="icon"
              target="_blank"
              variant="plain"
            >
              {$t.openPostLink}
            </Button>
          {/if}
          {#if more}
            <Button
              {...postLink}
              icon={mdiChevronRight}
              joined={url ? 'end' : undefined}
              size="icon"
              variant="plain"
            >
              {$t.more}
            </Button>
          {/if}
        </div>
        {#if focused && !$disableHotkeyHints}
          <div class="feed-post_arrows"><ListArrows /></div>
        {/if}
      </footer>
    {/if}
  </article>
  <PostPhotoHint {photo} />
  {#if states}
    <span id={`feed-states-${post.id}`} hidden>{states}</span>
  {/if}
</li>

<style lang="postcss">
  :global {
    .feed-post {
      --feed-post-background: var(--current-background);

      /* Scrollable text drops card’s touch-action: no swipe over its links */
      --formatted-text-touch-action: pan-y pinch-zoom;

      position: relative;

      /* Long name in one line makes the whole list wider in Firefox */
      contain: inline-size;
      touch-action: pan-y pinch-zoom;

      &.is-swiping {
        z-index: 1;
        box-shadow: var(--float-box-shadow);
        will-change: rotate;
      }

      &.is-protected {
        user-select: none;

        @media print {
          display: none;
        }
      }

      padding: 0.875rem var(--control-padding) 0 var(--control-padding);
      overflow-wrap: anywhere;
      background: var(--feed-post-background);
      border: calc(var(--min-size) / 2) solid var(--flat-border-color);

      &:not(.is-read, .is-ad) {
        --feed-post-background: --tune-background(--field);
      }

      &.is-read,
      &.is-ad {
        color: var(--secondary-text-color);
      }

      &.is-ad,
      &.is-coach {
        padding-bottom: 0.875rem;
      }

      &:not(:last-child) {
        border-bottom: none;
      }

      @media (--mobile) {
        margin-inline: calc(-1 * var(--page-padding));
        padding-inline: var(--page-padding);
        border-inline: none;
      }

      @media (--no-mobile) {
        margin-top: calc(-1 * var(--min-size));

        &:first-child {
          margin-top: 0;
          border-radius: var(--base-radius) var(--base-radius) 0 0;
        }

        &:last-child {
          border-radius: 0 0 var(--base-radius) var(--base-radius);
        }

        &:last-child:first-child {
          border-radius: var(--base-radius);
        }
      }

      &:not(.is-current):has(.feed-post_link:hover),
      &:has(.feed-post_link:active),
      &:focus-visible {
        --feed-post-background: --tune-background(--field --flat-button-hover);
      }

      &:has(.feed-post_link:active) {
        z-index: 1;
        box-shadow: var(--pressed-shadow);
      }

      &.is-current {
        z-index: 1;
        cursor: default;

        --feed-post-background: --tune-background(--opened-feed);

        box-shadow: var(--current-shadow);
      }

      --hint-display: none;

      scroll-margin-block: 0.625rem;

      &:focus-visible {
        --hint-display: block;
      }

      /* Without the anchor, common arrows don’t repeat arrows of the card */
      &:has(.feed-post_actions):focus-visible {
        anchor-name: none;
      }
    }

    .feed-post a:not(.feed-post_link) {
      position: relative;
      z-index: 2;
    }

    .feed-post_link {
      @mixin clickable;

      position: absolute;
      inset: 0;
      z-index: 1;
      display: block;
      width: 100%;
      height: 100%;

      li:first-child & {
        border-radius: var(--base-radius) var(--base-radius) 0 0;
      }

      li:last-child & {
        border-radius: 0 0 var(--base-radius) var(--base-radius);
      }

      li:last-child:first-child & {
        border-radius: var(--base-radius);
      }
    }

    .feed-post_header {
      display: flex;
      gap: 0.5rem;
      align-items: flex-start;
      justify-content: space-between;
      margin-top: -0.125rem;
    }

    .feed-post_byline {
      flex: 1 1 0;
      min-width: 0;
    }

    .feed-post_author {
      display: flex;
      flex: 1 1 0;
      min-width: 0;
    }

    .feed-post_content {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
      font: var(--post-text-font);

      .feed-post_link:active + & {
        translate: 0 var(--min-size);
      }
    }

    .feed-post_text {
      display: contents;
    }

    .feed-post_title {
      margin-top: -0.325rem;
      font: var(--post-card-title-font);

      .feed-post.is-ad & {
        margin-top: 0;
        font: inherit;
        font-weight: var(--semibold-weight);
      }
    }

    .feed-post_label {
      margin-top: -0.25rem;
      font: var(--control-secondary-font);
      color: var(--secondary-text-color);
    }

    .feed-post_actions {
      --current-background: var(--feed-post-background);

      display: flex;
      padding: 0.25rem;

      /* Actions are aligned by own padding, not by the content gap */
      margin-top: -0.625rem;
      margin-inline: calc(-1 * var(--control-padding));

      @media (--mobile) {
        margin-inline: calc(-1 * var(--page-padding));
      }

      .feed-post:focus-visible & {
        position: sticky;
        bottom: 0;
        z-index: 3;
        background: var(--feed-post-background);
        border-radius: 0 0 var(--base-radius) var(--base-radius);

        @media (--no-desktop) {
          bottom: var(--bottom-panel-height);
        }
      }
    }

    .feed-post_arrows {
      position: absolute;
      inset-inline-start: calc(100% + 0.125rem);
      top: calc(50% - 0.375rem);

      @media (--mobile) {
        inset-inline: auto 0;
      }
    }

    .feed-post_date {
      /* Inline-block link with overflow sits on baseline and adds space below */
      display: flex;
      flex-shrink: 0;
      margin-inline-start: auto;
      font: var(--secondary-font);
      color: var(--secondary-text-color);
    }

    .feed-post_heading {
      display: flow-root;

      &.is-date-only {
        margin-top: -0.5rem;
        margin-bottom: -0.625rem;
      }
    }

    .feed-post_date.is-floating {
      float: inline-end;
      margin-inline-start: 0.5rem;
    }

    .feed-post_fill {
      flex-grow: 1;
    }

    .feed-post_action {
      position: relative;
      z-index: 2;
      display: flex;
    }

    .feed-post_more {
      position: relative;
      z-index: 2;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 1rem;
      height: var(--control-height);
      padding-inline-end: 0.5rem;
    }
  }
</style>
