<script lang="ts">
  import {
    mdiThumbDown,
    mdiThumbDownOutline,
    mdiThumbUp,
    mdiThumbUpOutline
  } from '@mdi/js'
  import {
    type FeedAuthor,
    getFeedAuthor,
    type PreviewPost,
    type ReaderPost,
    type UserPostUrl
  } from '@slowreader/core'

  import type { PostSwipe } from '../../lib/post-swipe.ts'
  import { focusGroup, keepFocus } from '../../lib/tab-stop.ts'
  import Announce from '../announce.svelte'
  import Icon from '../icon.svelte'
  import FeedPost from './post.svelte'

  let {
    authors,
    autoread = false,
    feedUrl,
    highlight = true,
    label,
    likes,
    moved,
    posts,
    userPostUrl
  }: {
    authors?: ReadonlyMap<string, FeedAuthor>
    autoread?: boolean
    feedUrl?: string
    highlight?: boolean
    label?: string
    likes?: ReadonlyMap<string, boolean>
    moved?: ReadonlySet<string>
    posts: readonly (PreviewPost | ReaderPost)[]
    userPostUrl: UserPostUrl
  } = $props()

  let swipe = $state.raw<PostSwipe>()
  let announce = $state.raw({ text: '' })
</script>

<div class="feed" data-keyux-jump>
  {#if swipe}
    <div
      style:top="{swipe.top}px"
      style:left="{swipe.left}px"
      style:width="{swipe.width}px"
      style:height="{swipe.height}px"
      class={{ 'feed_underlay': true, 'is-dislike': swipe.type === 'dislike' }}
      aria-hidden="true"
    >
      <div
        style:translate="{swipe.x}px {swipe.y}px"
        class={{
          'feed_thumb': true,
          'is-button': swipe.thumb === 'button',
          'is-gone': swipe.thumb === 'gone'
        }}
      >
        {#if swipe.type === 'like'}
          <Icon path={swipe.pressed ? mdiThumbUp : mdiThumbUpOutline} />
        {:else}
          <Icon path={swipe.pressed ? mdiThumbDown : mdiThumbDownOutline} />
        {/if}
      </div>
    </div>
  {/if}
  <!-- NVDA gives arrows and letters to the page only in a focusable list -->
  <ul
    class="feed_list"
    {@attach keepFocus}
    aria-label={label}
    {...focusGroup('toolbar block')}
    tabindex="-1"
  >
    {#each posts as post (post.id)}
      {let author = $derived(getFeedAuthor(post, authors))}
      <FeedPost
        {author}
        {autoread}
        feedUrl={author?.url ?? feedUrl}
        {highlight}
        later={!!moved?.has(post.id)}
        {likes}
        onannounce={text => {
          announce = { text }
        }}
        onswipe={next => {
          swipe = next
        }}
        {post}
        {userPostUrl}
      />
    {/each}
  </ul>
  <Announce repeat={announce} text={announce.text} />
</div>

<style lang="postcss">
  :global {
    .feed {
      position: relative;
      width: stretch;
    }

    .feed_list {
      list-style: none;
    }

    .feed_underlay {
      position: absolute;
      color: var(--success-text-color);
      pointer-events: none;

      /* Thumb center is counted from the left edge in RTL too */
      direction: ltr;

      &.is-dislike {
        color: var(--dangerous-text-color);
      }
    }

    .feed_thumb {
      --icon-size: 1.5rem;

      position: absolute;
      top: 0;
      inset-inline-start: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 0;
      height: 0;

      &.is-button {
        z-index: 3;
        scale: calc(1 / 1.5);
        transition:
          translate 200ms ease-out,
          scale 200ms ease-out;
      }

      &.is-gone {
        scale: 0;
        transition: scale 200ms ease-out;
      }
    }
  }
</style>
