<script lang="ts">
  import {
    authMessages,
    busy,
    currentPage,
    disableHotkeyHints,
    layoutType,
    type LoadedPopup,
    pages,
    type Popup,
    type PopupName,
    popupsStatus,
    showCrash,
    signOut,
    userId
  } from '@slowreader/core'

  import AboutPage from '../pages/about.svelte'
  import AccountsPage from '../pages/accounts.svelte'
  import AddPage from '../pages/add.svelte'
  import AllFeedsPage from '../pages/all-feeds.svelte'
  import BusyPage from '../pages/busy.svelte'
  import CategoriesPage from '../pages/categories.svelte'
  import CloudPage from '../pages/cloud.svelte'
  import CoachPage from '../pages/coach.svelte'
  import DeadFeedsPage from '../pages/dead-feeds.svelte'
  import ExportPage from '../pages/export.svelte'
  import FatalPage from '../pages/fatal.svelte'
  import FeedsPage from '../pages/feeds/index.svelte'
  import FiltersPage from '../pages/filters.svelte'
  import ForgotPasswordPage from '../pages/forgot-password.svelte'
  import HistoryPage from '../pages/history.svelte'
  import ImportPage from '../pages/import.svelte'
  import InterfacePage from '../pages/interface.svelte'
  import LaterPage from '../pages/later.svelte'
  import MenuPage from '../pages/menu.svelte'
  import NetworkPage from '../pages/network.svelte'
  import PostsPage from '../pages/posts.svelte'
  import ReloginPage from '../pages/relogin.svelte'
  import SignupPage from '../pages/sign-up.svelte'
  import StartPage from '../pages/start.svelte'
  import StoragePage from '../pages/storage.svelte'
  import SuggestionsPage from '../pages/suggestions.svelte'
  import WelcomePage from '../pages/welcome.svelte'
  import AccountPopup from '../popups/account.svelte'
  import CategoryPopup from '../popups/category.svelte'
  import ErrorPopup from '../popups/error.svelte'
  import ExperimentPopup from '../popups/experiment.svelte'
  import ExperimentsPopup from '../popups/experiments.svelte'
  import FeedSettingsPopup from '../popups/feed-settings.svelte'
  import FeedPopup from '../popups/feed.svelte'
  import FeedsPopup from '../popups/feeds.svelte'
  import FilterPopup from '../popups/filter.svelte'
  import LaterPopup from '../popups/later.svelte'
  import LoadingPopup from '../popups/loading.svelte'
  import PasskeyPopup from '../popups/passkey.svelte'
  import PostPopup from '../popups/post.svelte'
  import RefreshPopup from '../popups/refresh.svelte'
  import SessionPopup from '../popups/session.svelte'
  import StatsPopup from '../popups/stats.svelte'
  import UsagePopup from '../popups/usage.svelte'
  import ViewerPopup from '../popups/viewer.svelte'
  import { hotkeysOpened, paletteOpened } from '../stores/keyboard-dialogs.ts'
  import Button from '../ui/button.svelte'
  import ButtonlessHotkeys from '../ui/buttonless-hotkeys.svelte'
  import FocusArrows from '../ui/focus-arrows.svelte'
  import HotkeysList from '../ui/hotkeys-list.svelte'
  import Navbar from '../ui/navbar/index.svelte'
  import NavbarIos from '../ui/navbar/ios.svelte'
  import Page from '../ui/page.svelte'
  import Palette from '../ui/palette.svelte'
  import PopupShadow from '../ui/popup-shadow.svelte'
  import { isIos } from '../wrapper/ios.ts'

  let pageLoading = $derived($currentPage.loading)
  let pageHideBusy = $derived($currentPage.hideBusy)
  let pageHideMenu = $derived($currentPage.hideMenu)

  let showBusy = $derived($busy && !$pageHideBusy)

  let popup = $derived($popupsStatus.last)
  let popupLoading = $derived($popupsStatus.loading)
  let popupNotFound = $derived($popupsStatus.notFound)
  let popupError = $derived($popupsStatus.error)
  let popupOther = $derived($popupsStatus.other)
  let viewer = $derived($popupsStatus.fullscreen)

  function isPopup<Name extends PopupName>(
    opened: LoadedPopup<Popup>,
    name: Name
  ): opened is LoadedPopup<Popup<Name>> {
    return opened.name === name
  }

  /**
   * Type check fails here if some popup is not rendered above.
   */
  function missedPopup(missed: never): never {
    throw new Error(`Unknown popup ${String(missed)}`)
  }
</script>

