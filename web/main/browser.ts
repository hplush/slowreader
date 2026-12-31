// Bind browser’s API to client core API.

// Environment has top-level await, so without this import stores below
// will be subscribed before the database is created
import './environment.ts'

import { confirm } from '@logux/client'
import {
  busy,
  client,
  customPostFont,
  fatal,
  floatingMenu,
  getAppLink,
  hasCloud,
  layoutType,
  locale,
  onSignOut,
  openedPopups,
  openLinksInApp,
  pageWarmth,
  POST_FONTS,
  postFont,
  postLineHeight,
  type Route,
  router,
  textSize,
  theme,
  themeMode,
  useQuietCursor,
  useReducedMotion,
  wrapperState
} from '@slowreader/core'
import {
  columnsKeyUX,
  focusArrowsKeyUX,
  focusGroupKeyUX,
  focusGroupPolyfill,
  hotkeyKeyUX,
  jumpKeyUX,
  pressKeyUX,
  startKeyUX
} from 'keyux'
import { effect } from 'nanostores'

import { macCompat, readPageOutsideText } from '../lib/hotkeys.ts'
import { popupPlaceKeyUX } from '../lib/popup-place.ts'
import {
  hasInAppBrowser,
  openingOtherApp,
  openInOtherApp,
  openLinksInBrowser,
  toBrowserIntent
} from '../stores/links.ts'
import { onlyTouch, pageTheme } from '../stores/media-queries.ts'
import { restarting } from '../stores/restart.ts'
import { openLinkByWrapper } from '../wrapper/index.ts'

let root = document.documentElement
let themeTag = document.querySelector('meta[name="theme-color"]')
let iconTag = document.querySelector<HTMLLinkElement>(
  'link[type="image/svg+xml"]'
)
let appIcon = iconTag?.href
let staging =
  location.hostname === 'dev.slowreader.app' ||
  location.hostname.endsWith('.slowreader.hplush.dev')
if (staging) {
  document.querySelector('link[href="/favicon.ico"]')?.remove()
  appIcon = '/icon-staging.svg'
}

function updateTheme(): void {
  let background = window
    .getComputedStyle(document.body)
    .getPropertyValue('--theme-color')
  if (themeTag && background) {
    themeTag.setAttribute('content', background)
  }
}

function fromParam(page: Route): string | undefined {
  if (page.route === 'fast' || page.route === 'slow') {
    return page.params.from
  } else {
    return undefined
  }
}
let main = document.getElementById('main')
if (main) {
  let prevPage: Route = router.get()
  router.listen(page => {
    if (
      prevPage.route !== page.route ||
      fromParam(prevPage) !== fromParam(page)
    ) {
      main.scrollTo(0, 0)
    }
    prevPage = page
  })
}

themeMode.subscribe(mode => {
  root.classList.toggle('is-error-mode', mode === 'error')
  // Don’t forget to change public/404.html and public/500.html
  if (iconTag && appIcon) {
    iconTag.href = mode === 'error' ? '/icon-error.svg' : appIcon
  }
  updateTheme()
})

pageWarmth.subscribe(warmth => {
  root.classList.toggle('is-neutral', warmth === 'neutral')
  root.classList.toggle('is-warm', warmth === 'warm')
  updateTheme()
})

theme.subscribe(themeValue => {
  root.classList.toggle('is-dark-theme', themeValue === 'dark')
  root.classList.toggle('is-light-theme', themeValue === 'light')
  updateTheme()
})

pageTheme.listen(() => {
  updateTheme()
})

textSize.subscribe(size => {
  root.style.setProperty('--text-scale', String(size / 100))
})

effect([postFont, customPostFont], (font, custom) => {
  let name = custom.trim()
  let active = font === 'custom' && !name ? 'default' : font
  for (let i of POST_FONTS) {
    root.classList.toggle(`is-post-font-${i}`, i === active)
  }
  if (active === 'custom') {
    root.style.setProperty(
      '--custom-post-family',
      `"${name.replace(/["\\]/g, '\\$&')}"`
    )
  } else {
    root.style.removeProperty('--custom-post-family')
  }
})

postLineHeight.subscribe(height => {
  root.classList.toggle('is-post-line-height-compact', height === 'compact')
  root.classList.toggle('is-post-line-height-relaxed', height === 'relaxed')
})

