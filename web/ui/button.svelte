<script lang="ts" module>
  export type ButtonSize =
    | 'big'
    | 'icon-pill'
    | 'icon'
    | 'inline'
    | 'pill'
    | 'wide'

  export type ButtonVariant =
    | 'attention'
    | 'main'
    | 'plain'
    | 'secondary'
    | 'toolbar-main'
    | 'toolbar-plain'
    | 'toolbar'

  export type ButtonColor = 'accent' | 'dangerous' | 'secondary' | 'success'

  export type ButtonPseudostate =
    | 'active'
    | 'focus-visible'
    | 'hover'
    | undefined
</script>

<script lang="ts">
  import type { Snippet } from 'svelte'
  import type {
    HTMLAnchorAttributes,
    HTMLButtonAttributes,
    MouseEventHandler
  } from 'svelte/elements'

  import { hideIconsOnWrap } from '../lib/wrap.ts'
  import Clickable from './clickable.svelte'
  import Icon from './icon.svelte'
  import Loader from './loader.svelte'

  let {
    anchor,
    children,
    color,
    disabled,
    icon,
    joined,
    loader,
    onclick,
    pseudostate,
    size = 'inline',
    variant = 'secondary',
    ...props
  }: (
    | ({ href: string } & HTMLAnchorAttributes)
    | ({ href?: undefined } & HTMLButtonAttributes)
  ) & {
    anchor?: string
    children: Snippet
    color?: ButtonColor
    disabled?: boolean
    icon?: string
    joined?: 'end' | 'middle' | 'start' | undefined
    loader?: boolean | number | string
    onclick?: MouseEventHandler<HTMLAnchorElement | HTMLButtonElement>
    pseudostate?: ButtonPseudostate
    size?: ButtonSize
    variant?: ButtonVariant
  } = $props()

  let title = $state('')
  let iconOnly = $derived(size === 'icon' || size === 'icon-pill')
</script>

<Clickable
  {...props}
  class={{
    'button': true,
    'is-attention': variant === 'attention',
    'is-big': size === 'big',
    'is-color-accent': color === 'accent',
    'is-color-dangerous': color === 'dangerous',
    'is-color-secondary': color === 'secondary',
    'is-color-success': color === 'success',
    'is-icon': size === 'icon',
    'is-icon-pill': size === 'icon-pill',
    'is-joined-end': joined === 'end',
    'is-joined-middle': joined === 'middle',
    'is-joined-start': joined === 'start',
    'is-loader': !!loader,
    'is-main': variant === 'main',
    'is-pill': size === 'pill' || size === 'icon-pill',
    'is-plain': variant === 'plain',
    'is-pseudo-active': pseudostate === 'active',
    'is-pseudo-focus-visible': pseudostate === 'focus-visible',
    'is-pseudo-hover': pseudostate === 'hover',
    'is-secondary': variant === 'secondary',
    'is-toolbar': variant === 'toolbar',
    'is-toolbar-main': variant === 'toolbar-main',
    'is-toolbar-plain': variant === 'toolbar-plain',
    'is-wide': size === 'wide' || size === 'big'
  }}
  data-anchor={anchor ?? null}
  disabled={!!loader || !!disabled}
  {onclick}
  title={iconOnly ? title : undefined}
