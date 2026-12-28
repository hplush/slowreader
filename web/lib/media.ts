import {
  chooseKnownMediaCopy,
  chooseMediaCopy,
  getMediaFileName,
  isLoaderMedia,
  isMediaCached,
  loadLoaderMedia,
  loadMediaBlob,
  loadPageMedia,
  type MediaPlace,
  type PostMedia
} from '@slowreader/core'
import type { Attachment } from 'svelte/attachments'

import type { MediaPart, MediaPartRequest, StreamPath } from '../workers/sw.ts'

interface VideoSlot {
  auto: boolean
  leave?(): void
  load?(): void
}

let slots = new Map<Element, VideoSlot>()
let visible = new Set<Element>()
let dismissed = new WeakSet<Element>()
let started = new WeakSet<HTMLVideoElement>()
let silenced = new WeakSet<HTMLVideoElement>()
let starting: ReturnType<typeof setTimeout> | undefined
let places = new Map<Element, MediaPlace>()
let scopes: Element[] = []
let focusedPost: Element | undefined
let watcher: IntersectionObserver | undefined

function findVideo(node: Element): HTMLVideoElement | null {
  return node instanceof HTMLVideoElement ? node : node.querySelector('video')
}

function pauseSilently(video: HTMLVideoElement): void {
  if (video.paused) return
  started.delete(video)
  silenced.add(video)
  video.pause()
}

function isOnScreen(node: Element, part: number): boolean {
  let rect = node.getBoundingClientRect()
  let shown = Math.min(rect.bottom, innerHeight) - Math.max(rect.top, 0)
  return shown >= Math.min(rect.height, innerHeight) * part
}

function isPlayable(node: Element, focused: boolean): boolean {
  // Post with a tall video can be higher than the screen
  if (focused) return isOnScreen(node, 0.5)
  let video = findVideo(node)
  return isOnScreen(node, video && started.has(video) ? 0.9 : 1)
}

function pauseUnpicked(): Element | undefined {
  // Mouse could scroll the page away from the post in focus
  let focused = !!focusedPost && isOnScreen(focusedPost, 0.01)
  let scope = focused ? focusedPost : scopes.at(-1)
  let videos = [...slots.keys()].map(node => [node, findVideo(node)] as const)
  let picked = videos.some(([, i]) => i && !i.paused && !started.has(i))
    ? undefined
    : [...visible]
        .toSorted((a, b) => {
          return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
            ? -1
            : 1
        })
        .find(node => {
          return (
            slots.get(node)!.auto &&
            !dismissed.has(node) &&
            (!scope || scope.contains(node)) &&
            isPlayable(node, focused)
          )
        })
  for (let [node, video] of videos) {
    if (video && started.has(video) && node !== picked) pauseSilently(video)
  }
  return picked
}

function startMuted(node: Element, video: HTMLVideoElement): void {
  video.muted = true
  started.add(video)
  video.play().catch(() => {
    if (video.paused && started.delete(video)) dismissed.add(node)
  })
}

function isUnwatched(video: HTMLVideoElement): boolean {
  return video.paused && video.played.length === 0
}

function autoplay(calm: boolean): void {
  let node = pauseUnpicked()
  if (!node) return
  let video = findVideo(node)
  if (!video) {
    // Loading replaces the button and would lose the keyboard focus
    if (calm && !node.contains(document.activeElement)) {
      slots.get(node)!.load?.()
    }
  } else if (
    video.paused &&
    video.networkState !== video.NETWORK_EMPTY &&
    (calm || video.readyState > 0)
  ) {
    startMuted(node, video)
  }
}

function getDistance(node: Element): number {
  let rect = node.getBoundingClientRect()
  return Math.max(rect.top - innerHeight, -rect.bottom, 0)
}

function loadAhead(): void {
  let scope = scopes.at(-1)
  let free = 2
  let waiting: Element[] = []
  for (let [node, slot] of slots) {
    let place = places.get(node)
    if (!slot.auto || place === 'far' || (scope && !scope.contains(node))) {
      continue
    }
    let video = findVideo(node)
    if (video && !isUnwatched(video)) continue
    if (video && video.preload !== 'none') {
      free -= 1
    } else if (place && (video || !node.contains(document.activeElement))) {
      waiting.push(node)
    }
  }
  let closest = waiting.toSorted((a, b) => getDistance(a) - getDistance(b))
  for (let node of closest.slice(0, Math.max(free, 0))) {
    let video = findVideo(node)
    if (video) {
      video.preload = 'metadata'
    } else {
      slots.get(node)!.load?.()
    }
  }
}