floatingMenu.subscribe(floating => {
  root.classList.toggle('is-floating-menu', floating)
})

useQuietCursor.subscribe(quiet => {
  root.classList.toggle('is-quiet-cursor', quiet)
})

useReducedMotion.subscribe(reduced => {
  root.classList.toggle('is-reduced-motion', reduced)
})

openedPopups.subscribe(opened => {
  root.classList.toggle(
    'has-popup',
    opened.some(popup => popup.name !== 'viewer')
  )
})

onlyTouch.subscribe(touch => {
  root.classList.toggle('is-only-touch', touch)
})

locale.subscribe(lang => {
  root.lang = lang
})

function afterPageLoad(): void {
  updateTheme()
  void import('./devtools.ts').then(() => {})
}

if (document.readyState === 'complete') {
  afterPageLoad()
} else {
  window.addEventListener('load', afterPageLoad)
}

if (staging || ['127.0.0.1', 'localhost'].includes(location.hostname)) {
  if (location.search.includes('benchmark')) {
    let debug = location.search.includes('benchmark=debug')
    sessionStorage.setItem('benchmark', debug ? 'debug' : '1')
  }
  if (sessionStorage.getItem('benchmark')) {
    void import('../benchmark/benchmark.ts').then(() => {})
  }
}
onSignOut(() => {
  sessionStorage.removeItem('benchmark')
})

// Installed app has no browser UI to reset zoom left by an accidental pinch
document.addEventListener('visibilitychange', () => {
  let viewport = document.querySelector('meta[name="viewport"]')
  let scale = window.visualViewport?.scale ?? 1
  if (document.hidden || !viewport || scale <= 1) return
  let original = viewport.getAttribute('content') ?? ''
  viewport.setAttribute('content', `${original}, maximum-scale=1`)
  requestAnimationFrame(() => {
    viewport.setAttribute('content', original)
  })
})

startKeyUX(window, [
  hotkeyKeyUX([macCompat, readPageOutsideText]),
  pressKeyUX('is-pseudo-active'),
  focusGroupKeyUX(),
  focusGroupPolyfill(),
  columnsKeyUX(() => {
    if (layoutType.get() !== 'desktop') return []
    return ['#navbar_submenu', '#page', '.popup']
  }),
  popupPlaceKeyUX(),
  jumpKeyUX(),
  focusArrowsKeyUX()
])

// Must be the first listener to stop Logux and busy task warnings
window.addEventListener('beforeunload', event => {
  if (openingOtherApp || fatal.get()?.type === 'lostWrapper') {
    event.stopImmediatePropagation()
  }
})

// Ask to not close the tab only for cloud users. A local client has no
// server to sync with, so its actions will never become synchronized
// and the warning would be shown forever.
effect([client, hasCloud], (logux, cloud) => {
  if (logux && cloud) return confirm(logux)
})

function blockClosing(event: BeforeUnloadEvent): void {
  if (!restarting.get()) event.preventDefault()
}

effect(busy, task => {
  if (!task || !task.blocking) return
  window.addEventListener('beforeunload', blockClosing)
  return () => {
    window.removeEventListener('beforeunload', blockClosing)
  }
})

function onLinkClick(event: MouseEvent): void {
  if (event.defaultPrevented) return
  if (!(event.target instanceof Element)) return
  let link = event.target.closest('a')
  if (
    !link ||
    link.origin === location.origin ||
    !/^https?:$/.test(link.protocol)
  ) {
    return
  }
  let appLink = getAppLink(link.href)
  let browser = openLinksInBrowser.get()
  if (appLink) {
    openInOtherApp(appLink)
  } else if (wrapperState.get()) {
    if (!openLinkByWrapper(link.href, !browser)) return
  } else if (hasInAppBrowser.get() && browser) {
    openInOtherApp(toBrowserIntent(new URL(link.href)))
  } else {
    return
  }
  event.preventDefault()
}

effect([hasInAppBrowser, openLinksInApp], (inAppBrowser, apps) => {
  if (!inAppBrowser && apps.length === 0) return
  document.addEventListener('click', onLinkClick)
  return () => {
    document.removeEventListener('click', onLinkClick)
  }
})
