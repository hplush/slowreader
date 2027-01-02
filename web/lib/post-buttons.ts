import {
  mdiCheck,
  mdiContentCopy,
  mdiShareVariantOutline,
  mdiThumbDown,
  mdiThumbDownOutline,
  mdiThumbUp,
  mdiThumbUpOutline
} from '@mdi/js'
import {
  commonMessages,
  postMessages,
  type ReactedPost,
  togglePostReaction,
  trackInterest
} from '@slowreader/core'
import { computed, type ReadableAtom, type StoreValue } from 'nanostores'
import type { Attachment } from 'svelte/attachments'

import { playHaptic } from '../wrapper/index.ts'
import { createClipboard } from './clipboard.ts'
import { HOTKEYS } from './hotkeys.ts'
import { longPress } from './long-press.ts'
import { canShare, shareUrl } from './share.ts'

export interface PostButton {
  color?: 'dangerous' | 'success'
  hold?: {
    attach: Attachment<HTMLElement>
    name: string
    onclick: () => void
  }
  hotkey: string
  icon: string
  iconOnly: true
  id: string
  name: string
  onclick: () => void
  pressed?: boolean
}

export function getReactionText(
  t: StoreValue<typeof postMessages>,
  liked: boolean | undefined
): string {
  if (liked === undefined) return t.reactionRemoved
  return liked ? t.liked : t.disliked
}

export function getLikeButtons(
  t: StoreValue<typeof postMessages>,
  post: ReactedPost,
  liked: boolean | undefined,
  onreact: (liked: boolean | undefined) => void
): [PostButton, PostButton] {
  function react(type: 'dislike' | 'like'): void {
    let next = type === 'like'
    playHaptic('reaction')
    void togglePostReaction(post, liked, type)
    onreact(liked === next ? undefined : next)
  }
  return [
    {
      color: 'success',
      hotkey: HOTKEYS.like,
      icon: liked === true ? mdiThumbUp : mdiThumbUpOutline,
      iconOnly: true,
      id: 'like',
      name: t.like,
      onclick() {
        react('like')
      },
      pressed: liked === true
    },
    {
      color: 'dangerous',
      hotkey: HOTKEYS.dislike,
      icon: liked === false ? mdiThumbDown : mdiThumbDownOutline,
      iconOnly: true,
      id: 'dislike',
      name: t.dislike,
      onclick() {
        react('dislike')
      },
      pressed: liked === false
    }
  ]
}

export function createShareButton(
  getPost: () => ReactedPost | undefined,
  getUrl: () => string
): { copied: ReadableAtom<boolean>; share: ReadableAtom<PostButton> } {
  let { copied, copy } = createClipboard()

  function track(): void {
    let post = getPost()
    if (post) trackInterest(post, 'share')
  }

  function copyUrl(): void {
    track()
    void copy(getUrl())
  }

  let attach = longPress(
    () => {
      track()
      // Some browsers deny it until the tap is finished
      copy(getUrl()).catch(() => {})
    },
    () => {
      if (!copied.get()) void copy(getUrl())
    }
  )

  return {
    copied,
    share: computed(
      [copied, canShare, commonMessages, postMessages],
      (done, native, common, t): PostButton => {
        let color: PostButton['color'] = done ? 'success' : undefined
        if (native) {
          return {
            color,
            hold: { attach, name: t.copyUrl, onclick: copyUrl },
            hotkey: HOTKEYS.share,
            icon: done ? mdiContentCopy : mdiShareVariantOutline,
            iconOnly: true,
            id: 'share',
            name: done ? common.copied : t.share,
            onclick() {
              track()
              void shareUrl(getUrl())
            }
          }
        } else {
          return {
            color,
            hotkey: HOTKEYS.share,
            icon: done ? mdiCheck : mdiContentCopy,
            iconOnly: true,
            id: 'share',
            name: done ? common.copied : t.copyUrl,
            onclick: copyUrl
          }
        }
      }
    )
  }
}
