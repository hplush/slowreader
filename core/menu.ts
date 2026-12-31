import {
  createStorageReducer,
  type CrossTabClient,
  type StorageReducer
} from '@logux/client'
import { parseCrdtRows } from '@logux/client/db'
import { persistentAtom } from '@nanostores/persistent'
import {
  atom,
  computed,
  effect,
  keepMount,
  type ReadableAtom
} from 'nanostores'

import { busyDuring } from './busy.ts'
import { client, onClient } from './client.ts'
import { getEnvironment, layoutType } from './environment.ts'
import type { FilterValue } from './filter.ts'
import { laterCount } from './later.ts'
import { textOf, waitLoading } from './lib/stores.ts'
import { hasPersonAvatar } from './loader/index.ts'
import { commonMessages, navbarMessages } from './messages/index.ts'
import {
  type ParamlessRouteName,
  type Route,
  type RouteName,
  type Routes,
  router
} from './router.ts'
import {
  accountsTable,
  categoriesTable,
  feedsTable,
  filtersTable,
  GENERAL_CATEGORY,
  getCrdt,
  lazyDbQuery,
  getTableActions
} from './schema.ts'
import { hasCloud, showReadFeeds } from './settings.ts'

export const FEED_ROUTES = [
  'add',
  'allFeeds',
  'categories',
  'suggestions',
  'deadFeeds',
  'history',
  'import',
  'export'
] as const satisfies RouteName[]

export const SETTINGS_ROUTES = [
  'coach',
  'interface',
  'posts',
  'filters',
  'network',
  'accounts',
  'cloud',
  'storage',
  'about'
] as const satisfies RouteName[]

export type OtherName =
  | (typeof FEED_ROUTES)[number]
  | (typeof SETTINGS_ROUTES)[number]

export const pageNames = computed(
  [navbarMessages, hasCloud],
  (t, cloud): Record<OtherName, string> => ({
    ...t,
    cloud: cloud ? t.cloudAccount : t.cloudBackup,
    storage: cloud ? t.storage : t.storageAndSignOut
  })
)

const FEEDS = new Set<RouteName>(FEED_ROUTES)

const SETTINGS = new Set<RouteName>(SETTINGS_ROUTES)

export function isOtherRoute(route: Route): boolean {
  return (
    route.route === 'menu' ||
    SETTINGS.has(route.route) ||
    FEEDS.has(route.route)
  )
}

export const menuSlider = computed(
  router,
  (route): 'fast' | 'other' | 'slow' | undefined => {
    if (route.route === 'slow' || route.route === 'later') {
      return 'slow'
    } else if (route.route === 'fast') {
      return 'fast'
    } else if (isOtherRoute(route)) {
      return 'other'
    }
  }
)

export interface MenuItem {
  id: string
  /**
   * Empty for the general category: its title is localized,
   * so it is taken from `commonMessages` in the render.
   */
  title: string
}

export type MenuFeed = MenuItem & { avatar?: string; round?: true }

export type SlowMenu = [MenuItem, [MenuFeed, number][]][]

type UnreadCount = {
  accountId: null | string
  feedId: null | string
  reading: 'fast' | 'slow'
  unread: number
}

type UnreadCounts = { fast: Map<string, number>; slow: Map<string, number> }

/**
 * Sorted `[id, title]` pairs of categories or of feeds.
 */
type Sorted = [string, string][]

/**
 * The menu structure reduced from the log to not rebuild and re-sort
 * everything on every change in the database.
 *
 * Posts are not here: their actions have only IDs, so counting unread posts
 * would need an index of all posts in `localStorage`. Unread counts come
 * from SQL.
 */
interface MenuState {
  /**
   * Account’s own posts are always fast.
   */
  accounts: Record<string, [categoryId: string, reading: 'fast' | 'slow']>
  avatars: Record<string, string>
  categories: Sorted
  /**
   * Feeds without own category or reading take them from the account.
   */
  feedAccount: Record<string, string>
  feedCategory: Record<string, string>
  feedReading: Record<string, 'fast' | 'slow'>
  feeds: Sorted
  filters: Record<string, [feedId: string, action: FilterValue['action']]>
  round: Record<string, true>
}

const EMPTY: MenuState = {
  accounts: {},
  avatars: {},
  categories: [],
  feedAccount: {},
  feedCategory: {},
  feedReading: {},
  feeds: [],
  filters: {},
  round: {}
}

const REDUCER = 'slowreader:menu'

