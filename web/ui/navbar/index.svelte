<script lang="ts">
  import {
    mdiCheckCircleOutline,
    mdiChevronLeft,
    mdiFood,
    mdiMenu,
    mdiRefresh
  } from '@mdi/js'
  import {
    accountsNeedSignIn,
    backRoute,
    floatingMenu,
    isOtherRoute,
    isRefreshing,
    openRefresh,
    layoutType,
    menuSlider,
    nextMenuRoute,
    previousMenuRoute,
    refreshOrOpenPopup,
    refreshStatus,
    refreshTotalProgress,
    router,
    syncStatusType,
    navbarMessages as t
  } from '@slowreader/core'
  import { jumpTo } from 'keyux'
  import { onMount } from 'svelte'

  import { HOTKEYS } from '../../lib/hotkeys.ts'
  import { tabStop } from '../../lib/tab-stop.ts'
  import { getPopupLink, getURL, openRoute } from '../../stores/url-router.ts'
  import Announce from '../announce.svelte'
  import ColumnArrow from '../column-arrow.svelte'
  import Icon from '../icon.svelte'
  import NavbarBalance from '../navbar/balance.svelte'
  import NavbarButton from '../navbar/button.svelte'
  import NavbarFast from '../navbar/fast.svelte'
  import NavbarFireplace from '../navbar/fireplace.svelte'
  import NavbarOther from '../navbar/other.svelte'
  import NavbarPalette from '../navbar/palette.svelte'
  import NavbarProgress from '../navbar/progress.svelte'
  import NavbarSlow from '../navbar/slow.svelte'
  import NavbarSync from '../navbar/sync.svelte'

  onMount(() => {
    document.documentElement.classList.add('has-navbar')
    return () => {
      document.documentElement.classList.remove('has-navbar')
    }
  })

  let list = $derived($layoutType === 'desktop' ? 'navbar_submenu' : 'page')

  function openNearFeed(e: KeyboardEvent): void {
    if (
      !e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey ||
      e.isComposing ||
      (e.target instanceof Element &&
        e.target.matches('input, select, textarea, [contenteditable]'))
    ) {
      return
    }
    // Mac’s Alt types a symbol instead of a letter
    let key = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : e.code
    let route
    if (key === 'j' || key === 'KeyJ' || key === 'ArrowDown') {
      route = $nextMenuRoute
    } else if (key === 'k' || key === 'KeyK' || key === 'ArrowUp') {
      route = $previousMenuRoute
    }
    if (route) {
      e.preventDefault()
      openRoute({ ...route, popups: [] }, 'push')
      jumpTo(window, 'page')
    }
  }
</script>

<svelte:window onkeydown={openNearFeed} />

<nav
  class={{
    'is-fast': $menuSlider === 'fast',
    'is-floating': $floatingMenu,
    'is-other': $menuSlider === 'other',
    'is-slow': $menuSlider === 'slow',
    'navbar': true
  }}
