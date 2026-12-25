import { atom, computed, onMount, type ReadableAtom } from 'nanostores'

import { fatal } from './errors.ts'
import {
  type LoadedPopup,
  type Popup,
  popups,
  type ViewerPopup
} from './popups/index.ts'
import { type PopupName, router } from './router.ts'

let prevPopups: Popup[] = []

/**
 * Popup models of the current route. Models of still opened popups are reused,
 * closed ones are destroyed.
 */
export const openedPopups: ReadableAtom<Popup[]> = computed(
  [router, fatal],
  (route, fatalError) => {
    let lastIndex = -1
    let nextPopups = (fatalError ? [] : route.popups).map((popup, index) => {
      lastIndex = index
      let prevPopup = prevPopups[index]
      if (prevPopup?.name === popup.popup && prevPopup.param === popup.param) {
        return prevPopup
      } else {
        if (prevPopup) prevPopup.destroy()
        return popups[popup.popup](popup.param)
      }
    })
    for (let closedPopup of prevPopups.slice(lastIndex + 1)) {
      closedPopup.destroy()
    }
    prevPopups = nextPopups
    return nextPopups
  }
)

type UsualPopup = Popup<Exclude<PopupName, 'viewer'>>

export type PopupsStatus = {
  fullscreen: undefined | ViewerPopup
} & (
  | {
      error: string | undefined
      last: LoadedPopup<UsualPopup>
      loading: boolean
      notFound: boolean
      other: UsualPopup[]
    }
  | {
      error: undefined
      last: undefined
      loading: undefined
      notFound: undefined
      other: []
    }
)

function withoutLast(fullscreen: undefined | ViewerPopup): PopupsStatus {
  return {
    error: undefined,
    fullscreen,
    last: undefined,
    loading: undefined,
    notFound: undefined,
    other: []
  }
}

export const popupsStatus = atom<PopupsStatus>(withoutLast(undefined))

function isUsual(popup: Popup): popup is UsualPopup {
  return popup.name !== 'viewer'
}

function isViewer(popup: Popup): popup is Popup<'viewer'> {
  return popup.name === 'viewer'
}

onMount(popupsStatus, () => {
  let unbindLoading: (() => void)[] = []
  let unbindPopups = openedPopups.subscribe(opened => {
    for (let unbind of unbindLoading) unbind()
    let usual = opened.filter(isUsual)
    let last = usual[usual.length - 1]
    let viewer = opened.find(isViewer)
    function update(): void {
      let loadedViewer =
        viewer && !viewer.loading.get() && !viewer.notFound && !viewer.error
          ? (viewer as ViewerPopup)
          : undefined
      if (last) {
        popupsStatus.set({
          error: last.error,
          fullscreen: loadedViewer,
          // Could not make proper branded type in Svelte
          last: last as LoadedPopup<UsualPopup>,
          loading: last.loading.get(),
          notFound: last.notFound,
          other: usual.slice(0, -1).toReversed().slice(0, 5)
        })
      } else {
        popupsStatus.set(withoutLast(loadedViewer))
      }
    }
    unbindLoading = []
    for (let popup of [last, viewer]) {
      if (popup) unbindLoading.push(popup.loading.listen(update))
    }
    update()
  })
  return () => {
    for (let unbind of unbindLoading) unbind()
    unbindPopups()
  }
})