/**
 * The server re-sends the actions, which the client did not confirm as
 * received, and their bodies are not in the log anymore to be ignored
 * as duplicates, so creation must be idempotent.
 */
function insert(list: Sorted, id: string, title: string): Sorted {
  let sorted = remove(list, id)
  let low = 0
  let high = sorted.length
  while (low < high) {
    let middle = (low + high) >> 1
    if (sorted[middle]![1].localeCompare(title) <= 0) {
      low = middle + 1
    } else {
      high = middle
    }
  }
  return sorted.toSpliced(low, 0, [id, title])
}

function remove(list: Sorted, id: string): Sorted {
  let index = list.findIndex(item => item[0] === id)
  return index === -1 ? list : list.toSpliced(index, 1)
}

function rename(list: Sorted, id: string, title: string): Sorted {
  let index = list.findIndex(item => item[0] === id)
  if (index === -1 || list[index]![1] === title) {
    return list
  } else {
    return insert(list.toSpliced(index, 1), id, title)
  }
}

/**
 * Returns `true` if the record was changed.
 */
function setOrDelete<Value>(
  record: Record<string, Value>,
  id: string,
  value: null | undefined | Value
): boolean {
  if (value === undefined) return false
  if (value === null) {
    if (!(id in record)) return false
    delete record[id]
  } else {
    if (record[id] === value) return false
    record[id] = value
  }
  return true
}

