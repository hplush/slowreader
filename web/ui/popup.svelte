<script lang="ts">
  import { mdiChevronLeft, mdiClose } from '@mdi/js'
  import {
    closeLastPopup,
    type FeedValue,
    layoutType,
    commonMessages as t,
    themeMode
  } from '@slowreader/core'
  import { flushSync, onMount, type Snippet } from 'svelte'
  import type { Attachment } from 'svelte/attachments'
  import { on } from 'svelte/events'

  import Button from './button.svelte'

  let {
    children,
    header,
    id,
    reading,
    ...attachments
  }: {
    [attachment: symbol]: Attachment<HTMLDialogElement>
    children: Snippet
    header?: Snippet<[boolean]>
    id: string
    reading?: FeedValue['reading']
  } = $props()

  let iconsOnly = $state(false)

  onMount(() => {
    return on(document.body, 'mousedown', e => {
      let clicked = e.target as HTMLElement
      if (!clicked.closest('dialog, a, button, input, select')) {
        on(document.body, 'click', closeLastPopup, { once: true })
      }
    })
  })
</script>

<dialog
  {id}
  class={{
    'is-comfort-mode': reading === 'slow',
    'is-non-comfort-mode': reading === 'fast',
    'popup': true
  }}
  {...attachments}
  data-anchor="popup"
  open
>
  <header
    class={{
      'is-comfort-mode': $layoutType !== 'desktop' && $themeMode !== 'fast',
      'is-non-comfort-mode': $layoutType !== 'desktop' && $themeMode === 'fast',
      'popup_header': true
    }}
  >
    <div class="popup_center">
      <div
        class="popup_other"
        {@attach other => {
          let observer = new ResizeObserver(() => {
            flushSync(() => {
              iconsOnly = false
            })
            iconsOnly = other.scrollWidth > other.clientWidth
          })
          observer.observe(other)
          observer.observe(other.parentElement!)
          return () => {
            observer.disconnect()
          }
        }}
      >
        {#if header}
          {@render header(iconsOnly)}
        {/if}
      </div>
      <Button
        icon={$layoutType !== 'desktop' ? mdiChevronLeft : mdiClose}
        onclick={closeLastPopup}
        size="icon"
        tabindex={-1}
        variant="plain"
      >
        {$t.closePopup}
      </Button>
    </div>
  </header>
  <div class="popup_body">
    <div class="popup_content">
      {@render children()}
    </div>
  </div>
</dialog>

<style lang="postcss">
  :global {
    .popup {
      position: fixed;
      display: flex;
      flex-direction: column;
      width: var(--popup-size);
      height: auto;
      padding-top: var(--safe-top);
      padding-inline-end: var(--safe-side);

      @media (--no-mobile) {
        @mixin background var(--main-land-color);

        inset-block: 0;
        inset-inline: auto 0;
        z-index: 9;
        align-items: center;
        box-shadow: var(--popup-shadow);
      }

      @media (--mobile) {
        @mixin background var(--land-color);

        inset: 0;
        z-index: 20;
        flex-direction: column-reverse;
        padding-inline-start: var(--safe-side);
      }
    }

    .popup_header {
      @media (--no-mobile) {
        width: stretch;
        max-width: min(
          calc(var(--max-content-width) + 2 * var(--page-padding)),
          var(--popup-size)
        );
      }

      @media (--mobile) {
        @mixin background var(--main-land-color);

        height: var(--bottom-panel-height);
        box-shadow: var(--bottom-panel-shadow);
      }
    }

    .popup_center,
    .popup_other {
      display: flex;
      gap: 0.5rem;
    }

    .popup_other {
      flex-shrink: 1;
      min-width: 0;
      padding: 0.3125rem;
      margin: -0.3125rem;
      overflow-x: auto;
    }

    .popup_center {
      box-sizing: border-box;
      flex-direction: row-reverse;
      justify-content: space-between;
      max-width: 100%;
      padding: var(--navbar-padding) var(--page-padding);

      @media (--mobile) {
        align-items: center;
        width: calc(var(--thin-content-width) + 2 * var(--page-padding));
        padding-inline: 1rem;
      }
    }

    .popup_body {
      position: relative;
      box-sizing: border-box;
      width: stretch;
      height: calc(100% - var(--navbar-height));
      overflow: hidden auto;
      overscroll-behavior-y: contain;

      @media (--mobile) {
        height: calc(100% - var(--bottom-panel-height));
        padding: var(--page-padding);
      }
    }

    .popup_content {
      position: relative;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      min-height: 100%;
      padding: var(--page-padding) var(--popup-padding);
      padding-bottom: calc(var(--page-padding) + var(--safe-bottom));

      @media (--tablet) {
        padding-bottom: calc(var(--page-padding) + var(--bottom-panel-height));
      }

      @media (--mobile) {
        padding: 0;
      }
    }
  }
</style>
