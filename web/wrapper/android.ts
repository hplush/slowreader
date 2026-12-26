// Android app around the web client. Requests and haptics are in `index.ts`.

import {
  fatal,
  wrapperFailure,
  type WrapperFailureDetails,
  wrapperState
} from '@slowreader/core'
import { atom } from 'nanostores'

import {
  BRIDGE,
  type FromAndroid,
  MIN_BRIDGE,
  type ToAndroid
} from '../../android/api.ts'
import { getURL, pathRouter } from '../stores/url-router.ts'
import {
  connectWrapper,
  failWrapperRequests,
  onWrapperMessage
} from './index.ts'

const LAST_URL = 'slowreader:wrapper-url'

let port: MessagePort | undefined

let waiting: Promise<void> | undefined
let finishWaiting: (() => void) | undefined
let lastStop: string | undefined

function post(message: ToAndroid): void {
  port?.postMessage(JSON.stringify(message))
}

function getSeconds(start: number): number {
  return Math.round((Date.now() - start) / 1000)
}

function report(details: WrapperFailureDetails): void {
  wrapperFailure.set({
    ...details,
    time: new Date().toISOString(),
    visible: document.visibilityState === 'visible'
  })
}

function describeLoss(): string {
  let lines = [
    wrapperState.get() === 'connected'
      ? 'Android app stopped answering'
      : 'Android app never connected',
    `Time: ${new Date().toISOString()}`,
    `Page: ${document.visibilityState}`
  ]
  if (lastStop) lines.push(`Last stop: ${lastStop}`)
  return lines.join('\n')
}

function waitAnswer(): Promise<void> {
  let start = Date.now()
  waiting = new Promise(resolve => {
    // The second try, because after the phone’s sleep the first timeout
    // could end before the page gets the answer
    let timeout = setTimeout(() => {
      post({ type: 'ping' })
      timeout = setTimeout(() => {
        report({
          connected: wrapperState.get() === 'connected',
          online: navigator.onLine,
          opened,
          pageSeconds: getSeconds(performance.timeOrigin),
          type: 'lost'
        })
        fatal.set({ error: describeLoss(), type: 'lostWrapper' })
      }, 5000)
    }, 5000)
    finishWaiting = () => {
      clearTimeout(timeout)
      waiting = undefined
      if (fatal.get()?.type === 'lostWrapper') {
        report({ type: 'found', waitSeconds: getSeconds(start) })
        fatal.set(undefined)
      }
      resolve()
    }
  })
  return waiting
}

// Android can stop the wrapper in background and browser does not tell about it
function waitWrapper(): Promise<void> {
  if (waiting) return waiting
  post({ type: 'ping' })
  return waitAnswer()
}

function onMessage(message: FromAndroid): void {
  if (message.type === 'pong') {
    finishWaiting?.()
  } else if (message.type === 'stopped') {
    lastStop = message.reason
    report({ reason: message.reason, type: 'restarted' })
  } else {
    if (message.type === 'hello') {
      failWrapperRequests('Slow Reader app was restarted')
      finishWaiting?.()
      wrapperState.set('connected')
    }
    onWrapperMessage(message, MIN_BRIDGE)
  }
}

function onConnect(event: MessageEvent): void {
  let site = `android-app://${location.hostname}`
  if (event.origin !== site && !event.origin.startsWith(`${site}/`)) return
  port = event.ports[0]!
  port.addEventListener('message', (e: MessageEvent<string>) => {
    onMessage(JSON.parse(e.data) as FromAndroid)
  })
  port.start()
  post({ bridge: BRIDGE, type: 'hello' })
}

function findPackage(): string | undefined {
  try {
    let name = document.referrer.match(
      /^android-app:\/\/(app\.slowreader(?:\.(?:beta|debug))?)\//
    )?.[1]
    // Sign-in on another site replaces the referrer
    if (name) sessionStorage.setItem('slowreader:wrapper', name)
    return sessionStorage.getItem('slowreader:wrapper') ?? undefined
  } catch {
    // Blocked storage has own error page
    return undefined
  }
}

let androidPackage = findPackage()

let opened =
  location.search === '?reopen'
    ? 'reopen'
    : (
        performance.getEntriesByType(
          'navigation'
        ) as PerformanceNavigationTiming[]
      )[0]!.type

function saveLastUrl(): void {
  localStorage.setItem(LAST_URL, location.href.slice(location.origin.length))
}

export function detectAndroid(): void {
  if (!androidPackage) return
  if (opened === 'reopen') {
    pathRouter.open(localStorage.getItem(LAST_URL) ?? getURL('home'), true)
  }
  saveLastUrl()
  navigation.addEventListener('currententrychange', saveLastUrl)
  connectWrapper({ post, wait: waitWrapper })
  wrapperState.set('connecting')
  window.addEventListener('message', onConnect)
  void waitAnswer()
}

function getIntent(path: string): string {
  return `intent://${path}#Intent;scheme=slowreader;package=${androidPackage};end`
}

export function toWrapperIntent(url: string): string {
  return getIntent(`open?url=${encodeURIComponent(url)}`)
}

export const changeServerUrl = getIntent('server')

export const reopenUrl = getIntent('reopen')

/**
 * Accounts page uses it to open the sign-in page of the service in this tab.
 * Without the message the wrapper would close that page, when user returns
 * from a password manager by the home screen.
 */
export function leaveToAnotherSite(url: string): void {
  post({ type: 'leave' })
  location.assign(url)
}

export const serverDomain = atom(location.host)