function createMenuReducer(logux: CrossTabClient): StorageReducer<MenuState> {
  let reducer = createStorageReducer<MenuState>(
    logux,
    REDUCER,
    // Increase it on any change in the reducer’s logic or in `MenuState`
    // to rebuild the menu from the log
    7,
    EMPTY,
    {
      decode(str) {
        return JSON.parse(str) as MenuState
      },
      encode(state) {
        return JSON.stringify(state)
      },
      // The menu has no posts: their actions have only IDs
      repeat: () =>
        getTableActions(['accounts', 'categories', 'feeds', 'filters']),
      storage: getEnvironment().persistentStore
    }
  )

  reducer.type(accountsTable.created, (state, action) => {
    let accounts = { ...state.accounts }
    for (let [id, fields] of parseCrdtRows(action)) {
      accounts[id] = [
        fields.categoryId ?? GENERAL_CATEGORY,
        fields.reading ?? 'fast'
      ]
    }
    return { ...state, accounts }
  })

  reducer.type(accountsTable.changed, (state, action) => {
    let { categoryId, reading } = action.fields
    if (typeof categoryId === 'undefined' && typeof reading === 'undefined') {
      return state
    }
    let accounts = { ...state.accounts }
    for (let [id] of parseCrdtRows(action)) {
      let account = accounts[id]
      if (account) {
        accounts[id] = [categoryId ?? account[0], reading ?? account[1]]
      }
    }
    return { ...state, accounts }
  })

  reducer.type(accountsTable.deleted, (state, action) => {
    let accounts = { ...state.accounts }
    for (let [id] of parseCrdtRows(action)) delete accounts[id]
    return { ...state, accounts }
  })

  reducer.type(categoriesTable.created, (state, action) => {
    let categories = state.categories
    for (let [id, fields] of parseCrdtRows(action)) {
      categories = insert(categories, id, fields.title)
    }
    return { ...state, categories }
  })

  reducer.type(categoriesTable.changed, (state, action) => {
    let title = action.fields.title
    if (typeof title === 'undefined') return state
    let categories = state.categories
    for (let [id] of parseCrdtRows(action)) {
      categories = rename(categories, id, title)
    }
    return categories === state.categories ? state : { ...state, categories }
  })

  reducer.type(categoriesTable.deleted, (state, action) => {
    let categories = state.categories
    for (let [id] of parseCrdtRows(action)) {
      categories = remove(categories, id)
    }
    return categories === state.categories ? state : { ...state, categories }
  })

  reducer.type(feedsTable.created, (state, action) => {
    let avatars = { ...state.avatars }
    let feedAccount = { ...state.feedAccount }
    let feedCategory = { ...state.feedCategory }
    let feedReading = { ...state.feedReading }
    let feeds = state.feeds
    let round = { ...state.round }
    for (let [id, fields] of parseCrdtRows(action)) {
      feeds = insert(feeds, id, fields.title)
      setOrDelete(feedAccount, id, fields.accountId)
      setOrDelete(feedCategory, id, fields.categoryId)
      setOrDelete(feedReading, id, fields.reading)
      setOrDelete(avatars, id, fields.avatar)
      if (hasPersonAvatar(fields.loader)) round[id] = true
    }
    return {
      ...state,
      avatars,
      feedAccount,
      feedCategory,
      feedReading,
      feeds,
      round
    }
  })

  reducer.type(feedsTable.changed, (state, action) => {
    let { accountId, avatar, categoryId, reading, title } = action.fields
    if (
      typeof accountId === 'undefined' &&
      typeof avatar === 'undefined' &&
      typeof categoryId === 'undefined' &&
      typeof reading === 'undefined' &&
      typeof title === 'undefined'
    ) {
      return state
    }
    let changed = false
    let avatars = { ...state.avatars }
    let feedAccount = { ...state.feedAccount }
    let feedCategory = { ...state.feedCategory }
    let feedReading = { ...state.feedReading }
    let feeds = state.feeds
    for (let [id] of parseCrdtRows(action)) {
      if (!feeds.some(item => item[0] === id)) continue
      changed = setOrDelete(feedAccount, id, accountId) || changed
      changed = setOrDelete(avatars, id, avatar) || changed
      changed = setOrDelete(feedCategory, id, categoryId) || changed
      changed = setOrDelete(feedReading, id, reading) || changed
      if (typeof title !== 'undefined') feeds = rename(feeds, id, title)
    }
    if (!changed && feeds === state.feeds) return state
    return { ...state, avatars, feedAccount, feedCategory, feedReading, feeds }
  })

  reducer.type(feedsTable.deleted, (state, action) => {
    let avatars = { ...state.avatars }
    let feedAccount = { ...state.feedAccount }
    let feedCategory = { ...state.feedCategory }
    let feedReading = { ...state.feedReading }
    let feeds = state.feeds
    let round = { ...state.round }
    for (let [id] of parseCrdtRows(action)) {
      feeds = remove(feeds, id)
      delete avatars[id]
      delete feedAccount[id]
      delete feedCategory[id]
      delete feedReading[id]
      delete round[id]
    }
    return feeds === state.feeds
      ? state
      : {
          ...state,
          avatars,
          feedAccount,
          feedCategory,
          feedReading,
          feeds,
          round
        }
  })

  reducer.type(filtersTable.created, (state, action) => {
    let filters = { ...state.filters }
    for (let [id, fields] of parseCrdtRows(action)) {
      if (fields.feedId) filters[id] = [fields.feedId, fields.action]
    }
    return { ...state, filters }
  })

  reducer.type(filtersTable.changed, (state, action) => {
    let changes = action.fields
    if (
      typeof changes.action === 'undefined' &&
      typeof changes.feedId === 'undefined'
    ) {
      return state
    }
    let changed = false
    let filters = { ...state.filters }
    for (let [id] of parseCrdtRows(action)) {
      let filter = filters[id]
      if (!filter) continue
      filters[id] = [changes.feedId ?? filter[0], changes.action ?? filter[1]]
      changed = true
    }
    return changed ? { ...state, filters } : state
  })

  reducer.type(filtersTable.deleted, (state, action) => {
    let changed = false
    let filters = { ...state.filters }
    for (let [id] of parseCrdtRows(action)) {
      if (!filters[id]) continue
      delete filters[id]
      changed = true
    }
    return changed ? { ...state, filters } : state
  })

  return reducer
}

interface MenuTree {
  all: MenuItem[]
  fast: MenuItem[]
  slow: [MenuItem, MenuFeed[]][]
  sources: Map<string, string[]>
  usefulFeeds: Set<string>
}

/**
 * The general category has no title in the menu, so it can’t be sorted
 * with other categories and is always the first, like in `feedsByCategory()`.
 */
const GENERAL: [string, string] = [GENERAL_CATEGORY, '']

/**
 * Categories and feeds in the render order. It is recalculated only on
 * feeds/categories/filters changes, not on every read post.
 */
