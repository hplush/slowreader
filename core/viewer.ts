import { nanoid } from 'nanoid/non-secure'
import { computed } from 'nanostores'

import { loadFeed } from './feed.ts'
import { loadPopupPost } from './popups/post.ts'
import {
  addMediaSizes,
  isPhoto,
  isRoundVideo,
  type PostMedia,
  type ReaderMedia,
  revealedMedia,
  revealMedia
} from './post.ts'
import { type ReactedPost, trackInterest } from './reactions.ts'
import { openPopup } from './router.ts'
import { showSensitiveMedia } from './settings.ts'

export type ViewerAlbum = {
  items: ReaderMedia[]
  postId: string
  protect: boolean
  published: null | number | undefined
}

export const isSensitiveHidden = computed(
  [showSensitiveMedia, revealedMedia],
  (show, revealed) => (media: PostMedia) => {
    return !!media.sensitive && !show && !revealed.has(media.url)
  }
)

function isViewerMedia(media: PostMedia): boolean {
  if (media.type.startsWith('video')) return !isRoundVideo(media)
  return isPhoto(media)
}

/**
 * Photos of the post in the order of the screen: images of the text,
 * then attached ones.
 */
export function getViewerItems(media: ReaderMedia[]): ReaderMedia[] {
  let items = media.filter(isViewerMedia)
  return [...items.filter(i => i.fromText), ...items.filter(i => !i.fromText)]
}

/**
 * Cards tell screen readers about the photo hotkey only for these posts,
 * and the hotkey opens the content warning above the photos.
 */
export function hasPhotos(
  ...posts: (
    | { media?: null | PostMedia[] }
    | { missing: true }
    | null
    | undefined
  )[]
): boolean {
  return posts.some(post => {
    return (
      post &&
      'media' in post &&
      post.media?.some(i => isPhoto(i) || i.type.startsWith('video'))
    )
  })
}

let lastOpenedAlbum: undefined | ViewerAlbum

/**
 * Album of a stored post or of its quote, built the same way on opening
 * from a card and on reload, so the photo number stays the same.
 */
export async function loadViewerAlbum(
  source: string
): Promise<undefined | ViewerAlbum> {
  let [, field, target = ''] = /^(?:(quoted|replied):)?(.*)$/.exec(source)!
  let post = await loadPopupPost(target)
  if (!post) return undefined
  let feedId = post.feedId ?? post.author?.feedId
  let protect = !!(feedId && (await loadFeed(feedId))?.protected)
  if (field === 'quoted' || field === 'replied') {
    let quoted = post[field]
    if (!quoted || quoted.missing) return undefined
    return {
      items: getViewerItems(addMediaSizes(quoted.media, quoted.mediaSizes)),
      postId: source,
      protect,
      published: quoted.publishedAt
    }
  }
  return {
    items: getViewerItems(addMediaSizes(post.media, post.mediaSizes)),
    postId: source,
    protect,
    published: post.publishedAt
  }
}

/**
 * Album from the opener, so the viewer opens without a database read.
 */
export async function takeViewerAlbum(
  source: string
): Promise<undefined | ViewerAlbum> {
  if (lastOpenedAlbum?.postId === source) return lastOpenedAlbum
  return loadViewerAlbum(source)
}

export function parseViewerParam(
  param: string
): undefined | { index: number; source: string } {
  let match = /^(\d+):(.+)$/.exec(param)
  if (!match) return undefined
  return { index: Number(match[1]) - 1, source: match[2]! }
}

export function stringifyViewerParam(index: number, source: string): string {
  return `${index + 1}:${source}`
}

/**
 * Opens the photo with `url`. Album without `postId` is not stored
 * and the viewer will be closed on reload.
 */
export function openViewer(
  album: {
    postId?: string
    revealed?: boolean
  } & Omit<ViewerAlbum, 'postId'>,
  url: string,
  reacted?: ReactedPost
): void {
  let index = album.items.findIndex(i => i.url === url)
  // Old versions saved posts with another URL for images with `srcset`
  let alone = index === -1
  lastOpenedAlbum = {
    items: alone ? [{ type: 'image', url }] : album.items,
    postId: (!alone && album.postId) || nanoid(),
    protect: album.protect,
    published: album.published
  }
  if (album.revealed) revealMedia(album.items)
  if (reacted) trackInterest(reacted, 'open')
  openPopup(
    'viewer',
    stringifyViewerParam(alone ? 0 : index, lastOpenedAlbum.postId)
  )
}

