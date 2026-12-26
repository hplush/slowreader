<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { MouseEventHandler } from 'svelte/elements'

  import Clickable from '../clickable.svelte'
  import Icon from '../icon.svelte'
  import NavbarDot from './dot.svelte'

  let {
    anchor,
    children,
    current,
    dot,
    focusable = false,
    hasSubmenu = false,
    href,
    icon,
    name,
    onclick,
    size = 'inline'
  }: {
    anchor?: string
    children?: Snippet
    current?: boolean
    dot?: boolean
    focusable?: boolean
    hasSubmenu?: false | string
    href?: string
    icon?: string
    name: string
    onclick?: MouseEventHandler<HTMLAnchorElement | HTMLButtonElement>
    size?: 'icon' | 'inline'
  } = $props()
</script>

<Clickable
  class={{
    'is-icon': size === 'icon',
    'navbar-button': true
  }}
  aria-controls={hasSubmenu || null}
  aria-current={current ? 'page' : null}
  aria-haspopup={hasSubmenu ? 'menu' : null}
  data-anchor={anchor ?? null}
  {href}
  {onclick}
  role="menuitem"
  tabindex={current || focusable ? 0 : -1}
  title={size === 'icon' ? name : null}
>
  <span class="navbar-button_cap">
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

        /* Tap area is bigger than the hover background */
        border: var(--slider-padding) solid transparent;
        border-radius: var(--toolbar-button-radius);
        corner-shape: round;
        background-clip: padding-box;
        pointer-events: auto;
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
