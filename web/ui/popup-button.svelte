<script lang="ts" module>
  import type { Attachment } from 'svelte/attachments'

  import type { PopupLink } from '../stores/url-router.ts'

  interface SiteLink {
    'aria-controls'?: undefined
    'href': string
  }

  export type PopupButtonProps = {
    color?: 'accent' | 'dangerous' | 'success'
    disabled?: boolean
    hideFirst?: boolean
    hold?: {
      attach: Attachment<HTMLElement>
      name: string
      onclick: () => void
    }
    hotkey?: string
    icon: string
    iconOnly?: 'if-narrow' | boolean
    id: string
    loader?: boolean
    name: string
    pressed?: boolean
    variant?: 'main' | 'plain' | 'secondary'
  } & (
    | ({ onclick?: undefined } & (PopupLink | SiteLink))
    | { 'aria-controls'?: undefined; 'href'?: undefined; 'onclick': () => void }
  )
</script>

<script lang="ts">
  import { hotkeyHint } from '../lib/hotkeys.ts'
  import { hideIconsOnWrap } from '../lib/wrap.ts'
  import Clickable from './clickable.svelte'
  import Icon from './icon.svelte'
  import Loader from './loader.svelte'

  let {
    color,
    disabled,
    hold,
    hotkey,
    href,
    icon,
    iconOnly = false,
    id,
    joined,
    loader = false,
    name,
    narrow = false,
    onclick,
    pressed,
    tabindex,
    variant = 'secondary',
    ...link
  }: {
    joined?: 'end' | 'start'
    narrow?: boolean
    tabindex?: number
  } & PopupButtonProps = $props()

  let short = $derived(iconOnly === 'if-narrow' ? narrow : iconOnly)

  // Long press can change the button, like to “Copied”. Without $derived Svelte
  // would restart `hold`, and lifting the finger would also click the button.
  let sameHold = $derived(hold?.attach)
</script>

<Clickable
  {...link}
  class={{
    'is-color-accent': color === 'accent',
    'is-color-dangerous': color === 'dangerous',
    'is-color-success': color === 'success',
    'is-joined-end': joined === 'end',
    'is-joined-start': joined === 'start',
    'is-loader': loader,
    'is-main': variant === 'main',
    'is-plain': variant === 'plain',
    'is-secondary': variant === 'secondary',
    'is-short': short,
    'popup-button': true
  }}
  aria-keyshortcuts={hotkey}
  aria-pressed={pressed}
  data-anchor={id}
  disabled={loader || !!disabled}
  {href}
  {onclick}
  {tabindex}
  target={href && !link['aria-controls'] ? '_blank' : undefined}
  title={short ? name : undefined}
  {@attach sameHold}