type Size = { height: number; width: number }

export type ViewerScreen = {
  barAtTop: boolean
  barHeight: number
  height: number
  width: number
}

export type ViewerFit = { height: number; scale: number; width: number }

export type ViewerBox = {
  canvasHeight: number
  canvasWidth: number
  height: number
  left: number
  top: number
  width: number
}

export function getViewerFit(
  size: Size | undefined,
  screen: ViewerScreen
): undefined | ViewerFit {
  if (!size) return undefined
  let scale = Math.min(
    screen.width / size.width,
    (screen.height - screen.barHeight) / size.height,
    1
  )
  return { height: size.height * scale, scale, width: size.width * scale }
}

/**
 * Long screenshot is zoomed to the full width, not only to 3×.
 */
export function getViewerClickZoom(
  fit: ViewerFit,
  screen: ViewerScreen
): number {
  return Math.max(3, screen.width / fit.width)
}

export function getViewerMaxZoom(fit: ViewerFit, screen: ViewerScreen): number {
  return 2 * Math.max(getViewerClickZoom(fit, screen), 1 / fit.scale)
}

/**
 * Smooth scaling blurs pixels of zoomed photo. Pixelated mode looks uneven
 * while one photo pixel is less than 3 screen pixels.
 */
export function isViewerPixelated(
  fit: ViewerFit,
  zoom: number,
  pixelRatio: number
): boolean {
  return zoom > 1 && fit.scale * zoom * pixelRatio >= 3
}

/**
 * Without the zoom, a photo, which already fills the card on mobile, would open
 * in the same size.
 */
export function getViewerOpenZoom(
  fit: ViewerFit,
  opener: Size,
  screen: ViewerScreen
): number {
  if (fit.width > opener.width * 1.2) return 1
  let zoom = Math.min(3, screen.height / fit.height)
  if (fit.width > fit.height) {
    zoom = Math.min(zoom, Math.max(2, fit.width / fit.height))
  }
  return zoom < 1.2 ? 1 : zoom
}

export function getViewerBox(
  fit: undefined | ViewerFit,
  zoom: number,
  screen: ViewerScreen
): ViewerBox {
  let { barHeight, height, width } = screen
  let base = fit ?? { height: height - barHeight, width }
  let boxWidth = base.width * zoom
  let boxHeight = base.height * zoom
  // Photo moves from the center of the fit box only to stay on the screen
  let center = (screen.barAtTop ? barHeight : 0) + (height - barHeight) / 2
  return {
    canvasHeight: Math.max(height, boxHeight),
    canvasWidth: Math.max(width, boxWidth),
    height: boxHeight,
    left: Math.max(0, (width - boxWidth) / 2),
    top:
      boxHeight < height
        ? Math.min(Math.max(center - boxHeight / 2, 0), height - boxHeight)
        : 0,
    width: boxWidth
  }
}

/**
 * Zoomed photo goes over the bar, so the bar hides this part to keep
 * uncovered buttons visible and clickable.
 */
export function getViewerBarCover(
  box: ViewerBox,
  scroll: { left: number; top: number },
  screen: ViewerScreen
): { bottom: number; left: number; right: number; top: number } {
  let left = box.left - scroll.left
  let top =
    box.top -
    scroll.top -
    (screen.barAtTop ? 0 : screen.height - screen.barHeight)
  return { bottom: top + box.height, left, right: left + box.width, top }
}

export function getViewerScrollEdges(
  box: ViewerBox,
  scrollTop: number,
  screen: ViewerScreen
): { bottom: boolean; top: boolean } {
  let max = box.canvasHeight - screen.height
  return { bottom: scrollTop >= max - 1, top: max <= 1 || scrollTop <= 1 }
}

export type ViewerTap = { time: number; x: number; y: number }

export function isViewerDoubleTap(
  last: undefined | ViewerTap,
  tap: ViewerTap
): boolean {
  return (
    !!last &&
    tap.time - last.time < 300 &&
    Math.hypot(tap.x - last.x, tap.y - last.y) < 30
  )
}

/**
 * `undefined` while the finger is too close to the start point to tell
 * a gesture from a tap.
 */
