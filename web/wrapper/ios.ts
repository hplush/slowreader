// iOS app around the web client. It shows our menu and popup buttons by system
// controls. Requests and haptics are in `index.ts`, as for Android.

import {
  addSharedLinks,
  closeLastPopup,
  openedDatabase,
  wrapperState
} from '@slowreader/core'
import { atom, effect } from 'nanostores'

import {
  BRIDGE,
  type FromIos,
  type IosMenu,
  type IosToolbar,
  MIN_BRIDGE,
  type ToIos
} from '../../ios/api.ts'
import { getURL, openRoute } from '../stores/url-router.ts'
import { connectWrapper, onWrapperMessage } from './index.ts'

declare global {
  interface WindowEventMap {
    'slowreader-ios': CustomEvent<FromIos>
  }
}

let app = window.webkit?.messageHandlers?.slowreader

export const isIos = atom(!!app)

isIos.subscribe(ios => {
  document.documentElement.classList.toggle('is-ios', ios)
})

function postToIos(message: ToIos): void {
  app?.postMessage(message)
}

export const systemFocusLock = atom(false)

let $sharedLinks = atom<string[]>([])

export function detectIos(): void {
  if (!isIos.get()) return
  function onMessage(message: FromIos): void {
    if (message.type === 'tab') {
      openRoute({ params: {}, popups: [], route: message.tab }, 'push')
    } else if (message.type === 'back') {
      closeLastPopup()
    } else if (message.type === 'press' || message.type === 'hold') {
      onToolbarPress?.(message.id, message.type === 'hold')
    } else if (message.type === 'focus') {
      systemFocusLock.set(message.lockFun)
    } else if (message.type === 'links') {
      $sharedLinks.set([...$sharedLinks.get(), ...message.urls])
    } else {
      onWrapperMessage(message, MIN_BRIDGE)
    }
  }
  window.addEventListener('slowreader-ios', e => {
    onMessage(e.detail)
  })
  // On swipe back iOS can show the old page from memory without loading it.
  // This page would not send its menu again and the app would stay without it.
  window.addEventListener('pageshow', e => {
    if (e.persisted) location.reload()
  })
  effect([$sharedLinks, openedDatabase], (urls, database) => {
    if (!database || urls.length === 0) return
    $sharedLinks.set([])
    void addSharedLinks(urls).then(saved => {
      postToIos({ type: 'linksSaved', urls: saved })
    })
  })
  connectWrapper({
    openLink(url, inApp) {
      postToIos({ inApp, type: 'link', url })
      return true
    },
    post: postToIos,
    wait: () => Promise.resolve()
  })
  wrapperState.set('connected')
  postToIos({ bridge: BRIDGE, type: 'hello' })
}

export function openIosSignIn(url: string): void {
  postToIos({
    returnUrl: new URL(getURL('accounts'), location.href).href,
    type: 'signIn',
    url
  })
}

let sentMenu: string | undefined

export function setIosMenu(menu: IosMenu): void {
  let json = JSON.stringify(menu)
  if (json === sentMenu) return
  sentMenu = json
  postToIos({ menu, type: 'menu' })
}

const ICON_SIZE = 72

let icons = new Map<string, string>()

export function drawIosIcon(path: string): string {
  let icon = icons.get(path)
  if (!icon) {
    let canvas = document.createElement('canvas')
    canvas.width = ICON_SIZE
    canvas.height = ICON_SIZE
    let context = canvas.getContext('2d')!
    context.scale(ICON_SIZE / 24, ICON_SIZE / 24)
    let shape = new Path2D(path)
    context.fill(shape)
    icon = canvas.toDataURL('image/png').split(',')[1]!
    icons.set(path, icon)
  }
  return icon
}

let toolbar: IosToolbar = { visible: false }
let onToolbarPress: ((id: string, hold: boolean) => void) | undefined
let sentToolbar = JSON.stringify(toolbar)
let sending = false

/**
 * Loading popup is replaced by the loaded one in the same task,
 * so without waiting the toolbar would blink.
 */
export function setIosToolbar(
  next: IosToolbar,
  onpress?: typeof onToolbarPress
): void {
  toolbar = next
  onToolbarPress = onpress
  if (sending) return
  sending = true
  queueMicrotask(() => {
    sending = false
    let json = JSON.stringify(toolbar)
    if (json === sentToolbar) return
    sentToolbar = json
    postToIos({ toolbar, type: 'toolbar' })
  })
}
