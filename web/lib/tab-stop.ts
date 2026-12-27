import type { Attachment } from 'svelte/attachments'

/**
 * For navbar, lists of links, and toolbars. KeyUX moves the Tab stop there
 * by arrows, but does not choose the first one or replace the removed one.
 */
export function tabStop(
  selector = '[role=menuitem]',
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
