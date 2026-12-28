<script lang="ts">
  import {
    addMediaSizes,
    canOpenPostUrl,
    type CardQuoted,
    getMediaOutsideText,
    getQuotedText,
    getViewerItems,
    hasPhotos,
    type LoaderName,
    router,
    postMessages as t,
    type UserPostUrl
  } from '@slowreader/core'

  import { openViewerFrom } from '../../lib/viewer.ts'
  import { getPopupLink, type PopupLink } from '../../stores/url-router.ts'
  import FormattedText from '../formatted-text.svelte'
  import PostAuthorLine from './author.svelte'
  import PostMedia from './media.svelte'
  import PostPoll from './poll.svelte'
  import PostPreview from './preview.svelte'
  import PostWarning from './warning.svelte'

  let {
    caption,
    full,
    linked,
    loader,
    protect = false,
    quoted,
    userPostUrl,
    viewerSource
  }: {
    caption?: string
    full?: boolean
    linked?: boolean
    loader?: LoaderName | null
    protect?: boolean | null
    quoted: CardQuoted
    userPostUrl: UserPostUrl
    viewerSource?: string
  } = $props()

  let id = $props.id()

  let text = $derived(getQuotedText(quoted, !full))

  let link = $derived(
    linked && !quoted.missing && quoted.url
      ? getPostLink(quoted.url)
      : undefined
  )

  let media = $derived(addMediaSizes(quoted.media, quoted.mediaSizes))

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
        published: quoted.publishedAt,
        revealed
      },
      url
    )
  }

  function getPostLink(url: string): PopupLink | undefined {
    return canOpenPostUrl(url) ? getPopupLink($router, 'post', url) : undefined
  }
</script>

{#snippet nested(url: null | string | undefined)}
  <a
    class="post-quote_nested"
    {...(url && getPostLink(url)) || { href: url, target: '_blank' }}
  >
    {$t.quoteOfQuote}
  </a>
{/snippet}

{#if quoted.missing}
  <div class="post-quote is-missing">{$t.quoteMissing}</div>
{:else if !quoted.full && !quoted.author && !quoted.media}
  {@render nested(quoted.url)}
{:else}
  <blockquote {id} class="post-quote" cite={quoted.url}>
    {#if link}
      <a class="post-quote_link" aria-labelledby={id} {...link}></a>
    {/if}
    <div class="post-quote_content">
      {#if caption}
        <div class="post-quote_caption">{caption}</div>
      {/if}
      {#if quoted.author}
        <PostAuthorLine author={quoted.author} />
      {/if}
      <PostWarning
        lang={quoted.lang}
        photos={hasPhotos(quoted)}
        warning={quoted.warning}
      >
        {#snippet children(warningClicked)}
          <FormattedText
            html={text}
            lang={quoted.lang}
            {loader}
            onopen={(url, opener) => {
              openPhoto(url, opener, warningClicked)
            }}
            published={quoted.publishedAt}
            simple={!full}
          />
          {#if quoted.poll}
            <PostPoll
              lang={quoted.lang}
              poll={quoted.poll}
              post={quoted}
              {userPostUrl}
            />
          {/if}
          <PostMedia
            collage={!full}
            media={getMediaOutsideText(media, text, !full)}
            onopen={(url, opener) => {
              openPhoto(url, opener, warningClicked)
            }}
            postUrl={userPostUrl(quoted)}
            published={quoted.publishedAt}
            videos={full ? 'inline' : 'viewer'}
            {warningClicked}
          />
          {#if quoted.preview}
            <PostPreview
              {loader}
              preview={quoted.preview}
              published={quoted.publishedAt}
            />
          {/if}
          {#if quoted.quotedUrl}
            {@render nested(quoted.quotedUrl)}
          {/if}
        {/snippet}
      </PostWarning>
    </div>
  </blockquote>
{/if}

<style lang="postcss">
  :global {
    .post-quote {
      --post-quote-background: var(--current-background);

      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      width: stretch;
      padding: 0.625rem;
      position: relative;
      border: calc(var(--min-size) / 2) solid var(--flat-border-color);
      border-radius: calc(var(--base-radius) + 0.625rem);

      &:has(.post-quote_link:hover),
      &:has(.post-quote_link:focus-visible) {
        --post-quote-background: --tune-background(--flat-button-hover);

        background: var(--post-quote-background);
      }

      &:has(.post-quote_link:active) {
        --post-quote-background: --tune-background(--flat-button-hover);

        background: var(--post-quote-background);
        box-shadow: var(--pressed-shadow);
      }

      &.is-missing {
        font: var(--secondary-font);
        color: var(--secondary-text-color);
      }
    }

    .post-quote a:not(.post-quote_link) {
      position: relative;
      z-index: 2;
    }

    .post-quote_link {
      @mixin clickable;

      position: absolute;
      inset: 0;
      z-index: 1;
      border-radius: inherit;
    }

    .post-quote_nested {
      @mixin clickable;

      padding: 0.25rem 0.625rem;
      font: var(--secondary-font);
      color: var(--secondary-text-color);
      text-decoration: none;
      border: calc(var(--min-size) / 2) solid var(--flat-border-color);
      border-radius: var(--base-radius);

      &:hover,
      &:focus-visible {
        text-decoration: underline;
      }
    }

    .post-quote_content {
      --current-background: var(--post-quote-background);

      display: contents;
    }

    .post-quote_caption {
      font: var(--secondary-font);
      color: var(--secondary-text-color);
    }
  }
</style>
