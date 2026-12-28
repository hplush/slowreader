<script lang="ts">
  import { mdiCashLock, mdiPuzzleOutline } from '@mdi/js'
  import {
    addMediaSizes,
    getMediaOutsideText,
    getViewerItems,
    hasPhotos,
    type LoaderName,
    type OriginPost,
    type PostValue,
    type ReactedPost,
    sanitizeDOM,
    postMessages as t,
    type UserPostUrl,
    type WithHandles
  } from '@slowreader/core'
  import type { Snippet } from 'svelte'

  import { openViewerFrom } from '../../lib/viewer.ts'
  import type { PopupLink } from '../../stores/url-router.ts'
  import FormattedText from '../formatted-text.svelte'
  import PostByline from './byline.svelte'
  import PostMedia from './media.svelte'
  import PostOpenNote from './open-note.svelte'
  import PostPoll from './poll.svelte'
  import PostPreview from './preview.svelte'
  import PostQuote from './quote.svelte'
  import PostWarning from './warning.svelte'

  let {
    aside,
    loader,
    post,
    protect = false,
    reacted,
    repostLink,
    userPostUrl,
    viewerSource
  }: {
    aside?: Snippet
    loader?: LoaderName | null
    post: WithHandles<OriginPost | PostValue>
    protect?: boolean | null
    reacted?: ReactedPost
    repostLink?: PopupLink
    userPostUrl: UserPostUrl
    viewerSource?: string
  } = $props()

  let text = $derived(sanitizeDOM(post.full || post.intro || ''))
  let media = $derived(addMediaSizes(post.media, post.mediaSizes))

  function openPhoto(
    url: string,
    opener: HTMLElement,
    revealed: boolean
  ): void {
    openViewerFrom(
      opener,
      {
        items: getViewerItems(media),
        postId: viewerSource,
        protect: !!protect,
        published: post.publishedAt,
        revealed
      },
      url,
      reacted
    )
  }
</script>

<article
  class={{ 'is-protected': protect, 'post': true }}
  oncopy={event => {
    if (protect) event.preventDefault()
  }}
>
  <PostByline
    {aside}
    author={post.author}
    {repostLink}
    repostedBy={post.repostedBy}
  />
  {#if post.title}
    <h1 class="post_title">
      {#if post.url}
        <a class="post_title-url" href={post.url} target="_blank">
          <FormattedText html={post.title} lang={post.lang} scroll={false} />
        </a>
      {:else}
        <FormattedText html={post.title} lang={post.lang} scroll={false} />
      {/if}
    </h1>
  {/if}

  {#if post.replied && !post.replied.missing}
    <PostQuote
      caption={$t.replyingTo}
      full
      linked
      {loader}
      {protect}
      quoted={post.replied}
      {userPostUrl}
      viewerSource={viewerSource && `replied:${viewerSource}`}
    />
  {/if}
  <PostWarning
    lang={post.lang}
    photos={hasPhotos(post, post.quoted)}
    warning={post.warning}
  >
    {#snippet children(warningClicked)}
      {#if post.full || post.intro}
        <FormattedText
          html={text}
          lang={post.lang}
          {loader}
          onopen={(url, opener) => {
            openPhoto(url, opener, warningClicked)
          }}
          published={post.publishedAt}
        />
      {/if}
      {#if post.poll}
        <PostPoll lang={post.lang} poll={post.poll} {post} {userPostUrl} />
      {/if}

      <PostMedia
        media={getMediaOutsideText(media, text, false)}
        onopen={(url, opener) => {
          openPhoto(url, opener, warningClicked)
        }}
        postUrl={userPostUrl(post)}
        {protect}
        published={post.publishedAt}
        {warningClicked}
      />

      {#if post.quoted}
        <PostQuote
          full
          linked
          {loader}
          {protect}
          quoted={post.quoted}
          {userPostUrl}
          viewerSource={viewerSource && `quoted:${viewerSource}`}
        />
      {/if}
      {#if post.preview}
        <PostPreview
          {loader}
          preview={post.preview}
          {protect}
          published={post.publishedAt}
        />
      {/if}
    {/snippet}
  </PostWarning>

  {#if post.paid}
    <PostOpenNote
      icon={mdiCashLock}
      text={$t.paid}
      url={userPostUrl(post)}
      variant="good"
    />
  {/if}
  {#if post.unsupported}
    <PostOpenNote
      icon={mdiPuzzleOutline}
      text={$t.unsupported}
      url={userPostUrl(post)}
      variant="warning"
    />
  {/if}
</article>

<style>
  :global {
    .post {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
      align-items: flex-start;
      width: stretch;
      font: var(--post-text-font);
    }

    .post.is-protected {
      user-select: none;

      @media print {
        display: none;
      }
    }

    .post_title {
      font: var(--post-popup-title-font);
    }

    .post_title-url {
      color: currentcolor;
      text-decoration: none;

      &:hover,
      &:active,
      &:focus-visible {
        text-decoration: underline;
      }

      &:focus-visible {
        border-radius: var(--base-radius);
      }
    }
  }
</style>