export function getGestureDirection(
  dx: number,
  dy: number
): 'down' | 'left' | 'right' | 'up' | undefined {
  if (Math.hypot(dx, dy) <= 8) return undefined
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left'
  return dy > 0 ? 'down' : 'up'
}

/**
 * Pass edges from the swipe start: reaching an edge during the swipe
 * must not close the viewer.
 */
export function isViewerCloseSwipe(
  edges: { bottom: boolean; top: boolean },
  dx: number,
  dy: number
): boolean {
  return Math.abs(dy) > Math.abs(dx) && (dy > 0 ? edges.top : edges.bottom)
}

/**
 * Returns `undefined` until finger moved enough to know the direction.
 * Touch pans zoomed photo and swipes photos by native scroll, so `pan`
 * and `swipe` are only for mouse. Mouse pans zoomed photo instead of closing.
 */
export function getViewerDragAxis(
  edges: { bottom: boolean; top: boolean },
  zoom: number,
  mouse: boolean,
  dx: number,
  dy: number
): 'close' | 'none' | 'pan' | 'swipe' | undefined {
  let direction = getGestureDirection(dx, dy)
  if (!direction) return undefined
  if (zoom > 1 && mouse) return 'pan'
  if (isViewerCloseSwipe(edges, dx, dy)) return 'close'
  if (mouse && (direction === 'left' || direction === 'right')) return 'swipe'
  return 'none'
}

/**
 * `1` moves to the photo on the right side of the screen.
 */
export function getViewerSwipeStep(
  dx: number,
  duration: number,
  screen: ViewerScreen
): -1 | 0 | 1 {
  if (Math.abs(dx) > screen.width * 0.2 || Math.abs(dx) / duration > 0.5) {
    return dx < 0 ? 1 : -1
  }
  return 0
}

/**
 * Horizontal and pinch wheels are left to the browser.
 */
export function getViewerHeaderWheel(
  wheel: {
    ctrlKey: boolean
    deltaMode: number
    deltaX: number
    deltaY: number
  },
  previewsOverflow: boolean
): { by: number; type: 'scroll' } | { delta: number; type: 'go' } | undefined {
  if (wheel.ctrlKey || Math.abs(wheel.deltaX) >= Math.abs(wheel.deltaY)) {
    return undefined
  }
  if (previewsOverflow) {
    let by = wheel.deltaMode === 1 ? wheel.deltaY * 16 : wheel.deltaY
    return { by, type: 'scroll' }
  }
  return { delta: Math.sign(wheel.deltaY), type: 'go' }
}

export function isViewerDragFar(dragY: number, screen: ViewerScreen): boolean {
  return Math.abs(dragY) > screen.height * 0.2
}

export function isViewerDragClosing(
  dragY: number,
  duration: number,
  screen: ViewerScreen
): boolean {
  return isViewerDragFar(dragY, screen) || Math.abs(dragY) / duration > 0.5
}

export function getViewerZoomScroll(
  before: ViewerBox,
  after: ViewerBox,
  scroll: { left: number; top: number },
  point: { x: number; y: number }
): { left: number; top: number } {
  let u = (scroll.left + point.x - before.left) / before.width
  let v = (scroll.top + point.y - before.top) / before.height
  return {
    left: after.left + u * after.width - point.x,
    top: after.top + v * after.height - point.y
  }
}

/**
 * Pinch stretches the already drawn photo and applies the zoom only
 * on release, since a new size on every finger move redraws and decodes
 * the photo. The point of the photo under the fingers follows them.
 */
export function getViewerPinch(
  before: ViewerBox,
  after: ViewerBox,
  scroll: { left: number; top: number },
  start: { x: number; y: number },
  center: { x: number; y: number },
  screen: ViewerScreen
): {
  scale: number
  scroll: { left: number; top: number }
  x: number
  y: number
} {
  let target = getViewerZoomScroll(before, after, scroll, start)
  let left = Math.min(
    Math.max(target.left + start.x - center.x, 0),
    after.canvasWidth - screen.width
  )
  let top = Math.min(
    Math.max(target.top + start.y - center.y, 0),
    after.canvasHeight - screen.height
  )
  return {
    scale: after.width / before.width,
    scroll: { left, top },
    x: after.left - left - before.left + scroll.left,
    y: after.top - top - before.top + scroll.top
  }
}
