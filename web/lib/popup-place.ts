import { getPopupId, router } from '@slowreader/core'
import { jumpTo, type KeyUXModule } from 'keyux'
import type { Attachment } from 'svelte/attachments'

interface Place {
  index: number
  openedId: string
  popupId: string
  scroll: number
  top: number
  visible: boolean
}

let places: Place[] = []

function findLinks(popup: HTMLElement, openedId: string): HTMLElement[] {
  return [
    ...popup.querySelectorAll<HTMLElement>(`[aria-controls="${openedId}"]`)
  ]
}

function restore(popup: HTMLElement, body: Element, place: Place): void {
  body.scrollTop = place.scroll
  let focused = document.activeElement
  if (focused !== document.body && !focused?.closest('.popup')) return
  let link = findLinks(popup, place.openedId)[place.index]
  if (link) {
    // Links inside the card can’t be focused, only the whole card
    let card = link.tabIndex < 0 && link.closest<HTMLElement>('[tabindex="0"]')
    let target = card || link
    target.focus({
      // Firefox hides the outline if the previous focused element was removed
      focusVisible: place.visible || undefined,
      preventScroll: true
    })
    body.scrollTop += link.getBoundingClientRect().top - place.top
  } else if (place.visible) {
    jumpTo(window, place.popupId)
  }
}

/**
 * For `Popup`, since it is removed from the page while another popup is opened
 * from it, and is created again after the return.
 */
export function keepPlace(popupId: string): Attachment<HTMLElement> {
  return popup => {
    let body = popup.querySelector('.popup_body')!
    let depth = router.get().popups.length
    let place = places[depth]
    places.length = depth
    if (place?.popupId === popupId) restore(popup, body, place)

    return router.listen(({ popups }) => {
      let opened = popups[depth]
      if (!opened) return
      let openedId = getPopupId(opened.popup, opened.param)
      let links = findLinks(popup, openedId)
      let focused = document.activeElement
      let index = links.findIndex(i => focused?.contains(i))
      places[depth] = {
        index,
        openedId,
        popupId,
        scroll: body.scrollTop,
        top: links[index]?.getBoundingClientRect().top ?? 0,
        visible: !!focused?.matches(':focus-visible')
      }
    })
  }
}

/**
 * Must be before `jumpKeyUX()`, which can return the focus only to the page:
 * it remembers elements, but popups are created again.
 */
export function popupPlaceKeyUX(): KeyUXModule {
  return () => {
    function keyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape' && router.get().popups.length > 0) {
        event.preventDefault()
      }
    }
    window.addEventListener('keydown', keyDown)
    return () => {
      window.removeEventListener('keydown', keyDown)
    }
  }
}