<svelte:boundary onerror={showCrash}>
  <div class="main_app" inert={!!viewer}>
    {#if $currentPage.route === 'fatal'}
      <FatalPage page={$currentPage} />
    {:else if showBusy || $pageLoading}
      <BusyPage />
    {:else if $currentPage.route === 'relogin'}
      <ReloginPage page={$currentPage} />
    {:else if $currentPage.route === 'fast'}
      <FeedsPage page={$currentPage} />
    {:else if $currentPage.route === 'slow'}
      <FeedsPage page={$currentPage} />
    {:else if $currentPage.route === 'add'}
      <AddPage page={$currentPage} />
    {:else if $currentPage.route === 'categories'}
      <CategoriesPage page={$currentPage} />
    {:else if $currentPage.route === 'allFeeds'}
      <AllFeedsPage page={$currentPage} />
    {:else if $currentPage.route === 'later'}
      <LaterPage page={$currentPage} />
    {:else if $currentPage.route === 'history'}
      <HistoryPage page={$currentPage} />
    {:else if $currentPage.route === 'deadFeeds'}
      <DeadFeedsPage page={$currentPage} />
    {:else if $currentPage.route === 'suggestions'}
      <SuggestionsPage page={$currentPage} />
    {:else if $currentPage.route === 'about'}
      <AboutPage page={$currentPage} />
    {:else if $currentPage.route === 'accounts'}
      <AccountsPage page={$currentPage} />
    {:else if $currentPage.route === 'cloud'}
      <CloudPage page={$currentPage} />
    {:else if $currentPage.route === 'coach'}
      <CoachPage page={$currentPage} />
    {:else if $currentPage.route === 'start'}
      <StartPage page={$currentPage} />
    {:else if $currentPage.route === 'signUp'}
      <SignupPage page={$currentPage} />
    {:else if $currentPage.route === 'forgotPassword'}
      <ForgotPasswordPage page={$currentPage} />
    {:else if $currentPage.route === 'interface'}
      <InterfacePage />
    {:else if $currentPage.route === 'posts'}
      <PostsPage />
    {:else if $currentPage.route === 'filters'}
      <FiltersPage page={$currentPage} />
    {:else if $currentPage.route === 'menu'}
      <MenuPage />
    {:else if $currentPage.route === 'network'}
      <NetworkPage />
    {:else if $currentPage.route === 'storage'}
      <StoragePage page={$currentPage} />
    {:else if $currentPage.route === 'export'}
      <ExportPage page={$currentPage} />
    {:else if $currentPage.route === 'import'}
      <ImportPage page={$currentPage} />
    {:else if $currentPage.route === 'welcome'}
      <WelcomePage page={$currentPage} />
    {:else}
      <Page padding thin title={$currentPage.route}>
        {$currentPage.route}
        <Button onclick={signOut}>{$authMessages.exit}</Button>
      </Page>
    {/if}

    {#if !showBusy && $userId && !$pageHideMenu}
      {#if !$isIos}
        <Navbar />
      {:else if !viewer}
        <NavbarIos />
      {/if}
      <ButtonlessHotkeys />
      {#if $paletteOpened}
        <Palette />
      {/if}
      {#if $hotkeysOpened}
        <HotkeysList />
      {/if}
    {/if}

    {#if $layoutType !== 'mobile'}
      {#each popupOther as i, index (i.uniqueId)}
        <PopupShadow index={popupOther.length - index} />
      {/each}
    {/if}
    {#if popup}
      {#if popupLoading}
        <LoadingPopup {popup} />
      {:else if popupNotFound || popupError}
        <ErrorPopup {popup} />
      {:else if isPopup(popup, 'post')}
        <PostPopup {popup} />
      {:else if isPopup(popup, 'later')}
        <LaterPopup {popup} />
      {:else if isPopup(popup, 'feed')}
        <FeedPopup {popup} />
      {:else if isPopup(popup, 'feedSettings')}
        <FeedSettingsPopup {popup} />
      {:else if isPopup(popup, 'filter')}
        <FilterPopup {popup} />
      {:else if isPopup(popup, 'stats')}
        <StatsPopup {popup} />
      {:else if isPopup(popup, 'refresh')}
        <RefreshPopup />
      {:else if isPopup(popup, 'passkey')}
        <PasskeyPopup {popup} />
      {:else if isPopup(popup, 'account')}
        <AccountPopup {popup} />
      {:else if isPopup(popup, 'session')}
        <SessionPopup {popup} />
      {:else if isPopup(popup, 'category')}
        <CategoryPopup {popup} />
      {:else if isPopup(popup, 'experiments')}
        <ExperimentsPopup {popup} />
      {:else if isPopup(popup, 'experiment')}
        <ExperimentPopup {popup} />
      {:else if isPopup(popup, 'usage')}
        <UsagePopup {popup} />
      {:else if isPopup(popup, 'feeds')}
        <FeedsPopup {popup} />
      {:else}
        {missedPopup(popup)}
      {/if}
    {/if}
  </div>
  {#if viewer}
    <ViewerPopup popup={viewer} />
  {/if}
  {#if !$disableHotkeyHints}
    <FocusArrows />
  {/if}

  {#snippet failed()}
    <FatalPage page={pages.fatal()} />
  {/snippet}
</svelte:boundary>

<style>
  :global {
    .main_app {
      display: contents;
    }
  }
</style>