function reviseVideos(): void {
  if (slots.size === 0) return
  autoplay(false)
  loadAhead()
  // Fast scroll must not load every video on the way
  clearTimeout(starting)
  starting = setTimeout(autoplay, 300, true)
}

function pauseOthers(event: Event): void {
  for (let node of slots.keys()) {
    let video = findVideo(node)
    if (video && video !== event.target) pauseSilently(video)
  }
}

function dismissPaused(event: Event): void {
  let video = event.target as HTMLVideoElement
  let node = event.currentTarget as Element
  let silent = silenced.delete(video)
  // The event is async and the video could be started again before it
  if (!video.paused) return
  if (!silent) dismissed.add(node)
  if (started.delete(video) && video.ended) reviseVideos()
}

function keepUnmuted(event: Event): void {
  let video = event.target as HTMLVideoElement
  if (!video.muted) started.delete(video)
}

/**
 * Only one video plays at the same time and only on the screen.
 * With `auto` the upper of videos fully on the screen is started
 * without sound, and the next one after its end.
 */
export function watchVideo(slot: VideoSlot): Attachment<HTMLElement> {
  return node => {
    watcher ??= new IntersectionObserver(
      entries => {
        for (let entry of entries) {
          if (!slots.has(entry.target)) continue
          if (entry.isIntersecting) {
            visible.add(entry.target)
          } else {
            visible.delete(entry.target)
            dismissed.delete(entry.target)
            let video = findVideo(entry.target)
            if (video) pauseSilently(video)
          }
        }
        reviseVideos()
      },
      // Few thresholds miss the moment a tall video covers the screen
      { threshold: Array.from({ length: 101 }, (_, i) => i / 100) }
    )
    let controller = new AbortController()
    let options = { capture: true, signal: controller.signal }
    node.addEventListener('play', pauseOthers, options)
    node.addEventListener('pause', dismissPaused, options)
    node.addEventListener('volumechange', keepUnmuted, options)
    node.addEventListener('loadstart', reviseVideos, options)
    node.addEventListener('loadedmetadata', reviseVideos, options)
    slots.set(node, slot)
    watcher.observe(node)
    let unwatch = slot.auto
      ? watchPlace(node, place => {
          let video = findVideo(node)
          if (place === 'far' && video && isUnwatched(video)) slot.leave?.()
          places.set(node, place)
          reviseVideos()
        })
      : undefined
    return () => {
      controller.abort()
      unwatch?.()
      slots.delete(node)
      visible.delete(node)
      places.delete(node)
      watcher!.unobserve(node)
    }
  }
}

/**
 * For a popup or the viewer, which takes user’s attention from the page
 * under it.
 */
export const autoplayOnlyInside: Attachment = popup => {
  scopes.push(popup)
  for (let node of slots.keys()) {
    let video = findVideo(node)
    if (video && !popup.contains(node)) pauseSilently(video)
  }
  reviseVideos()
  return () => {
    scopes = scopes.filter(i => i !== popup)
    reviseVideos()
  }
}

/**
 * For a card in the feed: keyboard user reads the post in focus,
 * not the upper one on the screen.
 */
export const autoplayInFocus: Attachment = post => {
  if (!post.matches(':focus-visible')) return undefined
  focusedPost = post
  reviseVideos()
  return () => {
    if (focusedPost !== post) return
    focusedPost = undefined
    // The upper video must not start before the next post takes the focus
    queueMicrotask(reviseVideos)
  }
}

export function hiddenControls(
  url: string,
  protect: boolean
): string | undefined {
  if (protect) return 'nodownload noremoteplayback'
  if (isLoaderMedia(url)) return 'nodownload'
  return undefined
}

export function playIfVisible(video: HTMLVideoElement): void {
  if ([...visible].some(node => node.contains(video))) {
    video.play().catch(() => {})
  }
}

