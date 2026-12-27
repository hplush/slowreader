// Opens the web client again by the wrapper, when they lost each other.

import {
  getCrdt,
  openedDatabase,
  refreshPosts,
  router,
  stoppableRefreshing
} from '@slowreader/core'

import { isReloadHarmful } from '../stores/client-update.ts'
import { openInOtherApp } from '../stores/links.ts'

const RESTARTS = 'slowreader:wrapper-restarts'
const STATE = 'slowreader:wrapper-state'

interface State {
  page: number
  popup: number
  refreshing: boolean
}

let typed = false

export function wait(ms: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, ms)
  })
}

function findPopup(): Element | null {
  return document.querySelector('.popup_body')
}

export function saveState(): void {
  localStorage.setItem(
    STATE,
    JSON.stringify({
      page: document.getElementById('main')!.scrollTop,
      popup: findPopup()?.scrollTop ?? 0,
      refreshing: stoppableRefreshing.get()
    } satisfies State)
  )
}

export function forgetState(): void {
  localStorage.removeItem(STATE)
}

function restoreScroll({ page, popup }: State): void {
  if (page === 0 && popup === 0) return
  let main = document.getElementById('main')!
  let stopping = new AbortController()
  // Posts are loaded from the database after the page was rendered
  let observer = new MutationObserver(() => {
    let body = findPopup()
    main.scrollTop = page
    if (body) body.scrollTop = popup
    if (
      main.scrollTop >= page - 1 &&
      (popup === 0 || (body && body.scrollTop >= popup - 1))
    ) {
      stopping.abort()
    }
  })
  observer.observe(main, { childList: true, subtree: true })
  let timeout = setTimeout(() => {
    stopping.abort()
  }, 5000)
  stopping.signal.addEventListener('abort', () => {
    observer.disconnect()
    clearTimeout(timeout)
  })
  for (let event of ['keydown', 'pointerdown', 'wheel']) {
    window.addEventListener(
      event,
      () => {
        stopping.abort()
      },
      { signal: stopping.signal }
    )
  }
}

export function restoreState(): void {
  addRestart()
  let saved = localStorage.getItem(STATE)
  if (!saved) return
  let state = JSON.parse(saved) as State
  restoreScroll(state)
  let { refreshing } = state
  openedDatabase.subscribe(db => {
    if (db && refreshing) {
      refreshing = false
      void refreshPosts()
    }
  })
}

function getRecentRestarts(): number[] {
  let all = JSON.parse(localStorage.getItem(RESTARTS) ?? '[]') as number[]
  return all.filter(time => Date.now() - time < 60_000)
}

function addRestart(): void {
  localStorage.setItem(
    RESTARTS,
    JSON.stringify([...getRecentRestarts(), Date.now()])
  )
}

export function isRestartUseless(): boolean {
  return getRecentRestarts().length >= 2
}

export function trackTyping(): void {
  window.addEventListener('input', event => {
    if (
      event.target instanceof Element &&
      event.target.matches(':read-write')
    ) {
      typed = true
    }
  })
  window.addEventListener('submit', () => {
    typed = false
  })
  router.listen(() => {
    typed = false
  })
}

function isRestartHarmful(): boolean {
  return document.hidden || typed || isReloadHarmful()
}

async function waitSaving(): Promise<void> {
  if (!openedDatabase.get()) return
  await Promise.race([
    getCrdt()
      .idle()
      .catch(() => {}),
    wait(3000)
  ])
}

function waitTap(signal: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    let stopping = new AbortController()
    function stop(): void {
      stopping.abort()
      resolve()
    }
    signal.addEventListener('abort', stop, { signal: stopping.signal })
    window.addEventListener(
      'click',
      event => {
        let target = event.target as Element
        let link = target.closest('a')
        if (
          !target.closest('input, label, select, textarea') &&
          (!link || link.origin === location.origin)
        ) {
          stop()
        }
      },
      { signal: stopping.signal }
    )
  })
}

/**
 * Browser opens the wrapper without a tap only from the tab, which was opened
 * by the wrapper and was not reloaded after it.
 */
export async function restart(
  url: string,
  needTap: boolean,
  signal: AbortSignal
): Promise<void> {
  while (!signal.aborted) {
    if (needTap) {
      await waitTap(signal)
      await wait(0)
    } else {
      while (isRestartHarmful() && !signal.aborted) await wait(1000)
    }
    await waitSaving()
    if (
      signal.aborted ||
      isRestartHarmful() ||
      (needTap && !navigator.userActivation.isActive)
    ) {
      continue
    }
    saveState()
    openInOtherApp(url)
    await wait(3000)
    needTap = true
  }
}