>
  {#if loader}
    <span class="popup-button_loader">
      <Loader
        delayed
        track="popup-button"
        variant={variant === 'main' ? 'accent' : 'auto'}
      />
    </span>
  {/if}
  <span
    class="popup-button_cap"
    {@attach !short && hideIconsOnWrap('.popup-button_text')}
    aria-hidden={loader}
    {...$hotkeyHint(hotkey, 'corner')}
  >
    <span class="popup-button_icon">
      <Icon path={icon} />
    </span>
    <span class={{ 'popup-button_text': true, 'sr-only': short }}>{name}</span>
  </span>
</Clickable>

<style lang="postcss">
  :global {
    .popup-button {
      @mixin clickable;

      --popup-button-background: transparent;

      position: relative;
      display: inline-block;
      font: var(--control-font);
      background: var(--popup-button-background);

      &:hover:not([aria-disabled='true']),
      &:active:not([aria-disabled='true']),
      &:focus-visible {
        background: --tune-color(
          --popup-button-background,
          --flat-button-hover
        );
      }

      &.is-secondary[aria-pressed='true'] {
        --popup-button-background: --tune-background(--current);
      }

      &.is-color-accent {
        color: var(--accent-text-color);
      }

      &.is-color-dangerous {
        color: var(--dangerous-text-color);

        &[aria-pressed='true'] {
          --popup-button-background: --tune-background(
            --current-tinted --colorize,
            --dangerous
          );
        }
      }

      &.is-color-success {
        color: var(--success-text-color);

        &[aria-pressed='true'] {
          --popup-button-background: --tune-background(
            --current-tinted --colorize,
            --good
          );
        }
      }

      &.is-main {
        --popup-button-background: var(--accent-color);

        color: var(--text-on-accent-color);

        &:hover:not([aria-disabled='true']),
        &:active:not([aria-disabled='true']),
        &:focus-visible {
          background: --tune-color(--accent-color, --button-hover);
        }
      }

      &:is(.is-joined-start, .is-joined-end) {
        align-self: stretch;
      }

      &.is-joined-start {
        z-index: 1;
      }

      &.is-joined-end {
        /* Covers the border of the previous button to not have a double one */
        margin-inline-start: calc(-1 * var(--min-size));
      }

      &.is-loader {
        transition:
          background 0s 100ms,
          box-shadow 0s 100ms,
          color 0s 100ms;
      }

      &[aria-disabled='true']:not(.is-loader) {
        opacity: 60%;
      }

      @media (--desktop) {
        border-radius: var(--base-radius);

        &.is-secondary {
          --popup-button-background: --tune-background(--flat-button);

          box-shadow: var(--flat-control-shadow);
        }

        &.is-main {
          box-shadow: var(--hard-button-shadow);
        }

        &.is-plain:hover:not([aria-disabled='true']),
        &.is-plain:active:not([aria-disabled='true']),
        &.is-plain:focus-visible {
          background: --tune-background(--flat-button --flat-button-hover);
        }

        &:active {
          box-shadow: var(--pressed-shadow);
        }

        &.is-color-dangerous {
          --popup-button-background: --tune-background(
            --flat-button --colorize,
            --dangerous
          );

          box-shadow: var(--flat-dangerous-shadow);
        }

        &.is-color-success {
          --popup-button-background: --tune-background(
            --flat-button --colorize,
            --good
          );

          box-shadow: var(--flat-success-shadow);
        }

        &[aria-pressed='true']:not(:active) {
          box-shadow: var(--field-shadow);
        }

        &.is-joined-start {
          border-start-end-radius: 0;
          border-end-end-radius: 0;
        }

        &.is-joined-end {
          border-start-start-radius: 0;
          border-end-start-radius: 0;
        }
      }

      @media (--no-desktop) {
        corner-shape: round;
        border-radius: var(--toolbar-button-radius);

        &.is-color-accent[aria-pressed='true'] {
          --popup-button-background: --tune-background(
            --current-tinted --colorize,
            --accent
          );
        }

        &:not(.is-main, [aria-pressed='true']) {
          &:hover:not([aria-disabled='true']),
          &:focus-visible {
            background: var(--slider-hover-background);
          }
        }

        &.is-secondary:active:not([aria-pressed='true']) {
          background: var(--slider-hover-background);
        }
      }
    }

    .popup-button_cap {
      box-sizing: border-box;
      display: flex;
      gap: var(--control-gap);
      align-items: center;
      justify-content: center;
      padding: 0.4rem var(--control-padding);

      .popup-button.is-short & {
        padding: 0;
        text-align: center;
      }

      .popup-button:is(.is-joined-start, .is-joined-end) & {
        height: 100%;
      }

      .popup-button.is-loader & {
        opacity: 0%;
        transition: opacity 0s 100ms;
      }

      @media (--desktop) {
        min-height: var(--control-height);

        .popup-button.is-short & {
          width: var(--control-height);
        }

        .popup-button:active & {
          translate: 0 1px;
        }
      }

      @media (--no-desktop) {
        min-height: var(--toolbar-button-height);
        corner-shape: inherit;
        border-radius: inherit;

        .popup-button.is-short & {
          width: var(--toolbar-button-height);
        }

        .popup-button:active & {
          background: var(--toolbar-pressed-color);
        }
      }
    }

    .popup-button_icon {
      display: contents;

      .popup-button_cap.is-iconless & {
        display: none;
      }
    }

    .popup-button_text {
      flex-shrink: 1;
      overflow-wrap: anywhere;
    }

    .popup-button_loader {
      position: absolute;
      inset: 0 0.625rem;
      display: flex;
      align-items: center;
      justify-content: center;

      .popup-button.is-short & {
        inset-inline: 0.375rem;
      }
    }
  }
</style>