let streams = new Map<
  string,
  { player: HTMLVideoElement; signal: AbortSignal; url: string }
>()

async function loadPart(request: MediaPartRequest): Promise<MediaPart> {
  let stream = streams.get(request.token)
  let response = await (stream &&
    loadLoaderMedia(
      stream.url,
      stream.signal,
      request,
      isUnwatched(stream.player) ? 'soon' : 'now'
    ))
  if (!response) return { missing: true }
  return {
    body: await response.arrayBuffer(),
    headers: [...response.headers],
    missing: false,
    status: response.status
  }
}

function answerToPlayer(event: MessageEvent<MediaPartRequest>): void {
  let port = event.ports[0]!
  loadPart(event.data).then(
    part => {
      port.postMessage(part, part.missing ? [] : [part.body])
    },
    () => {
      port.postMessage({ missing: true } satisfies MediaPart)
    }
  )
}

/**
 * Only service worker can give a file to the video player by parts.
 * Dev server and the first visit do not have it.
 */
export function canStreamMedia(): boolean {
  return 'serviceWorker' in navigator && !!navigator.serviceWorker.controller
}

/**
 * Random URL does not tell the post to the server, if the service worker
 * misses the request, and does not work after the video was closed.
 */
function openStream(
  url: string,
  player: HTMLVideoElement,
  signal: AbortSignal
): StreamPath {
  navigator.serviceWorker.addEventListener('message', answerToPlayer)
  let token = crypto.randomUUID()
  streams.set(token, { player, signal, url })
  signal.addEventListener('abort', () => {
    streams.delete(token)
  })
  return `/stream/${token}`
}

interface View {
  listeners: Set<(place: MediaPlace) => void>
  near: boolean | undefined
  nearby: IntersectionObserver
  seen: boolean | undefined
}

let viewer: IntersectionObserver | undefined
let nearbies = new WeakMap<Element, IntersectionObserver>()
let views = new WeakMap<Element, View>()

function getPlace(view: View): MediaPlace {
  if (view.seen) return 'screen'
  return view.near ? 'near' : 'far'
}

function tellPlace(
  entries: IntersectionObserverEntry[],
  key: 'near' | 'seen'
): void {
  for (let entry of entries) {
    let view = views.get(entry.target)
    if (!view) continue
    view[key] = entry.isIntersecting
    if (view.near === undefined || view.seen === undefined) continue
    for (let listener of view.listeners) listener(getPlace(view))
  }
}

/**
 * Margin around the browser’s window does not reach inside of an element
 * with own scroll, like the page or a popup, so the margin is set on it.
 */
function watchNearby(element: Element): IntersectionObserver {
  let scroller = element.parentElement
  while (
    scroller &&
    !/auto|scroll/.test(getComputedStyle(scroller).overflowY)
  ) {
    scroller = scroller.parentElement
  }
  let nearby = nearbies.get(scroller ?? document.body)
  if (!nearby) {
    nearby = new IntersectionObserver(
      entries => {
        tellPlace(entries, 'near')
      },
      { root: scroller, rootMargin: '100% 0px' }
    )
    nearbies.set(scroller ?? document.body, nearby)
  }
  nearby.observe(element)
  return nearby
}

/**
 * `<video>` has own listeners for the file and for the poster, and the browser
 * tells the current state only to the first of them.
 */
function watchPlace(
  element: Element,
  listener: (place: MediaPlace) => void
): () => void {
  viewer ??= new IntersectionObserver(entries => {
    tellPlace(entries, 'seen')
  })
  let view = views.get(element)
  if (view) {
    view.listeners.add(listener)
    if (view.near !== undefined && view.seen !== undefined) {
      listener(getPlace(view))
    }
  } else {
    view = {
      listeners: new Set([listener]),
      near: undefined,
      nearby: watchNearby(element),
      seen: undefined
    }
    views.set(element, view)
    viewer.observe(element)
  }
  let watched = view
  return () => {
    if (watched.listeners.delete(listener) && watched.listeners.size === 0) {
      views.delete(element)
      viewer!.unobserve(element)
      watched.nearby.unobserve(element)
    }
  }
}