>
  <div
    class="navbar_main"
    {@attach tabStop(undefined, '[aria-current]')}
    aria-orientation="horizontal"
    role="menu"
  >
    <div class="navbar_refresh">
      {#if $backRoute}
        <NavbarButton
          name={$t.back}
          href={getURL($backRoute)}
          icon={mdiChevronLeft}
          size="icon"
        />
      {:else}
        <NavbarButton
          name={$t.refresh}
          anchor="refresh"
          dot={
            $refreshStatus === 'error' || $refreshStatus === 'refreshingError'
          }
          hotkey={HOTKEYS.refresh}
          {...getPopupLink($router, 'refresh', '1')}
          aria-haspopup={$openRefresh ? 'dialog' : undefined}
          onclick={e => {
            e.preventDefault()
            refreshOrOpenPopup()
          }}
          size="icon"
        >
          {#if $isRefreshing}
            <NavbarProgress {...$refreshTotalProgress} />
          {:else}
            <Icon
              path={
                $refreshStatus === 'done' ? mdiCheckCircleOutline : mdiRefresh
              }
            />
          {/if}
        </NavbarButton>
      {/if}
      {#if $refreshStatus === 'done'}
        <Announce text={$t.refreshingDone} />
      {/if}
      {#if $refreshStatus === 'error' || $refreshStatus === 'refreshingError'}
        <Announce text={$t.refreshingError} />
      {/if}
    </div>
    <div class="navbar_switcher">
      <div class="navbar_gutter"></div>
      <div class="navbar_slider"></div>
      <NavbarButton
        name={$t.slow}
        aria-controls={list}
        current={$router.route === 'slow' || $router.route === 'later'}
        hotkey={HOTKEYS.slow}
        href={getURL('slow')}
      >
        <NavbarFireplace />
      </NavbarButton>
      <NavbarButton
        name={$t.fast}
        aria-controls={list}
        current={$router.route === 'fast'}
        hotkey={HOTKEYS.fast}
        href={getURL('fast')}
        icon={mdiFood}
      />
    </div>
    <NavbarButton
      name={$t.menu}
      aria-controls={list}
      current={isOtherRoute($router)}
      dot={$syncStatusType === 'error' || $accountsNeedSignIn}
      hotkey={HOTKEYS.menu}
      href={$layoutType === 'desktop' ? getURL('add') : getURL('menu')}
      icon={mdiMenu}
      onclick={event => {
        // Page does not take the keyboard focus only if it is in the menu
        event.currentTarget.focus({ focusVisible: event.detail === 0 })
      }}
      size="icon"
    />
  </div>
  <NavbarBalance />
  {#if $layoutType === 'desktop'}
    <div
      id="navbar_submenu"
      class="navbar_submenu"
      {@attach tabStop()}
      aria-label={
        $menuSlider && $t[$menuSlider === 'other' ? 'menu' : $menuSlider]
      }
      role="menu"
    >
      {#if $menuSlider === 'slow'}
        <NavbarSlow />
      {:else if $menuSlider === 'fast'}
        <NavbarFast />
      {:else if $menuSlider === 'other'}
        <NavbarOther />
      {/if}
    </div>
    <div class="navbar_bottom">
      <NavbarSync />
      <NavbarPalette />
    </div>
    <ColumnArrow border="menu" to="forward" />
  {/if}
</nav>

<style lang="postcss">
  :global {
    body {
      background: var(--land-color);
    }

    .navbar {
      position: fixed;
      inset-block: var(--safe-top) var(--safe-bottom);
      inset-inline-start: var(--safe-left);
      box-sizing: border-box;
      display: flex;
      flex-direction: column;

      &:has(:focus-visible) {
        --hint-display: block;
        --column-arrow-display: block;
      }

      @media (--desktop) {
        width: calc(var(--navbar-width) + 0.3125rem);
      }

      @media (--no-desktop) {
        --control-height: var(--toolbar-button-height);
        --slider-padding: var(--toolbar-padding);
        --navbar-gap: min(0.5rem, 0.02 * var(--popup-size));
        --navbar-side-padding: min(1rem, 0.04 * var(--popup-size));

        inset-block: unset;
        bottom: 0;
        inset-inline: 0 auto;
        z-index: 10;
        box-sizing: content-box;
        display: grid;
        grid-template-columns:
          auto minmax(var(--navbar-gap), 1fr) minmax(0, max-content)
          auto;
        width: var(--popup-size);
        padding-inline-start: var(--safe-left);
        pointer-events: none;
      }

      @media (--tablet) {
        width: calc(var(--safe-width) - var(--popup-size));
      }

      @media (--mobile) {
        padding-inline-end: var(--safe-right);
      }

      @media (--no-desktop) {
        &:not(.is-floating) {
          @mixin background var(--main-land-color);

          --control-height: var(--toolbar-height);

          grid-template-columns: auto var(--navbar-gap) minmax(0, 1fr) auto;
          box-shadow: var(--bottom-panel-shadow);
          pointer-events: auto;
        }
      }

      @media (--tablet) {
        &:not(.is-floating) {
          padding-inline-end: calc(var(--popup-size) + var(--safe-right));
        }
      }
    }

    .navbar_main {
      box-sizing: border-box;
      display: flex;
      gap: 0.125rem;
      justify-content: stretch;
      padding: var(--navbar-padding);

      > :last-child {
        --hint-inset: auto 0;
      }

      @media (--no-desktop) {
        --current-background: var(--main-land-color);

        z-index: 2;
        display: grid;
        grid-template-columns: subgrid;
        grid-row: 1;
        grid-column: 1 / -1;
        gap: 0;
        padding: 0.5rem var(--navbar-side-padding)
          max(0.5rem, var(--safe-bottom)) var(--navbar-side-padding);

        .navbar:not(.is-floating) & {
          padding-block: 0.375rem max(0.375rem, var(--safe-bottom));
        }
      }
    }

    .navbar_switcher {
      position: relative;
      display: flex;
      flex-grow: 1;

      @media (--no-desktop) {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        grid-column: 3;

        .navbar.is-floating & {
          padding-block: var(--slider-padding);
          padding-inline-start: var(--slider-padding);
        }

        .navbar:not(.is-floating) & {
          margin-inline-end: var(--slider-padding);
        }
      }
    }

    .navbar_gutter {
      position: absolute;
      inset: -0;
      z-index: 1;
      background: --tune-background(--gutter);
      border-radius: calc(var(--base-radius) + var(--slider-padding));
      box-shadow: var(--field-shadow);
      transition: right var(--simple-time) var(--slide-easing);

      .navbar.is-other & {
        inset-inline-end: calc(
          -1 * var(--slider-padding) - var(--control-height)
        );
      }

      @media (--no-desktop) {
        .navbar.is-floating & {
          inset-inline-end: calc(
            -1 * var(--slider-padding) - var(--control-height)
          );
          background: var(--toolbar-color);
          box-shadow: var(--toolbar-shadow);
        }
      }
    }

    .navbar_slider {
      position: absolute;
      inset-inline-start: var(--slider-padding);
      top: var(--slider-padding);
      bottom: var(--slider-padding);
      z-index: 2;
      display: none;
      width: calc(50% - 2 * var(--slider-padding));
      background: --tune-background(--current);
      border-radius: var(--base-radius);
      box-shadow: var(--navbar-current-shadow);
      transition:
        left var(--simple-time) var(--slide-easing),
        width var(--simple-time) var(--slide-easing);

      .navbar.is-slow & {
        display: block;
      }

      .navbar.is-fast & {
        inset-inline-start: calc(50% + var(--slider-padding));
        display: block;
      }

      .navbar.is-other & {
        inset-inline-start: calc(100% + 2 * var(--slider-padding));
        display: block;
        width: calc(var(--control-height) - 2 * var(--slider-padding));
      }

      @media (--no-desktop) {
        .navbar.is-floating & {
          width: calc(50% - 0.5 * var(--slider-padding));
        }

        .navbar.is-fast.is-floating & {
          inset-inline-start: calc(50% + 0.5 * var(--slider-padding));
        }

        .navbar.is-other.is-floating & {
          inset-inline-start: 100%;
          width: var(--control-height);
        }
      }
    }

    .navbar_refresh {
      position: relative;
      width: var(--control-height);
      height: var(--control-height);

      @media (--no-desktop) {
        .navbar.is-floating & {
          @mixin toolbar-circle;

          --control-height: var(--toolbar-height);
          --slider-padding: 0rem;
        }
      }
    }

    .navbar_submenu {
      position: relative;
      box-sizing: border-box;
      display: flex;
      flex-grow: 1;
      flex-shrink: 1;
      flex-direction: column;
      gap: 0.125rem;
      padding: 0.25rem 0.375rem 2.25rem 0.375rem;
      margin-top: -0.25rem;
      overflow-y: auto;

      /* Focus in the menu moves by ↑ and ↓, so Alt+↑ and Alt+↓ are noise */
      :root:has(:focus-visible) &:not(:has(:focus-visible)) {
        --near-hint-display: block;
      }
    }

    .navbar_bottom {
      display: flex;
      align-items: center;
      padding-bottom: 0.125rem;
    }
  }
</style>
