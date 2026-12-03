import {
  getGestureDirection,
  getSwipeAngle,
  getSwipeReaction,
  type ReactedPost,
  SWIPE_RADIUS,
  togglePostReaction,
  useReducedMotion
} from '@slowreader/core'
import type { Attachment } from 'svelte/attachments'
import { on } from 'svelte/events'

import { systemReducedMotion } from '../stores/media-queries.ts'

export type PostSwipe = {
  height: number
  left: number
  pressed: boolean
  thumb: 'button' | 'gone' | 'side'
  top: number
  type: 'dislike' | 'like'
  width: number
  x: number
  y: number
}

function getCenterInside(
  element: HTMLElement,
  parent: HTMLElement
): { x: number; y: number } {
  let x = element.offsetWidth / 2
  let y = element.offsetHeight / 2
  for (
    let i: Element | null = element;
    i instanceof HTMLElement && i !== parent;
    i = i.offsetParent
  ) {
    x += i.offsetLeft
    y += i.offsetTop
  }
  return { x, y }
}

/**
 * Touch swipe of the post card to the right presses its like button,
 * to the left presses dislike. The card follows the finger by an arc.
 */
export function swipePostReaction(
  post: ReactedPost,
  getLiked: () => boolean | undefined,
  onswipe: (swipe: PostSwipe | undefined) => void
): Attachment<HTMLElement> {
  return card => {
    let swiping = false
    let forget: (() => void) | undefined

    function reset(): void {
      if (!swiping) return
      swiping = false
      card.classList.remove('is-swiping')
      card.style.rotate = ''
      card.style.transformOrigin = ''
      onswipe(undefined)
    }

    let unbind = on(card, 'pointerdown', down => {
      if (down.pointerType !== 'touch' || !down.isPrimary || swiping) return
      forget?.()
      let startX = down.clientX
      let dx = 0
      let box:
        | { height: number; left: number; top: number; width: number }
        | undefined
      let shown: PostSwipe | undefined

      function release(react: boolean): void {
        forget?.()
        if (!shown) return
        if (react && getSwipeReaction(dx).enough) {
          void togglePostReaction(post, getLiked(), shown.type)
          let button = card.querySelectorAll<HTMLElement>(
            '.feed-post_action button'
          )[shown.type === 'like' ? 0 : 1]
          onswipe(
            button && shown.pressed
              ? { ...shown, thumb: 'button', ...getCenterInside(button, card) }
              : { ...shown, thumb: 'gone' }
          )
        }
        if (useReducedMotion.get() || systemReducedMotion.get()) {
          reset()
        } else {
          let back = card.animate(
            [{ rotate: card.style.rotate }, { rotate: '0rad' }],
            { duration: 200, easing: 'ease-out' }
          )
          card.style.rotate = ''
          back.finished.then(reset, reset)
        }
      }

      let unbinds = [
        on(card, 'pointermove', event => {
          dx = event.clientX - startX
          if (!box) {
            let direction = getGestureDirection(
              dx,
              event.clientY - down.clientY
            )
            if (!direction) return
            if (direction === 'down' || direction === 'up') {
              forget?.()
              return
            }
            swiping = true
            startX = event.clientX
            dx = 0
            box = {
              height: card.offsetHeight,
              left: card.offsetLeft,
              top: card.offsetTop,
              width: card.offsetWidth
            }
            let pivot =
              down.clientY - card.getBoundingClientRect().top + SWIPE_RADIUS
            card.style.transformOrigin = `50% ${pivot}px`
            card.setPointerCapture(event.pointerId)
            card.classList.add('is-swiping')
          }
          card.style.rotate = `${getSwipeAngle(dx)}rad`
          let { enough, type } = getSwipeReaction(dx)
          let pressed = (getLiked() === (type === 'like')) !== enough
          if (shown?.type !== type || shown.pressed !== pressed) {
            shown = {
              ...box,
              pressed,
              thumb: 'side',
              type,
              x: type === 'like' ? 40 : box.width - 40,
              y: box.height / 2
            }
            onswipe(shown)
          }
        }),
        on(card, 'pointerup', () => {
          release(true)
        }),
        on(card, 'pointercancel', () => {
          release(false)
        })
      ]
      forget = () => {
        forget = undefined
        for (let i of unbinds) i()
      }
    })

    return () => {
      unbind()
      forget?.()
      reset()
    }
  }
}
