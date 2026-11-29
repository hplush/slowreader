import {
  closeLastPopup,
  openViewer,
  type ReactedPost,
  type ViewerAlbum
} from '@slowreader/core'
import { tick } from 'svelte'

export const VIEWER_ID = 'viewer'

const NAME = 'viewer-photo'

type OpenedAlbum = { postId?: string; revealed?: boolean } & Omit<
  ViewerAlbum,
  'postId'
>

let opener: HTMLElement | undefined
let photoShown: ((photo: HTMLElement) => void) | undefined

/**
 * Viewer calls it, when the photo of the opened slide is in DOM,
 * so the opening animation can fly to it.
 */
export function showViewerPhoto(photo: HTMLElement): void {
  photoShown?.(photo)
  photoShown = undefined
}

function waitPhoto(): Promise<HTMLElement | undefined> {
  return new Promise(resolve => {
    let timeout = setTimeout(() => {
      photoShown = undefined
      resolve(undefined)
    }, 1000)
    photoShown = photo => {
      clearTimeout(timeout)
      resolve(photo)
    }
  })
}

export function getOpenerSize(
  url: string
): undefined | { height: number; width: number } {
  if (!opener?.isConnected || opener.dataset.viewerUrl !== url) return undefined
  let rect = opener.getBoundingClientRect()
  return { height: rect.height, width: rect.width }
}

function isOnScreen(element: HTMLElement): boolean {
  let rect = element.getBoundingClientRect()
  return (
    rect.bottom > 0 &&
    rect.top < innerHeight &&
    rect.right > 0 &&
    rect.left < innerWidth
  )
}

function findOpener(url: string): HTMLElement | undefined {
  if (!opener?.isConnected) return undefined
  let scope = opener.closest('[data-viewer-scope]') ?? opener
  let found = [
    ...scope.querySelectorAll<HTMLElement>('[data-viewer-url]')
  ].find(element => element.dataset.viewerUrl === url)
  return found && isOnScreen(found) ? found : undefined
}

async function fly(
  from: HTMLElement | undefined,
  change: () => Promise<HTMLElement | undefined>
): Promise<void> {
  if (!document.startViewTransition) {
    await change()
    return
  }
  if (from) from.style.viewTransitionName = NAME
  let to: HTMLElement | undefined
  let transition = document.startViewTransition(async () => {
    if (from) from.style.viewTransitionName = ''
    to = await change()
    if (from && to) to.style.viewTransitionName = NAME
  })
  transition.ready.catch(() => {})
  await transition.finished.catch(() => {})
  if (to) to.style.viewTransitionName = ''
}

/**
 * Photo or video without size in the post would fly to the whole screen
 * and shrink after loading, but the opener already has the loaded file.
 */
function addOpenerSize(
  album: OpenedAlbum,
  url: string,
  element: HTMLElement
): OpenedAlbum {
  let media =
    element instanceof HTMLImageElement || element instanceof HTMLVideoElement
      ? element
      : element.querySelector<HTMLImageElement | HTMLVideoElement>('img, video')
  let size =
    media instanceof HTMLVideoElement
      ? { height: media.videoHeight, width: media.videoWidth }
      : { height: media?.naturalHeight ?? 0, width: media?.naturalWidth ?? 0 }
  if (!size.width) return album
  return {
    ...album,
    items: album.items.map(item => {
      if (item.url !== url || (item.size?.width && item.size.height)) {
        return item
      }
      return { ...item, size: { ...item.size, ...size } }
    })
  }
}

/**
 * Album of the card is loaded from the database on click, so the card
 * does not build it on every render.
 */
export function openViewerFrom(
  element: HTMLElement,
  album: OpenedAlbum | Promise<OpenedAlbum | undefined>,
  url: string,
  reacted?: ReactedPost
): void {
  opener = element
  void fly(isOnScreen(element) ? element : undefined, async () => {
    let loaded = await album
    if (!loaded) return undefined
    let shown = waitPhoto()
    openViewer(addOpenerSize(loaded, url, element), url, reacted)
    return shown
  })
}

export function closeViewer(photo: HTMLElement | undefined, url: string): void {
  let target = findOpener(url)
  void fly(target && photo, async () => {
    closeLastPopup()
    await tick()
    return target
  })
}
