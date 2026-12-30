<script lang="ts" module>
  let menuScroll = { fast: 0, slow: 0 }
</script>

<script lang="ts">
  import {
    mdiAccountReactivateOutline,
    mdiBookmarkOutline,
    mdiCheckboxMultipleMarkedOutline,
    mdiLogin,
    mdiReload,
    mdiTextBoxMultipleOutline,
    mdiThumbUp,
    mdiTune
  } from '@mdi/js'
  import {
    accountsMessages as accounts,
    addMessages,
    type FeedsPage,
    hasPersonAvatar,
    isRefreshing,
    laterMessages as later,
    navbarMessages as navbar,
    needUsefulReminder,
    openableMenu,
    organizeMessages as organize,
    refreshPosts,
    refreshProgress,
    router,
    feedsMessages as t,
    visibleSlowMenu,
    welcomeMessages as welcome
  } from '@slowreader/core'
  import { jumpTo } from 'keyux'
  import type { Attachment } from 'svelte/attachments'
  import { on } from 'svelte/events'

  import { HOTKEYS } from '../../lib/hotkeys.ts'
  import { tabStop } from '../../lib/tab-stop.ts'
  import { getPopupLink, getURL } from '../../stores/url-router.ts'
  import Button from '../../ui/button.svelte'
  import FeedLink from '../../ui/feed-link.svelte'
  import FeedStats from '../../ui/feed-stats.svelte'
  import Feed from '../../ui/feed/index.svelte'
  import Loader from '../../ui/loader.svelte'
  import NavbarFast from '../../ui/navbar/fast.svelte'
  import NavbarSlow from '../../ui/navbar/slow.svelte'
  import NavbarSync from '../../ui/navbar/sync.svelte'
  import NextPagination from '../../ui/next-pagination.svelte'
  import Note from '../../ui/note.svelte'
  import NumberPagination from '../../ui/number-pagination.svelte'
  import PageIcon from '../../ui/page-icon.svelte'
  import Page from '../../ui/page.svelte'
  import PullToRefresh from '../../ui/pull-to-refresh.svelte'
  import Stack from '../../ui/stack.svelte'
  import { playHaptic } from '../../wrapper/index.ts'
  import FeedsEmptyPage from './empty.svelte'
  import FeedsFeedPage from './feed.svelte'
  import FeedsListPage from './list.svelte'
  import FeedsLockedPage from './locked.svelte'
  import FeedsWelcomePage from './welcome.svelte'

  let { page }: { page: FeedsPage } = $props()
  let {
    category,
    feed,
    feedStats,
    locked,
    menu,
    ownerToSignIn,
    posts,
    postsLoading
  } = $derived(page)
  let reader = $derived(
    $posts?.name === 'feed' || $posts?.name === 'list' ? $posts : undefined
  )
  let list = $derived(reader?.list)
  let moved = $derived(reader?.moved)
  let dynamic = $derived(reader?.dynamic)
  let userPostUrl = $derived(reader?.userPostUrl)
  let readingPage = $derived(reader?.readingPage)
  let nextPagination = $derived(
    reader?.pagination.type === 'next' ? reader.pagination : undefined
  )
  let hasNext = $derived(nextPagination?.hasNext)
  let nextFrom = $derived(nextPagination?.nextFrom)
  let prevFrom = $derived(nextPagination?.prevFrom)
  let pageNumber = $derived(nextPagination?.page)
  let label = $derived($feed?.title ?? $category?.title)
  let pages = $derived(
    reader?.pagination.type === 'number' ? reader.pagination.pages : undefined
  )

  function readPage(): Promise<void> | undefined {
    playHaptic('read')
    return reader?.readPage()
  }

  // Chromium makes focus after the click visible on any key before `keydown`
  let visibleFocus = false

  function startReading(e: KeyboardEvent): void {
    if (e.key !== 'ArrowDown' || e.isComposing) return
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    if (!reader || $router.popups.length > 0) return
    let focused = document.activeElement
    if (
      focused === document.body ||
      (!visibleFocus && focused?.closest('.navbar'))
    ) {
      e.preventDefault()
      // Menu moves the focus even on prevented event
      e.stopPropagation()
      jumpTo(window, 'page')
    }
  }

  function keepMenuScroll(reading: FeedsPage['reading']): Attachment {
    return element => {
      let main = element.closest('.main')
      if (!main) return
      main.scrollTop = menuScroll[reading]
      // Svelte removes the menu before teardown, so it can’t read the scroll
      let unbind = on(main, 'scroll', () => {
        menuScroll[reading] = main.scrollTop
      })
      return () => {
        unbind()
        main.scrollTop = 0
      }
    }
  }
</script>

<svelte:window
  onfocusin={e => {
    visibleFocus = (e.target as Element).matches(':focus-visible')
  }}
  onkeydowncapture={startReading}
/>

