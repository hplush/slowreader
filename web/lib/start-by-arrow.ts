import { router } from '@slowreader/core'
import { jumpTo } from 'keyux'
import { on } from 'svelte/events'

/**
 * For pages with posts. User opens the page by mouse and then reads by ↓
 * without Tab through the menu.
 */
export function startByArrow(hasPosts: () => boolean): () => void {
  // Chromium makes focus after the click visible on any key before `keydown`
  let visibleFocus = false

  let unbindFocus = on(window, 'focusin', e => {
    visibleFocus = (e.target as Element).matches(':focus-visible')
  })
  let unbindKey = on(
    window,
    'keydown',
    e => {
      if (e.key !== 'ArrowDown' || e.isComposing) return
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      if (!hasPosts() || router.get().popups.length > 0) return
      let focused = document.activeElement
      if (
        focused === document.body ||
        (!visibleFocus && focused?.closest('.navbar'))
      ) {
        e.preventDefault()
        // Menu moves the focus even on prevented event
        e.stopPropagation()
        jumpTo(window, 'page')
      }
    },
    { capture: true }
  )
  return () => {
    unbindFocus()
    unbindKey()
  }
}