function buildTree(state: MenuState): MenuTree {
  let byCategory = new Map<string, [feeds: Sorted, hasFast: boolean]>()
  let usefulFeeds = new Set<string>()
  for (let item of state.feeds) {
    let id = item[0]
    let account = state.accounts[state.feedAccount[id] ?? '']
    let categoryId = state.feedCategory[id] ?? account?.[0] ?? GENERAL_CATEGORY
    let group = byCategory.get(categoryId) ?? [[], false]
    group[0].push(item)
    if ((state.feedReading[id] ?? account?.[1] ?? 'fast') === 'fast') {
      group[1] = true
    } else {
      usefulFeeds.add(id)
    }
    byCategory.set(categoryId, group)
  }
  for (let id in state.filters) {
    let [feedId, action] = state.filters[id]!
    if (action === 'slow') usefulFeeds.add(feedId)
    if (action !== 'fast') continue
    for (let group of byCategory.values()) {
      if (group[0].some(item => item[0] === feedId)) group[1] = true
    }
  }

  let accountsByCategory = new Map<string, string[]>()
  for (let accountId in state.accounts) {
    let categoryId = state.accounts[accountId]![0]
    accountsByCategory.set(categoryId, [
      ...(accountsByCategory.get(categoryId) ?? []),
      accountId
    ])
  }

  let categories: Sorted = [GENERAL, ...state.categories]
  let all: MenuItem[] = []
  let fast: MenuItem[] = []
  let slow: [MenuItem, MenuFeed[]][] = []
  let sources = new Map<string, string[]>()
  for (let [id, title] of categories) {
    let [list, hasFast] = byCategory.get(id) ?? [[], false]
    let accounts = accountsByCategory.get(id) ?? []
    if (list.length === 0 && accounts.length === 0) continue
    let category = { id, title }
    all.push(category)
    sources.set(id, [...list.map(feed => feed[0]), ...accounts])
    if (accounts.length > 0 || hasFast) fast.push(category)
    if (list.length === 0) continue
    slow.push([
      category,
      list.map(([feedId, name]) => {
        let feed: MenuFeed = { id: feedId, title: name }
        let avatar = state.avatars[feedId]
        if (avatar) feed.avatar = avatar
        if (state.round[feedId]) feed.round = true
        return feed
      })
    ])
  }

  return {
    all,
    fast: fast.length > 0 ? fast : [{ id: GENERAL[0], title: GENERAL[1] }],
    slow,
    sources,
    usefulFeeds
  }
}

function buildSlowMenu(
  tree: MenuTree,
  counts: Map<string, number>,
  withRead: boolean
): SlowMenu {
  let menu: SlowMenu = []
  for (let [category, feeds] of tree.slow) {
    let list: [MenuFeed, number][] = []
    for (let feed of feeds) {
      let count = counts.get(feed.id)
      if (count || (withRead && tree.usefulFeeds.has(feed.id))) {
        list.push([feed, count ?? 0])
      }
    }
    if (list.length > 0) menu.push([category, list])
  }
  return menu
}

let $state = atom<MenuState>(EMPTY)
let $reduced = atom<boolean>(false)

onClient(logux => {
  let reducer: StorageReducer<MenuState>
  let unbind: () => void
  function start(): void {
    reducer = createMenuReducer(logux)
    unbind = effect([reducer.value, reducer.status], (state, status) => {
      $state.set(state)
      $reduced.set(status === 'ready')
    })
  }
  function stop(): void {
    unbind()
    reducer.destroy()
  }
  start()

  // Tests and stories empty the tables between cases, while the stored menu
  // has the same version and will not be rebuilt by itself
  let unbindEmpty = getCrdt().on('empty', () => {
    stop()
    let storage = getEnvironment().persistentStore
    delete storage[REDUCER]
    delete storage[`logux:reducer:${REDUCER}`]
    start()
  })

  return () => {
    unbindEmpty()
    stop()
    $state.set(EMPTY)
    $reduced.set(false)
  }
})

/**
 * Unread posts count by feed or account ID. `undefined` until the SQL query
 * is loaded.
 */
let $unread = lazyDbQuery(
  // Without explicit indexes SQLite takes the reading index for both parts
  // and reads the row of every unread post to get its feed
  db => db.store<UnreadCount>`
    SELECT "feedId", NULL AS "accountId", "reading", COUNT(*) AS "unread"
    FROM "posts" INDEXED BY "posts_feedId_reading_read_merged_sortedAt_id"
    WHERE "feedId" IS NOT NULL
      AND "read" = 0 AND "merged" = 0 AND "reading" IN ('fast', 'slow')
    GROUP BY "feedId", "reading"
    UNION ALL
    SELECT NULL AS "feedId", "accountId", "reading", COUNT(*) AS "unread"
    FROM "posts" INDEXED BY "posts_accountId_reading_read_merged_sortedAt_id"
    WHERE "accountId" IS NOT NULL
      AND "read" = 0 AND "merged" = 0 AND "reading" IN ('fast', 'slow')
    GROUP BY "accountId", "reading"
  `,
  (rows): UnreadCounts => {
    let counts: UnreadCounts = { fast: new Map(), slow: new Map() }
    for (let row of rows) {
      counts[row.reading].set(row.feedId ?? row.accountId!, row.unread)
    }
    return counts
  }
)

