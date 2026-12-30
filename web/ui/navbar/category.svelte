<script lang="ts">
  import { mdiChevronDown } from '@mdi/js'
  import {
    closedCategories,
    navbarMessages as t,
    toggleCategory
  } from '@slowreader/core'
  import type { Snippet } from 'svelte'

  import { hotkeyHint, HOTKEYS, menuHotkeys } from '../../lib/hotkeys.ts'
  import { focusGroup } from '../../lib/tab-stop.ts'
  import Clickable from '../clickable.svelte'
  import Icon from '../icon.svelte'

  let {
    children,
    current,
    href,
    id,
    name,
    number
  }: {
    children: Snippet
    current?: boolean
    href?: string
    id: string
    name: string
    number?: number
  } = $props()

  let header = $props.id()

  let closed = $derived(!!href && $closedCategories.has(id))
  let hotkey = $derived(closed ? HOTKEYS.showFeeds : HOTKEYS.hideFeeds)
</script>

<div class={{ 'is-closed': closed, 'navbar-category': true }}>
  {#if href}
    <div id={header} class="navbar-category_header" data-keyux-ignore-hotkeys>
      <Clickable
        class="navbar-category_toggle"
        aria-expanded={!closed}
        aria-keyshortcuts={hotkey}
        aria-label={$t.categoryFeeds({ name })}
        {...focusGroup('none')}
        onclick={(event: MouseEvent) => {
          toggleCategory(id)
          let toggle = event.currentTarget as HTMLElement
          let link = toggle.nextElementSibling as HTMLElement
          link.focus({ preventScroll: true })
        }}
        role="menuitem"
        tabindex={-1}
      >
        <div class="navbar-category_icon">
          <Icon path={mdiChevronDown} />
        </div>
        <div
          class="navbar-category_hotkey"
          {...$hotkeyHint(hotkey, 'corner')}
        ></div>
      </Clickable>
      <Clickable
        class="navbar-category_link"
        aria-controls="page"
        aria-current={current ? 'page' : null}
        aria-expanded={!closed}
        data-keyux-hotkeys={header}
        {href}
        role="menuitem"
        tabindex={-1}
        {...$hotkeyHint(current ? undefined : $menuHotkeys[href], 'inline')}
      >
        <span class="navbar-category_text">{name}</span>
        {#if closed && number}
          <span class="navbar-category_number">{number}</span>
        {/if}
      </Clickable>
    </div>
  {:else}
    <div class="navbar-category_title">
      <span class="navbar-category_text">{name}</span>
    </div>
  {/if}
  {#if !closed}
    <div aria-label={name} role="group">
      {@render children()}
    </div>
  {/if}
</div>

<style lang="postcss">
  :global {
    .navbar-category {
      padding-top: 0.125rem;

      @media (--no-desktop) {
        &:first-child {
          padding-top: 0;
        }
      }
    }

    .navbar-category_header {
      --hint-display: none;

      display: flex;

      &:has(:focus-visible) {
        --hint-display: block;
      }

      @media (--no-desktop) {
        min-height: var(--control-height);
      }
    }

    .navbar-category_toggle {
      @mixin clickable;

      position: relative;
      display: flex;
      flex-shrink: 0;
      align-items: center;
      padding: 0.3125rem 0.5rem 0.125rem 0.625rem;
      color: var(--secondary-text-color);
      border-radius: var(--base-radius);

      &:hover,
      &:focus-visible,
      &:active {
        background: --tune-background(--flat-button);
      }
    }

    .navbar-category_icon {
      width: var(--icon-size);
      height: var(--icon-size);
      transition: rotate var(--simple-time);

      .navbar-category.is-closed & {
        rotate: -90deg;
      }

      .navbar-category_toggle:active & {
        translate: 0 1px;
      }
    }

    .navbar-category_hotkey {
      position: absolute;
      inset-block: 0;
      inset-inline: 0 0.9375rem;
    }

    .navbar-category_link {
      @mixin clickable;

      --hint-display: var(--near-hint-display, none);

      position: relative;
      display: flex;
      flex-grow: 1;
      align-items: center;
      min-width: 0;
      padding: 0.3125rem 0.625rem 0.125rem 0.25rem;
      margin-inline-start: -0.25rem;
      color: var(--secondary-text-color);
      border-radius: var(--base-radius);

      &:hover,
      &:focus-visible,
      &:active {
        background: --tune-background(--flat-button);
      }

      &[aria-current='page'] {
        z-index: 2;
        background: --tune-background(--current);
        box-shadow: var(--current-shadow);
      }

      @media (--desktop) {
        &:active:not([aria-current='page']) {
          box-shadow: var(--pressed-shadow);
        }

        &[aria-current='page'] {
          cursor: default;
        }
      }

      @media (--no-desktop) {
        &:active {
          background: --tune-background(--flat-button);
          box-shadow: var(--pressed-shadow);
        }
      }
    }

    .navbar-category_number {
      order: 1;
      padding-inline-start: 0.5rem;
      margin-inline-end: -0.375rem;
      font: var(--tertiary-font);

      .navbar-category_link:not([aria-current='page']):active & {
        translate: 0 1px;
      }

      @media (--no-desktop) {
        .navbar-category_link:active & {
          translate: 0 1px;
        }
      }
    }

    .navbar-category_title {
      padding: 0.3125rem 0 0.125rem 2.125rem;
      color: var(--secondary-text-color);
    }

    .navbar-category_text {
      display: block;
      flex-grow: 1;
      flex-shrink: 1;
      font: var(--secondary-font);

      .navbar-category_link:not([aria-current='page']):active & {
        translate: 0 1px;
      }

      @media (--no-desktop) {
        .navbar-category_link:active & {
          translate: 0 1px;
        }
      }
    }
  }
</style>
