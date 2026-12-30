<script lang="ts">
  import { floatingMenu, layoutType } from '@slowreader/core'
  import type { Snippet } from 'svelte'
  import type { MouseEventHandler } from 'svelte/elements'

  import { hotkeyHint } from '../../lib/hotkeys.ts'
  import type { PopupLink } from '../../stores/url-router.ts'
  import Clickable from '../clickable.svelte'
  import Icon from '../icon.svelte'
  import NavbarDot from './dot.svelte'

  let {
    anchor,
    children,
    current,
    dot,
    hotkey,
    icon,
    name,
    onclick,
    size = 'inline',
    ...link
  }: Partial<PopupLink> & {
    anchor?: string
    children?: Snippet
    current?: boolean
    dot?: boolean
    hotkey?: string
    icon?: string
    name: string
    onclick?: MouseEventHandler<HTMLAnchorElement | HTMLButtonElement>
    size?: 'icon' | 'inline'
  } = $props()
</script>

<Clickable
  {...link}
  class={{
    'is-floating': $floatingMenu,
    'is-icon': size === 'icon',
    'navbar-button': true
  }}
  aria-current={current ? 'page' : null}
  aria-keyshortcuts={hotkey}
  data-anchor={anchor ?? null}
  {onclick}
  role="menuitem"
  tabindex={-1}
  title={size === 'icon' ? name : null}
>
  <span
    class="navbar-button_cap"
    {...$hotkeyHint(hotkey, $layoutType === 'desktop' ? 'below' : 'above')}
  >
    {#if icon}
      <Icon path={icon} />
    {/if}
    {#if children}
      {@render children()}
    {/if}
    {#if size === 'inline'}
      {name}
    {:else}
      <span class="sr-only">{name}</span>
    {/if}
  </span>
  {#if dot}
    <NavbarDot />
  {/if}
</Clickable>

<style lang="postcss">
  :global {
    .navbar-button {
      @mixin clickable;

      position: relative;
      z-index: 3;
      display: flex;
      justify-content: center;
      width: 50%;
      font: var(--control-font);
      border-radius: var(--base-radius);

      &.is-icon {
        width: var(--control-height);

        @media (--desktop) {
          &:hover:not([aria-current='page']),
          &:active:not([aria-current='page']),
          &:focus-visible:not([aria-current='page']) {
            background: --tune-background(--flat-button --flat-button-hover);
          }
        }
      }

      &[aria-current='page'] {
        cursor: default;
      }

      @media (--desktop) {
        &:active:not([aria-current='page']) {
          background-color: var(--slider-hover-background);
          box-shadow: var(--pressed-shadow);
        }
      }

      @media (--no-desktop) {
        box-sizing: border-box;
        width: auto;
        height: var(--control-height);
        margin-block: auto;
        pointer-events: auto;

        /* Tap on the panel edge must not go to the post under it */
        &::after {
          position: absolute;
          inset: calc(-1 * var(--slider-padding)) 0;
          content: '';
        }

        &.is-icon {
          margin-inline-end: var(--slider-padding);

          &::after {
            inset-inline-end: calc(-1 * var(--slider-padding));
          }
        }

        &:not(.is-icon):first-of-type::after {
          inset-inline-start: calc(-1 * var(--slider-padding));
        }

        &:not(.is-floating) {
          &::after {
            inset-block: -0.375rem;
          }

          &.is-icon {
            margin-inline-end: 0;
          }

          &:active:not([aria-current='page']) {
            box-shadow: var(--pressed-shadow);
          }
        }
      }

      &:hover:not([aria-current='page']),
      &:focus-visible:not([aria-current='page']) {
        background-color: var(--slider-hover-background);
      }
    }

    .navbar-button_cap {
      box-sizing: border-box;
      display: flex;
      gap: 0.25rem;
      align-items: center;
      justify-content: center;
      height: var(--control-height);

      @media (--desktop) {
        .navbar-button:active:not([aria-current='page']) & {
          translate: 0 1px;
        }
      }

      @media (--no-desktop) {
        height: auto;

        .navbar-button:not(.is-icon) & {
          padding-inline: var(--control-padding);
        }
      }
    }
  }
</style>
