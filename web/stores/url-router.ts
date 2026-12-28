import {
  type ConfigFromRouter,
  createRouter,
  getPagePath,
  type ParamsFromConfig
} from '@nanostores/router'
import {
  addPopup,
  getPopupId,
  type HistoryChange,
  type ParamlessRouteName,
  type PopupName,
  removeLastPopup,
  type Route,
  type Routes,
  stringifyPopups,
  toRoute
} from '@slowreader/core'
import { computed } from 'nanostores'

export const pathRouter = createRouter({
  about: '/settings/about',
  accounts: '/settings/accounts/:service?',
  add: '/feeds/add/:url?',
  allFeeds: '/feeds/all',
  categories: '/feeds/categories',
  cloud: '/settings/cloud',
  coach: '/settings/coach',
  deadFeeds: '/feeds/dead',
  network: '/settings/network',
  export: '/feeds/export',
  fast: '/fast/:category?',
  fatal: '/fatal/:reason?',
  feeds: '/feeds',
  forgotPassword: '/forgot-password',
  history: '/feeds/history',
  home: '/app',
  import: '/feeds/import',
  interface: '/settings/ui',
  later: '/later',
  menu: '/menu',
  posts: '/settings/posts',
  filters: '/settings/filters',
  relogin: '/relogin',
  root: '/',
  settings: '/settings',
  signUp: '/signup',
  slow: '/slow/:feed?',
  start: '/start',
  storage: '/settings/storage',
  suggestions: '/feeds/suggestions',
  welcome: '/welcome'
})

/**
 * Paths of the app’s pages for nginx and dev server to return the app HTML.
 */
export function getAppRoutes(): RegExp {
  return new RegExp(
    pathRouter.routes
      .map(([, regexp]) => {
        let source = regexp.source.replace(/\(\?<(\w+?)>\(\?<=\\\/\)/g, '(')
        // Other params are IDs, but `add` takes any URL with dots and slashes
        return source === '^\\/feeds\\/add(?:\\/([^/]+))?$'
          ? '^/feeds/add(/|$)'
          : source
      })
      .join('|'),
    'i'
  )
}

type PathParams = ParamsFromConfig<ConfigFromRouter<typeof pathRouter>>

function moveFromSearch<Params extends Record<string, string>>(
  params: Partial<Record<keyof Params, string>>,
  search: Record<string, string>,
  move: { [key in keyof Params]: true }
): Params {
  let copy = { ...params } as Params
  for (let name in move) {
    if (name in search) {
      // @ts-expect-error Too complex to type
      copy[name] = search[name]
    }
  }
  return copy
}

export const urlRouter = computed(pathRouter, path => {
  if (!path) {
    return undefined
  } else if (path.route === 'slow') {
    return {
      hash: path.hash,
      params: moveFromSearch<Routes['slow']>(path.params, path.search, {
        category: true,
        feed: true,
        from: true
      }),
      route: path.route
    }
  } else if (path.route === 'allFeeds') {
    return {
      hash: path.hash,
      params: moveFromSearch<Routes['allFeeds']>(path.params, path.search, {
        from: true,
        q: true,
        sort: true
      }),
      route: path.route
    }
  } else if (path.route === 'suggestions') {
    return {
      hash: path.hash,
      params: moveFromSearch<Routes['suggestions']>(path.params, path.search, {
        category: true
      }),
      route: path.route
    }
  } else if (path.route === 'later') {
    return {
      hash: path.hash,
      params: moveFromSearch<Routes['later']>(path.params, path.search, {
        add: true
      }),
      route: path.route
    }
  } else if (path.route === 'fast') {
    return {
      hash: path.hash,
      params: moveFromSearch<Routes['fast']>(path.params, path.search, {
        category: true,
        from: true
      }),
      route: path.route
    }
  } else if (
    path.route === 'accounts' &&
    ('code' in path.search || 'error' in path.search)
  ) {
    // Mastodon’s Authorize form drops `response_mode=fragment`
    return {
      hash: new URLSearchParams(path.search).toString(),
      params: {},
      route: path.route
    }
  } else {
    return path
  }
})

function moveToSearch<Page extends Route>(
  page: Page,
  move: {
    [
      key in Exclude<keyof Page['params'], keyof PathParams[Page['route']]>
    ]: true
  }
): string {
  let search = {}
  let rest = {}
  for (let key in page.params) {
    if (key in move) {
      // @ts-expect-error Too complex to type
      if (typeof page.params[key] !== 'undefined') {
        // @ts-expect-error Too complex to type
        search[key] = page.params[key] as string
      }
    } else {
      // @ts-expect-error Too complex to type
      rest[key] = page.params[key] as string
    }
  }
  return getPagePath(pathRouter, page.route, rest, search)
}

export function getURL(
  to: Omit<Route, 'popups'> | ParamlessRouteName | Route
): string {
  let hash = ''
  if (typeof to === 'object' && 'popups' in to) {
    hash = stringifyPopups(to.popups)
  }
  if (hash !== '') hash = '#' + hash

  let page: Route
  if (typeof to === 'string') {
    page = toRoute(to)
  } else if (!('popups' in to)) {
    page = { ...to, popups: [] } as Route
  } else {
    page = to
  }

  let url
  if (page.route === 'slow') {
    url = moveToSearch(page, { category: true, from: true })
  } else if (page.route === 'fast') {
    url = moveToSearch(page, { from: true })
  } else if (page.route === 'allFeeds') {
    url = moveToSearch(page, { from: true, q: true, sort: true })
  } else if (page.route === 'later') {
    url = moveToSearch(page, { add: true })
  } else if (page.route === 'suggestions') {
    url = moveToSearch(page, { category: true })
  } else {
    url = getPagePath(pathRouter, page)
  }

  return url + hash
}

/**
 * Another page of posts of the same feed or category.
 */
export function getPaginationURL(currentRoute: Route, from: string): string {
  return getURL({
    params: { ...currentRoute.params, from },
    route: currentRoute.route
  })
}

export function openRoute(route: Route, change: HistoryChange): void {
  let url = getURL(route)
  if (change === 'back' && 'navigation' in window) {
    let current = navigation.currentEntry
    let previous = current && navigation.entries()[current.index - 1]
    if (
      previous?.sameDocument &&
      previous.url === new URL(url, location.href).href
    ) {
      void navigation.back()
      return
    }
  }
  pathRouter.open(url, change !== 'push')
}

export interface PopupLink {
  'aria-controls': string
  'aria-haspopup': 'dialog'
  'href': string
}

/**
 * Attributes for every link to a popup. By `aria-controls` KeyUX moves the
 * focus into the popup, and `keepPlace()` returns it to the link.
 */
export function getPopupLink(
  currentRoute: Route | undefined,
  popup: PopupName,
  param: string
): PopupLink {
  return {
    'aria-controls': getPopupId(popup, param),
    'aria-haspopup': 'dialog',
    'href': '#' + addPopup(currentRoute, popup, param)
  }
}

export function getHashWithoutLastPopup(currentRoute: Route): string {
  let hash = removeLastPopup(stringifyPopups(currentRoute.popups))
  return hash ? `#${hash}` : ''
}