let $tree = computed($state, buildTree)

export const fastMenu = computed($tree, tree => tree.fast)

export type MenuPlace = { reading: 'fast' | 'slow' } & (
  | (MenuFeed & { type: 'feed' })
  | (MenuItem & { type: 'category' })
)

/**
 * All feeds and categories for the palette, even without unread posts.
 */
export const menuPlaces = computed($tree, (tree): MenuPlace[] => {
  let places: MenuPlace[] = tree.fast.map(category => ({
    ...category,
    reading: 'fast',
    type: 'category'
  }))
  for (let [category, feeds] of tree.slow) {
    if (feeds.some(feed => tree.usefulFeeds.has(feed.id))) {
      places.push({ ...category, reading: 'slow', type: 'category' })
    }
    for (let feed of feeds) {
      let reading = tree.usefulFeeds.has(feed.id)
        ? ('slow' as const)
        : ('fast' as const)
      places.push({ ...feed, reading, type: 'feed' })
    }
  }
  return places
})

export const slowMenu = computed([$tree, $unread], (tree, unread) => {
  return unread ? buildSlowMenu(tree, unread.slow, false) : []
})

/**
 * Navigation to the next unread feed and the empty state must use `slowMenu`,
 * since this one can have feeds without unread posts.
 */
export const visibleSlowMenu = computed(
  [slowMenu, $tree, $unread, showReadFeeds],
  (unreadMenu, tree, unread, withRead) => {
    return withRead && unread
      ? buildSlowMenu(tree, unread.slow, true)
      : unreadMenu
  }
)

export function firstUnreadSlowRoute():
  | { params: { feed: string }; route: 'slow' }
  | { params: Routes['later']; route: 'later' }
  | undefined {
  if (laterCount.get()) return { params: {}, route: 'later' }
  let [firstCategory] = slowMenu.get()
  if (!firstCategory) return undefined
  let [, feeds] = firstCategory
  let [firstFeed] = feeds
  return firstFeed && { params: { feed: firstFeed[0].id }, route: 'slow' }
}

/**
 * Categories with unread fast posts, even without fast feeds, since filters
 * of all feeds could move posts of any category to fast.
 */
export const unreadFastMenu = computed([$tree, $unread], (tree, unread) => {
  if (!unread) return []
  return tree.all.filter(category => {
    return tree.sources.get(category.id)?.some(id => unread.fast.get(id))
  })
})

export const visibleFastMenu = computed(
  [$tree, fastMenu, unreadFastMenu, showReadFeeds],
  (tree, fast, unread, withRead) => {
    if (!withRead) return unread
    let shown = tree.all.filter(i => fast.includes(i) || unread.includes(i))
    return shown.length > 0 ? shown : fast
  }
)

type MenuRoute =
  | { params: { category: string }; route: 'fast' | 'slow' }
  | { params: { feed: string }; route: 'slow' }
  | { params: Routes['later']; route: 'later' }

export function nextUnreadRoute(
  reading: 'fast' | 'slow',
  current: { categoryId?: string; feedId?: string }
): MenuRoute | undefined {
  let tree = $tree.get()
  if (reading === 'fast') {
    let unread = unreadFastMenu.get()
    let index = tree.all.findIndex(i => i.id === current.categoryId)
    let next = [
      ...tree.all.slice(index + 1),
      ...tree.all.slice(0, Math.max(index, 0))
    ].find(i => unread.includes(i))
    return next && { params: { category: next.id }, route: 'fast' }
  } else {
    let unread = slowMenu.get().flatMap(([, feeds]) => feeds.map(i => i[0].id))
    let index = tree.slow.findIndex(([category, feeds]) => {
      return (
        category.id === current.categoryId ||
        feeds.some(i => i.id === current.feedId)
      )
    })
    let feeds = tree.slow[index]?.[1] ?? []
    let position = feeds.findIndex(i => i.id === current.feedId)
    let next = [
      ...feeds.slice(position + 1),
      ...feeds.slice(0, position + 1),
      ...tree.slow.slice(index + 1).flatMap(i => i[1])
    ].find(i => unread.includes(i.id))
    if (next) {
      let category = tree.slow.find(([, list]) => list.includes(next))?.[0]
      if (category && closedCategories.get().has(category.id)) {
        return { params: { category: category.id }, route: 'slow' }
      }
      return { params: { feed: next.id }, route: 'slow' }
    }
    return firstUnreadSlowRoute()
  }
}

