<script lang="ts">
  import {
    mdiAccountMultiple,
    mdiCardTextOutline,
    mdiCloudSync,
    mdiDatabaseOutline,
    mdiExport,
    mdiFileTree,
    mdiFilterOutline,
    mdiHeadHeartOutline,
    mdiHistory,
    mdiImport,
    mdiInformationOutline,
    mdiLightbulbOnOutline,
    mdiPalette,
    mdiPlusCircleOutline,
    mdiRss,
    mdiRssOff,
    mdiWifi
  } from '@mdi/js'
  import {
    accountsNeedSignIn,
    FEED_ROUTES,
    type OtherName,
    pageNames,
    router,
    SETTINGS_ROUTES,
    syncStatusType,
    navbarMessages as t
  } from '@slowreader/core'

  import { getURL } from '../../stores/url-router.ts'
  import NavbarCategory from './category.svelte'
  import NavbarItem from './item.svelte'

  const ICONS = {
    about: mdiInformationOutline,
    accounts: mdiAccountMultiple,
    add: mdiPlusCircleOutline,
    allFeeds: mdiRss,
    categories: mdiFileTree,
    cloud: mdiCloudSync,
    coach: mdiHeadHeartOutline,
    deadFeeds: mdiRssOff,
    export: mdiExport,
    filters: mdiFilterOutline,
    history: mdiHistory,
    import: mdiImport,
    interface: mdiPalette,
    network: mdiWifi,
    posts: mdiCardTextOutline,
    storage: mdiDatabaseOutline,
    suggestions: mdiLightbulbOnOutline
  } satisfies Record<OtherName, string>
</script>

<NavbarCategory id="other-feeds" name={$t.feeds}>
  {#each FEED_ROUTES as route (route)}
    <NavbarItem
      name={$pageNames[route]}
      current={$router.route === route}
      href={getURL({ params: {}, route })}
      icon={ICONS[route]}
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
      icon={ICONS[route]}
    />
  {/each}
</NavbarCategory>
