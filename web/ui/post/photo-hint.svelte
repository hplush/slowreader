<script lang="ts">
  import { disableHotkeyHints } from '@slowreader/core'

  import { getHint, HOTKEYS } from '../../lib/hotkeys.ts'

  let { photo }: { photo: HTMLElement | undefined } = $props()
</script>

{#if photo && !$disableHotkeyHints}
  <!-- Firefox does not move an old element to another anchor -->
  {#key photo}
    <span class="post-photo-hint" aria-hidden="true">
      {getHint(HOTKEYS.photo)}
    </span>
  {/key}
{/if}

<style lang="postcss">
  :global {
    .post-photo-hint {
      display: none;

      @supports (anchor-name: --photo) {
        @mixin focus-hint;

        position: absolute;
        inset-inline-end: calc(anchor(end) - 0.1875rem);
        top: calc(anchor(top) - 0.1875rem);
        z-index: 2;
        box-sizing: border-box;
        display: var(--hint-display, none);
        min-width: 1rem;
        padding-inline: 0.25rem;
        text-align: center;
        pointer-events: none;
        position-anchor: --photo;
      }
    }

    [aria-keyshortcuts='p'] {
      anchor-name: --photo;
    }
  }
</style>