>
  <span class="button_loader">
    {#if loader}
      <Loader
        delayed
        label={typeof loader === 'string' ? loader : undefined}
        track="button"
        value={typeof loader === 'number' ? loader : undefined}
        variant={
          variant === 'main' || variant === 'toolbar-main' ? 'accent' : 'auto'
        }
      />
    {/if}
  </span>
  <span
    class="button_cap"
    {@attach !!icon && !iconOnly && hideIconsOnWrap('.button_text')}
    aria-hidden={!!loader}
  >
    {#if icon}
      <span class="button_icon">
        <Icon path={icon} />
      </span>
    {/if}
    <span
      class={{ 'button_text': true, 'sr-only': iconOnly }}
      {@attach span => {
        if (iconOnly) {
          title = span.textContent.trim() || ''
        }
      }}
    >
      {@render children()}
    </span>
  </span>
</Clickable>

<style lang="postcss">
  :global {
    .button {
      @mixin clickable;

      position: relative;
      display: inline-block;
      font: var(--control-font);
      border-radius: var(--base-radius);

      &&:active {
        box-shadow: var(--pressed-shadow);
      }

      &.is-loader {
        transition:
          background 0s 100ms,
          box-shadow 0s 100ms,
          color 0s 100ms;
      }

      &.is-wide {
        flex-shrink: 1;
        width: stretch;
      }

      &.is-pill {
        font: var(--control-secondary-font);
        border-radius: 0.75rem;
        corner-shape: round;
      }

      &:is(.is-joined-start, .is-joined-middle, .is-joined-end) {
        align-self: stretch;
      }

      &:is(.is-joined-middle, .is-joined-end) {
        /* Covers the border of the previous button to not have a double one */
        margin-inline-start: calc(-1 * var(--min-size));
      }

      &.is-joined-start {
        z-index: 1;
        border-start-end-radius: 0;
        border-end-end-radius: 0;
      }

      &.is-joined-middle {
        border-radius: 0;
      }

      &.is-joined-end {
        border-start-start-radius: 0;
        border-end-start-radius: 0;
      }

      &:is(.is-main, .is-toolbar-main) {
        color: var(--text-on-accent-color);
        background: var(--accent-color);
        box-shadow: var(--hard-button-shadow);

        &:hover:not([aria-disabled='true']),
        &:active:not([aria-disabled='true']),
        &:focus-visible {
          background: --tune-color(--accent-color, --button-hover);
        }
      }

      &.is-attention {
        background: --tune-background(--current);
        box-shadow: var(--soft-button-shadow);

        &:hover:not([aria-disabled='true']),
        &:active:not([aria-disabled='true']),
        &:focus-visible {
          background: --tune-background(--current --flat-button-hover);
        }
      }

      &:is(.is-secondary, .is-toolbar) {
        color: var(--text-color);
        background: --tune-background(--flat-button);
        box-shadow: var(--flat-control-shadow);

        &:hover:not([aria-disabled='true']),
        &:active:not([aria-disabled='true']),
        &:focus-visible {
          background: --tune-background(--flat-button --flat-button-hover);
        }

        &.is-color-dangerous {
          background: --tune-background(--flat-button --colorize, --dangerous);
          box-shadow: var(--flat-dangerous-shadow);

          &:hover:not([aria-disabled='true']),
          &:active:not([aria-disabled='true']),
          &:focus-visible {
            background: --tune-background(
              --flat-button --flat-button-hover --colorize,
              --dangerous
            );
          }
        }

        &.is-color-success {
          background: --tune-background(--flat-button --colorize, --good);
          box-shadow: var(--flat-success-shadow);

          &:hover:not([aria-disabled='true']),
          &:active:not([aria-disabled='true']),
          &:focus-visible {
            background: --tune-background(
              --flat-button --flat-button-hover --colorize,
              --good
            );
          }
        }

        &.is-icon[aria-pressed='true'] {
          background: --tune-background(--current);

          &:not(:active) {
            box-shadow: var(--field-shadow);
          }

          &:hover:not([aria-disabled='true']),
          &:active:not([aria-disabled='true']),
          &:focus-visible {
            background: --tune-background(--current --flat-button-hover);
          }

          &.is-color-dangerous {
            background: --tune-background(
              --current-tinted --colorize,
              --dangerous
            );

            &:hover:not([aria-disabled='true']),
            &:active:not([aria-disabled='true']),
            &:focus-visible {
              background: --tune-background(
                --current-tinted --flat-button-hover --colorize,
                --dangerous
              );
            }
          }

          &.is-color-success {
            background: --tune-background(--current-tinted --colorize, --good);

            &:hover:not([aria-disabled='true']),
            &:active:not([aria-disabled='true']),
            &:focus-visible {
              background: --tune-background(
                --current-tinted --flat-button-hover --colorize,
                --good
              );
            }
          }
        }
      }

      &:is(.is-plain, .is-toolbar-plain) {
        color: var(--text-color);
        background: transparent;

        &:hover:not([aria-disabled='true']),
        &:active:not([aria-disabled='true']),
        &:focus-visible {
          background: --tune-background(--flat-button --flat-button-hover);
        }

        &.is-color-dangerous {
          &:hover:not([aria-disabled='true']),
          &:active:not([aria-disabled='true']),
          &:focus-visible {
            background: --tune-background(
              --flat-button --flat-button-hover --colorize,
              --dangerous
            );
          }
        }

        &.is-color-success {
          &:hover:not([aria-disabled='true']),
          &:active:not([aria-disabled='true']),
          &:focus-visible {
            background: --tune-background(
              --flat-button --flat-button-hover --colorize,
              --good
            );
          }
        }

        &.is-color-secondary {
          &:hover:not([aria-disabled='true']),
          &:active:not([aria-disabled='true']),
          &:focus-visible {
            color: var(--text-color);
          }
        }
      }

      &.is-color-success {
        color: var(--success-text-color);
      }

      &.is-color-dangerous {
        color: var(--dangerous-text-color);
      }

      &.is-color-accent {
        color: var(--accent-text-color);
      }

      &.is-color-secondary {
        color: var(--secondary-text-color);
      }

      &[aria-disabled='true']:not(.is-loader) {
        opacity: 60%;
      }

      @media (--no-desktop) {
        &:is(.is-toolbar, .is-toolbar-main, .is-toolbar-plain) {
          corner-shape: round;
          border-radius: var(--toolbar-button-radius);

          &:not([aria-pressed='true']),
          &.is-icon[aria-pressed='true']:not(:active) {
            box-shadow: none;
          }
        }

        &.is-toolbar:not([aria-pressed='true']) {
          background: transparent;

          &:hover:not([aria-disabled='true']),
          &:active:not([aria-disabled='true']),
          &:focus-visible {
            background: var(--slider-hover-background);
          }
        }

        &.is-toolbar-plain {
          &:active:not([aria-disabled='true']) {
            background: transparent;
          }

          &:hover:not([aria-disabled='true']),
          &:focus-visible {
            background: var(--slider-hover-background);
          }
        }
      }
    }

    .button_cap {
      box-sizing: border-box;
      display: flex;
      gap: var(--control-gap);
      align-items: center;
      justify-content: center;
      min-height: var(--control-height);
      padding: 0.4rem var(--control-padding);

      .button:active:not([aria-disabled='true']) & {
        translate: 0 1px;
      }

      .button:is(.is-joined-start, .is-joined-middle, .is-joined-end) & {
        height: 100%;
      }

      .button.is-icon & {
        width: var(--control-height);
        padding: 0;
        text-align: center;
      }

      .button.is-big & {
        min-height: calc(1.3 * var(--control-height));
        padding-inline: 0.625rem;
      }

      .button.is-pill & {
        min-height: 1.562rem;
        padding: 0.25rem 0.5rem;

        &:has(svg) {
          padding-inline-start: 0.375rem;
        }
      }

      .button.is-icon-pill && {
        padding-inline-end: 0.375rem;
      }

      .button.is-loader & {
        opacity: 0%;
        transition: opacity 0s 100ms;
      }

      @media (--no-desktop) {
        .button:is(.is-toolbar, .is-toolbar-main, .is-toolbar-plain) & {
          min-height: var(--toolbar-button-height);
          corner-shape: inherit;
          border-radius: inherit;
        }

        .button:is(.is-toolbar, .is-toolbar-main, .is-toolbar-plain).is-icon & {
          width: var(--toolbar-button-height);
        }

        .button:is(.is-toolbar, .is-toolbar-main, .is-toolbar-plain):active & {
          background: var(--toolbar-pressed-color);
          translate: none;
        }
      }
    }

    .button_icon {
      display: contents;

      .button_cap.is-iconless & {
        display: none;
      }
    }

    .button_text {
      flex-shrink: 1;
      overflow-wrap: anywhere;
    }

    .button_loader {
      position: absolute;
      inset: 0 0.625rem;
      display: flex;
      align-items: center;
      justify-content: center;

      .button:active & {
        translate: 0 1px;
      }
    }
  }
</style>
