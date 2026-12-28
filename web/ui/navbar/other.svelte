<script lang="ts">
  import { mdiCheckCircleOutline, mdiRefresh } from '@mdi/js'
  import {
    accountsNeedSignIn,
    FEED_ROUTES,
    isRefreshing,
    pageNames,
    refreshOrOpenPopup,
    refreshStatus,
    refreshTotalProgress,
    router,
    SETTINGS_ROUTES,
    syncStatusType,
    navbarMessages as t
  } from '@slowreader/core'

  import { PAGE_ICONS } from '../../lib/page-icons.ts'
  import { getURL } from '../../stores/url-router.ts'
  import { isIos } from '../../wrapper/ios.ts'
  import Icon from '../icon.svelte'
  import NavbarCategory from './category.svelte'
  import NavbarItem from './item.svelte'
  import NavbarProgress from './progress.svelte'
</script>

{#if $isIos}
  <NavbarItem
    name={$t.refresh}
    dot={$refreshStatus === 'error' || $refreshStatus === 'refreshingError'}
    onclick={refreshOrOpenPopup}
  >
    {#if $isRefreshing}
      <NavbarProgress {...$refreshTotalProgress} />
    {:else}
      <Icon
        path={$refreshStatus === 'done' ? mdiCheckCircleOutline : mdiRefresh}
      />
    {/if}
  </NavbarItem>
{/if}

<NavbarCategory id="other-feeds" name={$t.feeds}>
  {#each FEED_ROUTES as route (route)}
    <NavbarItem
      name={$pageNames[route]}
      current={$router.route === route}
      href={getURL({ params: {}, route })}
      icon={PAGE_ICONS[route]}
    />
  {/each}
</NavbarCategory>

<NavbarCategory id="other-settings" name={$t.settings}>
  {#each SETTINGS_ROUTES as route (route)}
    <NavbarItem
      name={$pageNames[route]}
      current={$router.route === route}
      dot={
        (route === 'cloud' && $syncStatusType === 'error') ||
        (route === 'accounts' && $accountsNeedSignIn)
      }
      href={getURL({ params: {}, route })}
      icon={PAGE_ICONS[route]}
    />
  {/each}
</NavbarCategory>
