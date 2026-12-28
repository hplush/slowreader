import type { Attachment } from 'svelte/attachments'
import { on } from 'svelte/events'

import { HOTKEYS } from './hotkeys.ts'

function findPhoto(post: HTMLElement): HTMLElement | undefined {
  let photos = [...post.querySelectorAll<HTMLElement>('[data-photo]')].filter(
    i => !i.closest('[inert]')
  )
  return photos.find(i => !i.closest('.post-quote')) ?? photos[0]
}

/**
 * For a card and a popup of the post. Buttons with `data-photo` open, load,
 * or reveal a photo, so the hotkey presses the first of them.
 */
export function photoHotkey(
  onchange: (photo: HTMLElement | undefined) => void
): Attachment<HTMLElement> {
  return post => {
    let photo: HTMLElement | undefined

    function setPhoto(next: HTMLElement | undefined): void {
      if (next === photo) return
      photo?.removeAttribute('aria-keyshortcuts')
      photo = next
      photo?.setAttribute('aria-keyshortcuts', HOTKEYS.photo)
      onchange(photo)
    }

    let observer = new MutationObserver(() => {
      setPhoto(findPhoto(post))
    })

    let unbindIn = on(post, 'focusin', () => {
      setPhoto(findPhoto(post))
      observer.observe(post, {
        attributeFilter: ['data-photo', 'inert'],
        childList: true,
        subtree: true
      })
    })
    // Letter must not open a photo of the popup, when the focus is in the feed
    let unbindOut = on(post, 'focusout', event => {
      if (post.contains(event.relatedTarget as Node | null)) return
      observer.disconnect()
      setPhoto(undefined)
    })
    return () => {
      observer.disconnect()
      unbindIn()
      unbindOut()
    }
  }
}
