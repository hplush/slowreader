import {
  mdiAccountMultiple,
  mdiBookmarkOutline,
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
import type { OtherName } from '@slowreader/core'

export const PAGE_ICONS = {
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
  later: mdiBookmarkOutline,
  network: mdiWifi,
  posts: mdiCardTextOutline,
  storage: mdiDatabaseOutline,
  suggestions: mdiLightbulbOnOutline
} satisfies Record<'later' | OtherName, string>
