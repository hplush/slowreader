import {
  openViewer,
  type ReactedPost,
  type ViewerAlbum
} from '@slowreader/core'

export const VIEWER_ID = 'viewer'

type OpenedAlbum = { postId?: string; revealed?: boolean } & Omit<
  ViewerAlbum,
  'postId'
>

let opener: HTMLElement | undefined

export function getOpenerSize(
  url: string
): undefined | { height: number; width: number } {
  if (!opener?.isConnected || opener.dataset.viewerUrl !== url) return undefined
  let rect = opener.getBoundingClientRect()
  return { height: rect.height, width: rect.width }
}

/**
 * Photo or video without size in the post would take the whole screen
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
  void Promise.resolve(album).then(loaded => {
    if (loaded) openViewer(addOpenerSize(loaded, url, element), url, reacted)
  })
}
