<script lang="ts">
  import { mdiRepeatVariant } from '@mdi/js'
  import {
    type CardAuthor,
    type PostAuthor,
    router,
    postMessages as t
  } from '@slowreader/core'
  import type { Snippet } from 'svelte'

  import { getPopupLink, type PopupLink } from '../../stores/url-router.ts'
  import Icon from '../icon.svelte'
  import PostAuthorLine from './author.svelte'

  let {
    aside,
    author,
    bigAvatar = false,
    repostedBy,
    repostLink
  }: {
    aside?: Snippet
    author: CardAuthor | null | undefined
    bigAvatar?: boolean
    repostedBy: null | PostAuthor | undefined
    repostLink?: PopupLink
  } = $props()

  let [before, after] = $derived($t.repostedBy({ name: '\0' }).split('\0'))

  // Account’s posts have no feed to link, but reposter has own profile
  let reposterLink = $derived(
    repostLink ??
      (repostedBy?.url
        ? getPopupLink($router, 'feed', repostedBy.url)
        : undefined)
  )
</script>

{#if repostedBy || author}
  <div class="post-byline">
    {#if repostedBy}
      <div class="post-byline_line">
        <div class="post-byline_repost">
          <Icon path={mdiRepeatVariant} />
          {#if reposterLink}
            <span class="post-byline_text">
              {before}<a class="post-byline_link" {...reposterLink}>
                {repostedBy.title}
              </a>{after}
            </span>
          {:else}
            {$t.repostedBy({ name: repostedBy.title })}
          {/if}
        </div>
        {#if !author}
          {@render aside?.()}
        {/if}
      </div>
    {/if}
    {#if author}
      <div class="post-byline_line">
        <PostAuthorLine {author} big={bigAvatar} />
        {@render aside?.()}
      </div>
    {/if}
  </div>
{/if}

<style lang="postcss">
  :global {
    .post-byline {
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
      width: stretch;
      max-width: 100%;
    }

    .post-byline_link {
      color: inherit;
      text-decoration: none;

      &:hover,
      &:focus-visible {
        text-decoration: underline;
      }
    }

    .post-byline_text {
      flex-shrink: 1;
      min-width: 0;
    }

    .post-byline_line {
      display: flex;
      gap: 0.5rem;
      align-items: flex-start;
      justify-content: space-between;
    }

    .post-byline_repost {
      display: flex;
      flex-shrink: 1;
      min-width: 0;
      gap: 0.25rem;
      align-items: center;
      font: var(--secondary-font);
      color: var(--secondary-text-color);
    }
  }
</style>
