<script lang="ts">
  import { slide } from 'svelte/transition'

  import { isMotionReduced } from '../../stores/media-queries.ts'
  import LaterMark from '../later-mark.svelte'

  let {
    focus,
    id,
    onundo,
    read
  }: {
    focus: () => boolean
    id: string
    onundo: () => void
    read: boolean
  } = $props()
</script>

<li
  class="feed-moved"
  transition:slide={{ duration: isMotionReduced() ? 0 : 300 }}
>
  <LaterMark {id} {focus} {onundo} {read} />
</li>

<style lang="postcss">
  :global {
    .feed-moved {
      padding: 0.25rem var(--control-padding);
      border-block: calc(var(--min-size) / 2) solid var(--flat-border-color);

      &:first-child {
        border-top: none;
      }

      &:last-child {
        border-bottom: none;
      }

      @media (--mobile) {
        margin-inline: calc(-1 * var(--page-padding));
        padding-inline: var(--page-padding);
      }
    }
  }
</style>
