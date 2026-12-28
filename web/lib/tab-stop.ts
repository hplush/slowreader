import type { Attachment } from 'svelte/attachments'
import { on } from 'svelte/events'

/**
 * Svelte types don’t know this attribute yet.
 */
export function focusGroup(value: string | undefined): object {
  return { focusgroup: value }
}

/**
 * For navbar, lists of links, and toolbars. KeyUX moves the Tab stop there
 * by arrows, but does not choose the first one or replace the removed one.
 */
export function tabStop(
  selector = '[role=menuitem]:not([focusgroup=none])',
  preferred = selector
): Attachment<HTMLElement> {
  return node => {
    function update(): void {
      let items = [...node.querySelectorAll<HTMLElement>(selector)]
      let enabled = items.filter(i => i.ariaDisabled !== 'true')
      let stop =
        enabled.find(i => i.getAttribute('tabindex') === '0') ??
        enabled.find(i => i.matches(preferred)) ??
        enabled[0]
      for (let item of items) item.tabIndex = item === stop ? 0 : -1
    }

    update()
    let observer = new MutationObserver(update)
    observer.observe(node, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
    }
  }
}

/**
 * For items of `focusgroup` with links and buttons inside. Some of them are
 * from HTML of the post, so `tabindex` can’t be set in a template.
 */
export const skipTabInside: Attachment<HTMLElement> = node => {
  function update(): void {
    let controls = node.querySelectorAll<HTMLElement>(
      'a, audio, button, input, select, summary, textarea, video, [tabindex]'
    )
    for (let control of controls) {
      if (control.tabIndex >= 0) control.tabIndex = -1
    }
  }

  update()
  let observer = new MutationObserver(update)
  observer.observe(node, {
    attributeFilter: ['href', 'tabindex'],
    childList: true,
    subtree: true
  })
  return () => {
    observer.disconnect()
  }
}

/**
 * Focus goes to the next item if the focused one was removed from the list.
 */
export const keepFocus: Attachment<HTMLElement> = list => {
  let index = -1
  let observer = new MutationObserver(() => {
    if (index === -1 || document.activeElement !== document.body) return
    let next = list.children[index] ?? list.lastElementChild
    if (next instanceof HTMLElement) next.focus()
  })
  observer.observe(list, { childList: true })
  let unbindIn = on(list, 'focusin', event => {
    index = [...list.children].indexOf(event.target as Element)
  })
  let unbindOut = on(list, 'focusout', event => {
    // Chromium sends the event before it removes the item
    queueMicrotask(() => {
      let removed = !(event.target as Element).isConnected
      if (!removed && !list.contains(document.activeElement)) index = -1
    })
  })
  return () => {
    observer.disconnect()
    unbindIn()
    unbindOut()
  }
}
