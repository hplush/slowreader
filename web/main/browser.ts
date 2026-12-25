// Bind browser’s API to client core API.

import { confirm } from '@logux/client'
import {
  busy,
  client,
  closeLastPopup,
  customPostFont,
  fatal,
  getAppLink,
  hasCloud,
  onSignOut,
  openedPopups,
  openLinksInApp,
  POST_FONTS,
  postFont,
  postLineHeight,
  type Route,
  router,
  textSize,
  theme,
  themeMode,
  themeWarmth,
  useQuietCursor,
  useReducedMotion,
  wrapperState
} from '@slowreader/core'
import { focusGroupKeyUX, jumpKeyUX, pressKeyUX, startKeyUX } from 'keyux'
import { effect } from 'nanostores'

import {
  hasInAppBrowser,
  openLinksInBrowser,
  toBrowserIntent
} from '../stores/links.ts'
import { locale } from '../stores/locale.ts'
import { onlyTouch, pageTheme } from '../stores/media-queries.ts'
import { restarting } from '../stores/restart.ts'
import { toWrapperIntent } from './wrapper.ts'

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
  root.classList.toggle('is-comfort-mode', mode !== 'fast')
  root.classList.toggle('is-non-comfort-mode', mode === 'fast')
  root.classList.toggle('is-error-mode', mode === 'error')
  // Don’t forget to change public/404.html and public/500.html
  if (iconTag && appIcon) {
    iconTag.href = mode === 'error' ? '/icon-error.svg' : appIcon
  }
  updateTheme()
})

effect([themeWarmth, themeMode], (warmth, mode) => {
  root.classList.toggle('is-warm-theme', warmth === 'warm')
  // Error colors are set on top of comfort mode and must win
  root.classList.toggle(
    'is-neutral-theme',
    warmth === 'neutral' && mode !== 'error'
  )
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
  pressKeyUX('is-pseudo-active'),
  focusGroupKeyUX(),
  jumpKeyUX()
])

window.addEventListener('keyup', e => {
  if (e.key === 'Escape') {
    if (openedPopups.get().length > 0) {
      let target = e.target as Element | null
      let isSpecialKey = e.ctrlKey || e.metaKey || e.altKey || e.isComposing
      let insideEditable =
        target?.tagName === 'TEXTAREA' || target?.tagName === 'INPUT'
      if (!isSpecialKey && !insideEditable) {
        closeLastPopup()
      }
    }
  }
})

let openingOtherApp = false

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

function openInOtherApp(url: string): void {
  openingOtherApp = true
  location.href = url
  openingOtherApp = false
}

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
  // Android Chrome opens links from the installed app only in the in-app browser
  let browser = hasInAppBrowser.get() && openLinksInBrowser.get()
  if (!appLink && !browser) return
  event.preventDefault()
  if (appLink) {
    openInOtherApp(appLink)
  } else if (wrapperState.get()) {
    openInOtherApp(toWrapperIntent(link.href))
  } else {
    openInOtherApp(toBrowserIntent(new URL(link.href)))
  }
}

effect(
  [hasInAppBrowser, openLinksInBrowser, openLinksInApp],
  (has, browser, apps) => {
    if (apps.length === 0 && (!has || !browser)) return
    document.addEventListener('click', onLinkClick)
    return () => {
      document.removeEventListener('click', onLinkClick)
    }
  }
)