{#if $menu}
  <Page
    padding
    thin
    title={page.reading === 'slow' ? $navbar.slow : $navbar.fast}
  >
    <PullToRefresh />
    {#if page.reading === 'fast'}
      <div
        {@attach keepMenuScroll(page.reading)}
        {@attach tabStop()}
        aria-label={$navbar.fast}
        role="menu"
      >
        <NavbarFast />
      </div>
    {:else if $openableMenu.slow || $visibleSlowMenu.length > 0}
      <div
        {@attach keepMenuScroll(page.reading)}
        {@attach tabStop()}
        aria-label={$navbar.slow}
        role="menu"
      >
        <NavbarSlow />
      </div>
    {:else}
      <PageIcon path={mdiThumbUp}>
        <Stack align="center" gap="l">
          {$welcome.slowEmpty}
          <Stack align="center" reading="slow">
            <Button
              icon={mdiReload}
              loader={$isRefreshing ? $refreshProgress || true : undefined}
              onclick={() => refreshPosts()}
            >
              {$welcome.refresh}
            </Button>
            <Button
              href={getURL('later')}
              icon={mdiBookmarkOutline}
              variant="plain"
            >
              {$later.title}
            </Button>
          </Stack>
        </Stack>
      </PageIcon>
    {/if}
    <NavbarSync />
  </Page>
{:else if $locked.locked}
  <Page padding thin title={$navbar.fast}>
    <FeedsLockedPage {page} />
  </Page>
{:else if $posts?.name === 'welcome'}
  <Page
    padding
    thin
    title={page.reading === 'slow' ? $navbar.slow : $navbar.fast}
  >
    <FeedsWelcomePage reader={$posts} />
  </Page>
{:else}
  <Page
    busy={$postsLoading || !$posts || !!$readingPage}
    title={page.reading === 'slow' ? $navbar.slow : $navbar.fast}
  >
    <PullToRefresh />
    <Stack height="stretch">
      <Stack align="center" justify="space-between" row>
        {#if $feed}
          <FeedLink
            anchor="edit-reader"
            avatar={$feed.avatar}
            avatarRound={hasPersonAvatar($feed.loader)}
            feedId={$feed.id}
            hotkey={HOTKEYS.feed}
            {...getPopupLink($router, 'feed', $feed.url)}
            joined="start"
            title={$feed.title}
          >
            <Button
              hotkey={HOTKEYS.feedSettings}
              {...getPopupLink($router, 'feedSettings', $feed.id)}
              icon={mdiTune}
              joined="end"
              size="icon"
              variant="plain"
            >
              {$organize.settings}
            </Button>
          </FeedLink>
        {:else if $category}
          <FeedLink
            anchor="edit-reader"
            edit={$organize.editCategory}
            hotkey={HOTKEYS.feedSettings}
            {...getPopupLink($router, 'category', $category.id)}
            title={$category.title}
          />
        {:else}
          <div></div>
        {/if}
        {#if $feed && $feedStats}
          <FeedStats
            hotkey={HOTKEYS.feedStats}
            {...getPopupLink($router, 'stats', $feed.id)}
            stats={$feedStats}
            variant="stacked"
          />
        {/if}
      </Stack>
      {#if $ownerToSignIn}
        <Note icon={mdiAccountReactivateOutline} variant="warning">
          {$accounts.deviceSignInMedia({
            service: $addMessages[`${$ownerToSignIn.service}Loader`]
          })}
          <Button
            href={getURL({
              params: { service: $ownerToSignIn.service },
              route: 'accounts'
            })}
            icon={mdiLogin}
            variant="main"
          >
            {$accounts.signInOnDevice}
          </Button>
        </Note>
      {/if}
      {#if $postsLoading || !$posts}
        <Stack height="stretch" justify="center">
          <Loader delayed track="posts" />
        </Stack>
      {:else if $feed && ($posts.name === 'empty' || $list?.length === 0)}
        <Stack align="center">
          <PageIcon path={mdiThumbUp}>
            <Stack align="center" gap="l">
              {$t.feedRead}
              <Stack align="center" reading="slow">
                <Button
                  data-keyux-jump
                  {...getPopupLink($router, 'feed', $feed.url)}
                  icon={mdiTextBoxMultipleOutline}
                >
                  {$t.allPosts}
                </Button>
              </Stack>
            </Stack>
          </PageIcon>
        </Stack>
      {:else if $posts.name === 'empty'}
        <FeedsEmptyPage reader={$posts} />
      {:else if $posts.name === 'feed'}
        <FeedsFeedPage feedUrl={$feed?.url} {label} reader={$posts} />
      {:else}
        <FeedsListPage {label} reader={$posts} />
      {/if}
      {#if $dynamic?.length && $userPostUrl}
        <Feed posts={$dynamic} userPostUrl={$userPostUrl} />
      {/if}
      {#if reader && nextPagination}
        <NextPagination
          loader={!!$readingPage}
          next={$hasNext ? $nextFrom : undefined}
          onread={readPage}
          page={$pageNumber ?? 0}
          prev={$prevFrom}
          useful={$openableMenu.slow && $needUsefulReminder}
        />
      {:else if reader && $pages}
        {#if
          $readingPage ||
          $list?.some(post => !post.read && !$moved?.has(post.id))
        }
          <Button
            alwaysHint
            anchor="read-page"
            aria-controls="page"
            hotkey={HOTKEYS.readPage}
            icon={mdiCheckboxMultipleMarkedOutline}
            loader={$readingPage}
            onclick={readPage}
            size="wide"
            variant={$readingPage ? 'secondary' : 'attention'}
          >
            {#if $pages.hasNext}
              {$t.readPageAndNext}
            {:else}
              {$t.readPage}
            {/if}
          </Button>
        {/if}
        <NumberPagination pages={$pages} />
      {/if}
    </Stack>
  </Page>
{/if}