export const openableMenu = computed(
  [visibleFastMenu, slowMenu, laterCount],
  (fast, slow, later) => ({
    fast: fast.length > 1,
    slow: slow.length > 0 || !!later
  })
)

export const backRoute = computed(
  [layoutType, router, openableMenu],
  (layout, route, openable): ParamlessRouteName | undefined => {
    if (layout === 'desktop') return undefined
    if (SETTINGS.has(route.route) || FEEDS.has(route.route)) return 'menu'
    if (
      route.route === 'later' ||
      (route.route === 'slow' && (route.params.feed || route.params.category))
    ) {
      return 'slow'
    }
    if (route.route === 'fast' && route.params.category && openable.fast) {
      return 'fast'
    }
    return undefined
  }
)

/**
 * Category of the opened reading. Useful’s feed has only its own ID
 * in the route, so its category is taken from the menu.
 */
export const openedCategoryId = computed(
  [router, $tree],
  (route, tree): string | undefined => {
    if (route.route === 'fast') return route.params.category
    if (route.route !== 'slow') return undefined
    let { category, feed } = route.params
    return (
      category ??
      tree.slow.find(([, feeds]) => feeds.some(i => i.id === feed))?.[0].id
    )
  }
)

export const menuLoading = computed(
  [$reduced, $unread, laterCount],
  (reduced, unread, later) => {
    return !reduced || !unread || later === undefined
  }
)

export const closedCategories = persistentAtom(
  'slowreader:closed',
  new Set<string>(),
  {
    decode: str => new Set(str.split(' ')),
    encode: set => Array.from(set).join(' ')
  }
)

export function toggleCategory(id: string): void {
  let clone = new Set(closedCategories.get())
  if (clone.has(id)) {
    clone.delete(id)
  } else {
    clone.add(id)
  }
  closedCategories.set(clone)
}

let $menuRoutes = computed(
  [router, visibleSlowMenu, visibleFastMenu, closedCategories],
  (route, slow, fast, closed) => {
    let routes: MenuRoute[] = []
    // Opened category without own menu item is between the item above and
    // its first feed
    let position = -0.5
    if (route.route === 'fast') {
      for (let category of fast) {
        if (category.id === route.params.category) position = routes.length
        routes.push({ params: { category: category.id }, route: 'fast' })
      }
    } else if (route.route === 'slow' || route.route === 'later') {
      if (route.route === 'later') position = 0
      routes.push({ params: {}, route: 'later' })
      let { category: openedCategory, feed: openedFeed } =
        route.route === 'slow' ? route.params : {}
      for (let [category, feeds] of slow) {
        if (closed.has(category.id)) {
          if (
            openedCategory === category.id ||
            feeds.some(([feed]) => feed.id === openedFeed)
          ) {
            position = routes.length
          }
          routes.push({ params: { category: category.id }, route: 'slow' })
        } else {
          if (openedCategory === category.id) position = routes.length - 0.5
          for (let [feed] of feeds) {
            if (feed.id === openedFeed) position = routes.length
            routes.push({ params: { feed: feed.id }, route: 'slow' })
          }
        }
      }
    }
    return { position, routes }
  }
)

function nearMenuRoute(step: -1 | 1): ReadableAtom<MenuRoute | undefined> {
  return computed($menuRoutes, ({ position, routes }) => {
    let index = step === 1 ? Math.floor(position) + 1 : Math.ceil(position) - 1
    return routes.at(index % routes.length)
  })
}

/**
 * Navbar opens it by Alt+J and Alt+↓. After the last item it is the first one.
 */
export const nextMenuRoute = nearMenuRoute(1)

/**
 * Navbar opens it by Alt+K and Alt+↑. Before the first item it is the last one.
 */
export const previousMenuRoute = nearMenuRoute(-1)

export function busyUntilMenuLoader(): Promise<void> {
  if (client.get()) {
    keepMount(fastMenu)
    keepMount(slowMenu)
    return busyDuring(textOf(commonMessages, 'loadingData'), () =>
      waitLoading(menuLoading)
    )
  } else {
    return Promise.resolve()
  }
}
