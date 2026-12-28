<script lang="ts">
  import { mdiArrowLeftBold, mdiArrowRightBold } from '@mdi/js'
  import { disableHotkeyHints, layoutType } from '@slowreader/core'

  import Icon from './icon.svelte'

  let {
    border,
    to
  }: {
    border: 'menu' | 'popup'
    to: 'back' | 'forward'
  } = $props()
</script>

{#if $layoutType === 'desktop' && !$disableHotkeyHints}
  <span
    class={{
      'column-arrow': true,
      'is-back': to === 'back',
      'is-forward': to === 'forward',
      'is-menu': border === 'menu',
      'is-popup': border === 'popup'
    }}
    aria-hidden="true"
  >
    <Icon path={to === 'back' ? mdiArrowLeftBold : mdiArrowRightBold} />
  </span>
{/if}

<style lang="postcss">
  :global {
    .column-arrow {
      @mixin focus-hint;
      @mixin global-hint;

      position: fixed;
      top: 50dvh;
      z-index: 30;
      display: none;
      padding-inline: 0.0625rem;
      pointer-events: none;
      translate: 0 -50%;

      &.is-menu {
        inset-inline-start: calc(
          var(--safe-left) + var(--navbar-width) + var(--page-padding) / 2
        );
      }

      &.is-popup {
        inset-inline-start: calc(
          100% - var(--popup-size) - var(--page-padding) / 2
        );
      }

      &.is-back {
        margin-inline-start: -0.5625rem;
      }

      &.is-forward {
        /* Leaves the place for the arrow of the list */
        margin-inline-start: 0.375rem;
      }

      [data-keyux-arrows~='back'] &.is-back,
      [data-keyux-arrows~='forward'] &.is-forward {
        display: var(--column-arrow-display, none);
      }
    }
  }
</style>
