import { persistentAtom } from '@nanostores/persistent'
import { viewOf, wrapperState } from '@slowreader/core'
import { atom, computed, effect } from 'nanostores'

import { installation } from './install.ts'

let browserChoice = persistentAtom<'' | 'yes' | undefined>(
  'slowreader:links-in-browser'
)

export const openLinksInBrowser = viewOf(
  computed([browserChoice, wrapperState], (choice, wrapper) => {
    // Chrome asks before opening the browser from PWA, but not from the wrapper
    return choice === undefined ? !!wrapper : choice === 'yes'
  }),
  value => value,
  value => {
    browserChoice.set(value ? 'yes' : '')
  }
)

let chromeAndroid =
  navigator.userAgentData?.platform === 'Android' &&
  navigator.userAgentData.brands.some(i => i.brand === 'Google Chrome')

export const hasInAppBrowser = atom(false)

effect([installation, wrapperState], (value, wrapper) => {
  hasInAppBrowser.set(!!wrapper || (chromeAndroid && value === 'installed'))
})

export let openingOtherApp = false

export function openInOtherApp(url: string): void {
  openingOtherApp = true
  location.href = url
  openingOtherApp = false
}

export function toBrowserIntent(url: URL): string {
  let scheme = url.protocol.slice(0, -1)
  return (
    `intent://${url.host}${url.pathname}${url.search}${url.hash}` +
    `#Intent;scheme=${scheme};action=android.intent.action.VIEW;` +
    'category=android.intent.category.BROWSABLE;launchFlags=0x10000000;end'
  )
}