/**
 * Browser can’t load media of some loaders by URL, like `telegram:` URL,
 * so the app loads its file and shows it by a local URL.
 * Media on the screen is loaded first, then media within one screen from it.
 * The rest of the page waits for the scroll.
 *
 * `web` is `false`, when `<source>` tags already have the web URL.
 * `keep` saves the file to the cache with any settings, for avatars.
 * `once` forgets the local URL after the image loading, so user can not
 * open the file of a protected post in a new tab.
 * `stream` loads only the watched parts of the video, if the file
 * is not in the cache.
 * `copies` are smaller files of the image. The smallest one, which is enough
 * for the element, is shown, if the device has no file from `url` yet.
 * `published` is the post’s date for the file name on saving.
 */
let measuring: [HTMLElement, (width: number) => void][] = []

function measureWidthsInOneLayout(
  element: HTMLElement,
  callback: (width: number) => void
): void {
  if (measuring.push([element, callback]) > 1) return
  queueMicrotask(() => {
    let batch = measuring
    measuring = []
    let widths = batch.map(([measured]) => measured.clientWidth)
    for (let [index, [, measured]] of batch.entries()) measured(widths[index]!)
  })
}

export function mediaSrc(
  best: null | string | undefined,
  {
    attribute = 'src',
    copies,
    keep = false,
    once = false,
    published,
    stream = false,
    web = true
  }: {
    attribute?: 'poster' | 'src'
    copies?: PostMedia['copies']
    keep?: boolean
    once?: boolean
    published?: null | number
    stream?: boolean
    web?: boolean
  } = {}
): Attachment<HTMLElement> {
  function show(
    element: HTMLElement,
    url: null | string | undefined
  ): (() => void) | undefined {
    let controller = new AbortController()
    let loading: Promise<Blob | StreamPath> | undefined
    if (url && stream && isLoaderMedia(url) && canStreamMedia()) {
      loading = isMediaCached(url).then<Blob | StreamPath>(cached => {
        controller.signal.throwIfAborted()
        return cached
          ? loadMediaBlob(url, keep, controller.signal)!
          : openStream(url, element as HTMLVideoElement, controller.signal)
      })
    } else if (url) {
      let media = loadPageMedia(url, keep, controller.signal)
      if (media) {
        loading = media.blob
        let unwatch = watchPlace(element, media.setPlace)
        controller.signal.addEventListener('abort', unwatch)
        loading.then(unwatch, unwatch)
      }
    }
    if (!loading) {
      if (web && url) {
        element.setAttribute(attribute, url)
      } else if (web) {
        element.removeAttribute(attribute)
      }
      return undefined
    }
    let local: string | undefined
    let removed = false
    loading.then(
      file => {
        if (removed) return
        if (typeof file === 'string') {
          local = file
        } else {
          // Firefox saves an image from a Blob without a name as “No name”
          let named = new File([file], getMediaFileName(published), {
            type: file.type
          })
          local = URL.createObjectURL(named)
        }
        if (once) {
          element.addEventListener(
            'load',
            () => {
              URL.revokeObjectURL(local!)
            },
            { once: true }
          )
        }
        element.setAttribute(attribute, local)
      },
      () => {
        if (removed) return
        // Components show the broken media by this event
        if (attribute === 'src') element.dispatchEvent(new Event('error'))
      }
    )
    return () => {
      removed = true
      controller.abort()
      if (local) URL.revokeObjectURL(local)
    }
  }

  return element => {
    if (!best || !copies) return show(element, best)
    let left = false
    let hide: (() => void) | undefined
    measureWidthsInOneLayout(element, clientWidth => {
      if (left) return
      // Element without known size has no width before the file is loaded
      if (clientWidth === 0) {
        hide = show(element, best)
        return
      }
      let media = { copies, url: best }
      let width = clientWidth * devicePixelRatio
      let known = chooseKnownMediaCopy(media, width)
      if (known) {
        hide = show(element, known)
        return
      }
      void chooseMediaCopy(media, width)
        .catch(() => best)
        .then(url => {
          if (!left) hide = show(element, url)
        })
    })
    return () => {
      left = true
      hide?.()
    }
  }
}
