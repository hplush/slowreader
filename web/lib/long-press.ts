import { getGestureDirection } from '@slowreader/core'
import type { Attachment } from 'svelte/attachments'
import { on } from 'svelte/events'

/**
 * For a second action of a button, like copying on the share button.
 * `onrelease` is for browsers, which deny the action until the tap is finished.
 */
export function longPress(
  onhold: () => void,
  onrelease: () => void
): Attachment<HTMLElement> {
  return element => {
    let held = false
    let forget: (() => void) | undefined

    let unbinds = [
      on(element, 'pointerdown', down => {
        forget?.()
        held = false
        if (!down.isPrimary || down.button !== 0) return

        let timer = setTimeout(() => {
          held = true
          onhold()
        }, 500)
        let unbindPress = [
          on(element, 'pointermove', event => {
            if (
              getGestureDirection(
                event.clientX - down.clientX,
                event.clientY - down.clientY
              )
            ) {
              clearTimeout(timer)
            }
          }),
          on(element, 'pointerup', () => {
            forget?.()
            if (held) onrelease()
          }),
          on(element, 'pointerleave', () => {
            forget?.()
          }),
          on(element, 'pointercancel', () => {
            forget?.()
          })
        ]
        forget = () => {
          forget = undefined
          clearTimeout(timer)
          for (let i of unbindPress) i()
        }
      }),
      on(element, 'contextmenu', event => {
        if (held) event.preventDefault()
      }),
      on(
        element,
        'click',
        event => {
          // Click by keyboard has no pointerdown before it to reset the hold
          if (held && event.detail > 0) event.stopPropagation()
        },
        { capture: true }
      )
    ]

    // iOS app sends it from the copy of the button
    unbinds.push(on(element, 'hold', onhold))

    return () => {
      forget?.()
      for (let i of unbinds) i()
    }
  }
}
