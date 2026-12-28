import { disableHotkeyHints } from '@slowreader/core'
import { getHotKeyHint, hotkeyMacCompat, type Transformer } from 'keyux'
import { computed } from 'nanostores'

export const macCompat = hotkeyMacCompat()

export const HOTKEYS = {
  close: 'escape',
  dislike: '-',
  editCategory: 'e',
  fast: 'alt+n',
  feedSettings: 'alt+c',
  feedStats: 'alt+i',
  hideFeeds: '-',
  hotkeys: '?',
  later: 'l',
  like: '=',
  menu: 'alt+m',
  nextFeed: 'alt+arrowdown',
  open: 'o',
  palette: 'ctrl+k',
  photo: 'p',
  previousFeed: 'alt+arrowup',
  read: 'r',
  readPage: 'alt+enter',
  refresh: 'alt+r',
  share: 's',
  showFeeds: '=',
  slow: 'alt+u'
}

export const readPageOutsideText: Transformer = [
  code => {
    let typing = document.activeElement?.matches(
      'textarea, [contenteditable], ' +
        'input:not([type=checkbox], [type=file], [type=radio], [type=range])'
    )
    return typing && code === HOTKEYS.readPage ? false : code
  },
  code => code
]

export function getHint(hotkey: string): string {
  return getHotKeyHint(window, hotkey, [macCompat])
}

/**
 * Buttons spread it on the element, where CSS draws the key by `::after`.
 * `<kbd>` in every card would be too many elements for phones.
 */
export const hotkeyHint = computed(
  disableHotkeyHints,
  disabled =>
    (
      hotkey: string | undefined,
      place: 'above' | 'below' | 'corner' | 'end'
    ): object => {
      if (disabled || !hotkey) return {}
      return { 'data-hint': getHint(hotkey), 'data-hint-place': place }
    }
)
