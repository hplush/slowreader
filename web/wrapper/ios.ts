// iOS app around the web client. Requests and haptics are in `index.ts`.

import { addSharedLinks, openedDatabase, wrapperState } from '@slowreader/core'
import { atom, effect } from 'nanostores'

import { BRIDGE, type FromIos, MIN_BRIDGE, type ToIos } from '../../ios/api.ts'
import { getURL } from '../stores/url-router.ts'
import { connectWrapper, onWrapperMessage } from './index.ts'

declare global {
  interface WindowEventMap {
    'slowreader-ios': CustomEvent<FromIos>
  }
}

let app = window.webkit?.messageHandlers?.slowreader

export const isIos = atom(!!app)

function postToIos(message: ToIos): void {
  app?.postMessage(message)
}

export const systemFocusLock = atom(false)

let $sharedLinks = atom<string[]>([])

export function detectIos(): void {
  if (!isIos.get()) return
  function onMessage(message: FromIos): void {
    if (message.type === 'focus') {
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
