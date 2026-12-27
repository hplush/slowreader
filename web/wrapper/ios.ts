// iOS app around the web client. It shows our menu by system controls.
// Requests and haptics are in `index.ts`, as for Android.

import { addSharedLinks, openedDatabase, wrapperState } from '@slowreader/core'
import { atom, effect } from 'nanostores'

import {
  BRIDGE,
  type FromIos,
  type IosMenu,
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
