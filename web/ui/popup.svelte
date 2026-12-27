<script lang="ts">
  import { mdiChevronLeft, mdiClose } from '@mdi/js'
  import {
    closeLastPopup,
    type FeedValue,
    layoutType,
    pageWarmth,
    readingWarmth,
    commonMessages as t
  } from '@slowreader/core'
  import { flushSync, onMount, type Snippet } from 'svelte'
  import type { Attachment } from 'svelte/attachments'
  import { on } from 'svelte/events'

  import { isIos } from '../wrapper/ios.ts'
  import PopupButton, { type PopupButtonProps } from './popup-button.svelte'
  import PopupIos from './popup-ios.svelte'

  let {
    buttons = [],
    children,
    id,
    reading,
    ...attachments
  }: {
    [attachment: symbol]: Attachment<HTMLDialogElement>
    buttons?: (
      | ''
      | [PopupButtonProps, PopupButtonProps]
      | false
      | null
      | PopupButtonProps
      | undefined
    )[]
    children: Snippet
    id: string
    reading?: FeedValue['reading']
  } = $props()

  let narrow = $state(false)
  let visible = $derived(buttons.filter(i => !!i))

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
    'is-neutral': reading && $readingWarmth[reading] === 'neutral',
    'is-warm': reading && $readingWarmth[reading] === 'warm',
    'popup': true
  }}
  {...attachments}
  data-anchor="popup"
  open
>
  {#if !$isIos}
    <header
      class={{
        'is-neutral': $layoutType !== 'desktop' && $pageWarmth === 'neutral',
        'is-warm': $layoutType !== 'desktop' && $pageWarmth === 'warm',
        'popup_header': true
      }}
    >
      <div class="popup_center">
        <div
          class="popup_other"
          {@attach other => {
            let observer = new ResizeObserver(() => {
              flushSync(() => {
                narrow = false
              })
              narrow = other.scrollWidth > other.clientWidth
            })
            observer.observe(other)
            observer.observe(other.parentElement!)
            return () => {
              observer.disconnect()
            }
          }}
        >
          {#each visible as item (Array.isArray(item) ? item[0].id : item.id)}
            {#if Array.isArray(item)}
              <div class="popup_pair">
                {#each item as button, index (button.id)}
                  <PopupButton
                    {...button}
                    joined={index === 0 ? 'start' : 'end'}
                    {narrow}
                  />
                {/each}
              </div>
            {:else}
              <PopupButton {...item} {narrow} />
            {/if}
          {/each}
        </div>
        <div class="popup_close">
          <PopupButton
            icon={$layoutType === 'mobile' ? mdiChevronLeft : mdiClose}
            iconOnly
            id="close-popup"
            name={$t.closePopup}
            onclick={closeLastPopup}
            tabindex={-1}
            variant="plain"
          />
        </div>
      </div>
    </header>
  {/if}
  <div class="popup_body">
    <div class="popup_content">
      {@render children()}
    </div>
  </div>
  <!-- After the content: Enter on a card moves focus to the first link here,
    but hidden links can’t have it -->
  {#if $isIos}
    <PopupIos buttons={visible} />
  {/if}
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
      padding-inline-end: var(--safe-right);

      @media (--desktop) {
        @mixin background var(--main-land-color);

        z-index: 9;
      }

      @media (--no-desktop) {
        @mixin background var(--land-color);

        z-index: 20;
      }

      @media (--no-mobile) {
        inset-block: 0;
        inset-inline: auto 0;
        align-items: center;
        box-shadow: var(--popup-shadow);
      }

      @media (--mobile) {
        inset: 0;
        padding-inline-start: var(--safe-left);
      }
    }

    .popup_header {
      @media (--desktop) {
        width: stretch;
        max-width: min(
          calc(var(--max-content-width) + 2 * var(--page-padding)),
          var(--popup-size)
        );
      }

      @media (--no-desktop) {
        --current-background: var(--main-land-color);

        position: absolute;
        bottom: 0;
        z-index: 1;
        width: var(--popup-size);
        pointer-events: none;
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

      @media (--no-desktop) {
        box-sizing: border-box;
        gap: 0;
        align-items: center;
        height: var(--toolbar-height);
        padding: 0 var(--toolbar-padding);
        margin: 0;
        scrollbar-width: none;
        background: var(--toolbar-color);
        corner-shape: round;
        border-radius: calc(0.5 * var(--toolbar-height));
        box-shadow: var(--float-box-shadow);
        pointer-events: auto;

        &:not(:has(*)) {
          display: none;
        }
      }
    }

    .popup_pair {
      display: flex;
    }

    .popup_close {
      display: flex;

      @media (--no-desktop) {
        @mixin toolbar-square;

        --toolbar-button-height: var(--toolbar-height);

        margin-inline-end: auto;
        pointer-events: auto;
      }
    }

    .popup_center {
      box-sizing: border-box;
      flex-direction: row-reverse;
      justify-content: space-between;
      max-width: 100%;
      padding: var(--navbar-padding) var(--page-padding);

      @media (--no-desktop) {
        gap: min(0.5rem, 0.02 * var(--popup-size));
        padding: 0.5rem min(1rem, 0.04 * var(--popup-size))
          max(0.5rem, var(--safe-bottom)) min(1rem, 0.04 * var(--popup-size));
      }
    }

    .popup_body {
      position: relative;
      box-sizing: border-box;
      width: stretch;
      height: calc(100% - var(--navbar-height));
      overflow: hidden auto;
      overscroll-behavior-y: contain;

      @media (--no-desktop) {
        /* Joined buttons inside have z-index and must be under the header */
        isolation: isolate;
        height: 100%;
        scroll-padding-bottom: var(--bottom-panel-height);
      }

      @media (--mobile) {
        padding: var(--page-padding);
        padding-bottom: calc(var(--page-padding) + var(--bottom-panel-height));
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
