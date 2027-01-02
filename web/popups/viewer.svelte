<script lang="ts">
  import {
    mdiArrowDown,
    mdiChevronLeft,
    mdiChevronRight,
    mdiClose,
    mdiEyeOutline,
    mdiPlay,
    mdiShareVariantOutline,
    mdiUnfoldMoreVertical
  } from '@mdi/js'
  import {
    closeLastPopup,
    commonMessages,
    downloadedMedia,
    getMediaPreview,
    getViewerBarCover,
    getViewerBox,
    getViewerClickZoom,
    getViewerDragAxis,
    getViewerFit,
    getViewerHeaderWheel,
    getViewerMaxZoom,
    getViewerOpenZoom,
    getViewerPinch,
    getViewerScrollEdges,
    getViewerSwipeStep,
    getViewerZoomScroll,
    i18nFormat,
    ignoreAbortError,
    isLoaderMedia,
    isSensitiveHidden,
    isViewerCloseSwipe,
    isViewerDoubleTap,
    isViewerDragClosing,
    isViewerDragFar,
    isViewerPixelated,
    layoutType,
    loadMediaFile,
    type ReaderMedia,
    reportLoader,
    revealMedia,
    saveData,
    postMessages as t,
    useReducedMotion,
    viewerAlt,
    type ViewerBox,
    type ViewerFit,
    type ViewerPopup,
    type ViewerTap,
    viewerThumbnails
  } from '@slowreader/core'
  import { flushSync, onMount, tick, untrack } from 'svelte'
  import type { Attachment } from 'svelte/attachments'
  import { on } from 'svelte/events'
  import { SvelteMap, SvelteSet } from 'svelte/reactivity'
  import { devicePixelRatio } from 'svelte/reactivity/window'

  import { waitImageDecoded } from '../lib/image.ts'
  import { autoplayOnlyInside, hiddenControls, mediaSrc } from '../lib/media.ts'
  import { canShare, canShareFiles, shareFile, shareUrl } from '../lib/share.ts'
  import { getOpenerSize, VIEWER_ID } from '../lib/viewer.ts'
  import { systemReducedMotion } from '../stores/media-queries.ts'
  import BrokenImage from '../ui/broken-image.svelte'
  import Button from '../ui/button.svelte'
  import Clickable from '../ui/clickable.svelte'
  import Icon from '../ui/icon.svelte'
  import { playHaptic } from '../wrapper/index.ts'

  let { popup }: { popup: ViewerPopup } = $props()

  let { album, current, hasAlt, thumbnails } = $derived(popup)
  let items = $derived(album.items)
  let index = $derived($current)
  let item = $derived(items[index]!)
  /**
   * Counter shows the target photo at once, while the strip still scrolls
   * to it. The URL is changed only after the scroll.
   */
  let visible = $state(untrack(() => popup.current.get()))
  let visibleItem = $derived(items[visible]!)
  let scrollingTo = false

  let width = $state(innerWidth)
  let height = $state(innerHeight)
  let barHeight = $state(0)
  let zoom = $state(1)
  let original = $derived(zoom > 1)
  let altShown = $derived(
    $viewerAlt &&
      !!visibleItem.alt &&
      !$isSensitiveHidden(visibleItem) &&
      !original
  )
  let dragY = $state(0)
  let pinchView: { scale: number; x: number; y: number } | undefined = $state()
  let scroll = $state({ left: 0, top: 0 })
  let dragging = $state(false)
  let swipeX = $state(0)
  let sliding = $state(false)
  let under = $state(untrack(() => popup.current.get()))
  let depth = $state(0)

  let natural = new SvelteMap<string, { height: number; width: number }>()
  let loaded = new SvelteSet<string>()
  let broken = new SvelteSet<string>()
  let thumbnailRatios = new SvelteMap<string, number>()

  let strip: HTMLElement | undefined
  let bar: HTMLElement | undefined = $state()
  let slides: HTMLElement[] = $state([])
  let shown = -1

  let position = $derived(
    $t.imagePosition({
      current: $i18nFormat.number(visible + 1),
      total: $i18nFormat.number(items.length)
    })
  )

  function getSize(
    media: ReaderMedia
  ): { height: number; width: number } | undefined {
    if (media.size?.width && media.size.height) {
      return { height: media.size.height, width: media.size.width }
    }
    return natural.get(media.url)
  }

  let screen = $derived({
    barAtTop: $layoutType !== 'mobile',
    barHeight,
    height,
    width
  })

  function getFit(media: ReaderMedia): undefined | ViewerFit {
    return getViewerFit(getSize(media), screen)
  }

  function getBox(media: ReaderMedia, scale: number): ViewerBox {
    return getViewerBox(getFit(media), scale, screen)
  }

  let barClip = $derived.by(() => {
    if (zoom <= 1) return undefined
    let { bottom, left, right, top } = getViewerBarCover(
      getBox(item, zoom),
      { left: scroll.left, top: scroll.top - dragY },
      screen
    )
    return (
      `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ` +
      `${left}px ${top}px, ${right}px ${top}px, ` +
      `${right}px ${bottom}px, ${left}px ${bottom}px, ${left}px ${top}px)`
    )
  })

  let pixelated = $derived.by(() => {
    let fit = getFit(item)
    return !!fit && isViewerPixelated(fit, zoom, devicePixelRatio.current ?? 1)
  })

  let edges = $derived(
    getViewerScrollEdges(getBox(item, zoom), scroll.top, screen)
  )

  function isPlayer(media: ReaderMedia): boolean {
    return media.type.startsWith('video') && !media.type.endsWith(';mode=gif')
  }

  function playWhenShown(slideIndex: number): Attachment<HTMLVideoElement> {
    return video => {
      if (slideIndex !== index) {
        video.pause()
        return undefined
      }
      function start(): void {
        video.muted = false
        video.play().catch((error: unknown) => {
          if (
            error instanceof DOMException &&
            error.name === 'NotAllowedError'
          ) {
            video.muted = true
            video.play().catch(() => {})
          }
        })
      }
      if (video.readyState >= video.HAVE_FUTURE_DATA) {
        start()
        return undefined
      }
      return on(video, 'canplay', start, { once: true })
    }
  }

  function isPhotoShown(): boolean {
    let media = slides[index]?.querySelector('.viewer_media')
    return media instanceof HTMLVideoElement
      ? media.videoWidth > 0
      : media instanceof HTMLImageElement && media.naturalWidth > 0
  }

  function setZoom(next: number, x: number, y: number): void {
    let slide = slides[index]
    let fit = getFit(item)
    if (!slide || !fit || isPlayer(item)) return
    let before = getBox(item, zoom)
    zoom = Math.min(Math.max(next, 1), getViewerMaxZoom(fit, screen))
    let target = getViewerZoomScroll(
      before,
      getBox(item, zoom),
      { left: slide.scrollLeft, top: slide.scrollTop },
      { x, y }
    )
    flushSync()
    slide.scrollLeft = target.left
    slide.scrollTop = target.top
  }

  function zoomAt(next: number, x: number, y: number): void {
    if (next <= zoom || isPhotoShown()) setZoom(next, x, y)
  }

  function toggleZoom(x: number, y: number): void {
    let fit = getFit(item)
    if (!fit) return
    zoomAt(zoom > 1 ? 1 : getViewerClickZoom(fit, screen), x, y)
  }

  function getStep(): number {
    return strip ? strip.getBoundingClientRect().width : width
  }

  function getDirection(): number {
    return strip && getComputedStyle(strip).direction === 'rtl' ? -1 : 1
  }

  function getSlideScroll(slideIndex: number): number {
    if (!strip) return 0
    let room = getComputedStyle(strip, '::before')
    let start = room.content === 'none' ? 0 : parseFloat(room.width)
    return start + slideIndex * getStep()
  }

  function getPlace(): number {
    if (!strip) return visible
    return (Math.abs(strip.scrollLeft) - getSlideScroll(0)) / getStep()
  }

  function getScrolled(): number {
    return Math.min(Math.max(Math.round(getPlace()), 0), items.length - 1)
  }

  function stackAt(place: number): void {
    // Next photo under a still one would be seen on drag to close
    // and take focus without a scroll to it
    let still = Math.abs(place - Math.round(place)) < 0.01
    under = still ? Math.round(place) : Math.floor(place) + 1
    depth = still ? 0 : under - place
  }

  function settle(): void {
    if (!strip) return
    scrollingTo = false
    let next = getScrolled()
    visible = next
    if (next === shown) return
    zoom = 1
    shown = next
    current.set(next)
  }

  function bounce(delta: number): void {
    if (!strip || useReducedMotion.get() || systemReducedMotion.get()) return
    let from = getComputedStyle(strip).translate
    for (let animation of strip.getAnimations()) animation.cancel()
    let shift = `${-delta * getDirection() * 40}px`
    strip.animate(
      [
        { translate: from === 'none' ? '0' : from },
        { offset: 0.3, translate: shift },
        { translate: '0' }
      ],
      { duration: 300, easing: 'ease-out' }
    )
  }

  function go(delta: number, behavior: ScrollBehavior = 'auto'): void {
    let next = visible + delta
    if (!strip) return
    if (!items[next]) {
      bounce(delta)
      return
    }
    visible = next
    scrollingTo = true
    strip.scrollTo({ behavior, left: getSlideScroll(next) * getDirection() })
  }

  function close(): void {
    closeLastPopup()
  }

  function getThumbnailRatio(media: ReaderMedia): number {
    let size = getSize(media)
    return size
      ? size.width / size.height
      : (thumbnailRatios.get(media.url) ?? 1)
  }

  async function toggleThumbnails(show: boolean): Promise<void> {
    viewerThumbnails.set(show)
    await tick()
    bar
      ?.querySelector<HTMLElement>(
        show ? '.viewer_thumbnail[aria-current="true"]' : '.viewer_count'
      )
      ?.focus()
  }

  let scrollHeaderByWheel: Attachment<HTMLElement> = element => {
    return on(
      element,
      'wheel',
      event => {
        let row = element.querySelector<HTMLElement>('.viewer_thumbnails')
        let action = getViewerHeaderWheel(
          event,
          !!row && row.scrollWidth > row.clientWidth
        )
        if (!action) return
        event.preventDefault()
        if (action.type === 'scroll' && row) {
          row.scrollLeft += action.by * getDirection()
        } else if (action.type === 'go' && !scrollingTo) {
          go(action.delta)
        }
      },
      { passive: false }
    )
  }

  let followVisible: Attachment<HTMLElement> = element => {
    let thumbnail = element.children[visible]
    if (!(thumbnail instanceof HTMLElement)) return
    thumbnail.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (element.contains(document.activeElement)) {
      thumbnail.focus({ preventScroll: true })
    }
  }

  async function save(): Promise<void> {
    let file = await loadMediaFile(visibleItem.url, album.published)
    let link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = file.name
    link.click()
    setTimeout(() => {
      URL.revokeObjectURL(link.href)
    }, 1000)
  }

  async function share(): Promise<void> {
    if (isLoaderMedia(visibleItem.url)) {
      await shareFile(await loadMediaFile(visibleItem.url, album.published))
    } else {
      await shareUrl(visibleItem.url)
    }
  }

  let watchStrip: Attachment<HTMLElement> = element => {
    strip = element
    element.scrollTo({
      behavior: 'instant',
      left: getSlideScroll(index) * getDirection()
    })
    shown = index
    let timeout: ReturnType<typeof setTimeout> | undefined
    // Safari has no scrollend yet
    let unbindScroll = on(element, 'scroll', () => {
      stackAt(getPlace())
      if (!scrollingTo) {
        let next = getScrolled()
        if (next !== visible) playHaptic('photo')
        visible = next
      }
      clearTimeout(timeout)
      timeout = setTimeout(settle, 150)
    })
    let unbindEnd = on(element, 'scrollend', () => {
      clearTimeout(timeout)
      settle()
    })
    return () => {
      clearTimeout(timeout)
      unbindScroll()
      unbindEnd()
    }
  }

  $effect(() => {
    let next = $current
    if (!strip || next === shown) return
    zoom = 1
    visible = next
    strip.scrollTo({
      behavior: 'instant',
      left: getSlideScroll(next) * getDirection()
    })
    shown = next
  })

  type DragGesture = {
    axis: 'close' | 'none' | 'pan' | 'swipe' | undefined
    edges: { bottom: boolean; top: boolean }
    index: number
    left: number
    onPhoto: boolean
    startX: number
    startY: number
    time: number
    top: number
    type: 'drag'
    videoClick: 'browser' | 'none' | 'viewer'
  }

  type PinchGesture = {
    before: ViewerBox
    distance: number
    finish?: { left: number; top: number; zoom: number }
    scroll: { left: number; top: number }
    start: { x: number; y: number }
    type: 'pinch'
    zoom: number
  }

  type Gesture = DragGesture | PinchGesture

  let pinchFrame: number | undefined

  let pointers = new Map<number, { x: number; y: number }>()
  let gesture: Gesture | undefined
  let lastTap: undefined | ViewerTap
  let lastMoveButtons = 0
  let closing: ReturnType<typeof setTimeout> | undefined

  function getDistance(): number {
    let [a, b] = [...pointers.values()]
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }

  function getCenter(slide: HTMLElement): { x: number; y: number } {
    let rect = slide.getBoundingClientRect()
    let list = [...pointers.values()]
    return {
      x: list.reduce((sum, i) => sum + i.x, 0) / list.length - rect.left,
      y: list.reduce((sum, i) => sum + i.y, 0) / list.length - rect.top
    }
  }

  function stretchByPinch(slide: HTMLElement): void {
    pinchFrame = undefined
    let fit = getFit(item)
    if (gesture?.type !== 'pinch' || !fit || isPlayer(item)) return
    let next = Math.min(
      Math.max((gesture.zoom * getDistance()) / gesture.distance, 1),
      isPhotoShown() ? getViewerMaxZoom(fit, screen) : gesture.zoom
    )
    let { scroll: target, ...view } = getViewerPinch(
      gesture.before,
      getBox(item, next),
      gesture.scroll,
      gesture.start,
      getCenter(slide),
      screen
    )
    gesture.finish = { ...target, zoom: next }
    pinchView = view
  }

  function finishPinch(slide: HTMLElement, pinch: PinchGesture): void {
    if (pinchFrame) cancelAnimationFrame(pinchFrame)
    pinchFrame = undefined
    pinchView = undefined
    if (!pinch.finish) return
    zoom = pinch.finish.zoom
    flushSync()
    slide.scrollLeft = pinch.finish.left
    slide.scrollTop = pinch.finish.top
  }

  function finishSwipe(start: number, dx: number, duration: number): void {
    let step = getViewerSwipeStep(dx, duration, screen)
    let target = start + step * getDirection()
    if (!items[target]) {
      step = 0
      target = start
    }
    sliding = true
    swipeX = -step * getStep()
    under = dx * getDirection() < 0 ? start + 1 : start
    depth = under - target
    flushSync()
    let animations = slides.flatMap(slide => slide.getAnimations())
    Promise.all(animations.map(animation => animation.finished))
      .then(() => {
        sliding = false
        swipeX = 0
        stackAt(target)
        current.set(target)
        flushSync()
      })
      .catch(() => {
        sliding = false
      })
  }

  function isPlayerVideo(
    target: EventTarget | null
  ): target is HTMLVideoElement {
    return target instanceof HTMLVideoElement && target.controls
  }

  function isOnVideoControls(event: PointerEvent): boolean {
    // Drag on the bottom bar of native controls seeks the video
    return (
      isPlayerVideo(event.target) &&
      event.clientY > event.target.getBoundingClientRect().bottom - 72
    )
  }

  function startDrag(
    event: PointerEvent,
    slide: HTMLElement,
    videoClick: DragGesture['videoClick']
  ): void {
    gesture = {
      axis: undefined,
      edges,
      index: visible,
      left: slide.scrollLeft,
      // Android Chrome sends next events of a tap on video to the slide
      onPhoto:
        event.target instanceof Element &&
        !!event.target.closest('.viewer_photo'),
      startX: event.clientX,
      startY: event.clientY,
      time: Date.now(),
      top: slide.scrollTop,
      type: 'drag',
      videoClick
    }
  }

  function tap(
    event: PointerEvent,
    slide: HTMLElement,
    onPhoto: boolean
  ): void {
    let rect = slide.getBoundingClientRect()
    let x = event.clientX - rect.left
    let y = event.clientY - rect.top
    if (event.pointerType === 'mouse') {
      if (onPhoto) toggleZoom(x, y)
      else close()
      return
    }
    let next = { time: Date.now(), x, y }
    if (isViewerDoubleTap(lastTap, next)) {
      clearTimeout(closing)
      lastTap = undefined
      toggleZoom(x, y)
    } else {
      lastTap = next
      if (!onPhoto) closing = setTimeout(close, 300)
    }
  }

  function watchSlide(slideIndex: number): Attachment<HTMLElement> {
    return slide => {
      slides[slideIndex] = slide
      function isActive(event: Event): boolean {
        return (
          slideIndex === index &&
          !(
            event.target instanceof Element && event.target.closest('button, a')
          )
        )
      }
      let unbinds = [
        on(slide, 'scroll', () => {
          if (slideIndex !== index) return
          scroll = { left: slide.scrollLeft, top: slide.scrollTop }
        }),
        on(slide, 'pointerdown', event => {
          if (!isActive(event)) return
          if (
            event.pointerType === 'mouse' &&
            (event.button !== 0 || isOnVideoControls(event))
          ) {
            return
          }
          pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
          if (pointers.size === 2) {
            gesture = {
              before: getBox(item, zoom),
              distance: getDistance(),
              scroll: { left: slide.scrollLeft, top: slide.scrollTop },
              start: getCenter(slide),
              type: 'pinch',
              zoom
            }
            pinchView = { scale: 1, x: 0, y: 0 }
          } else if (pointers.size === 1) {
            startDrag(
              event,
              slide,
              event.pointerType === 'mouse' && isPlayerVideo(event.target)
                ? 'browser'
                : 'none'
            )
          }
        }),
        on(slide, 'pointermove', event => {
          let firstPressedMove = event.buttons === 1 && lastMoveButtons === 0
          lastMoveButtons = event.buttons
          if (
            firstPressedMove &&
            !gesture &&
            event.pointerType === 'mouse' &&
            isActive(event) &&
            isPlayerVideo(event.target) &&
            !isOnVideoControls(event)
          ) {
            // Firefox doesn't send press and release on video to the page
            pointers.set(event.pointerId, {
              x: event.clientX,
              y: event.clientY
            })
            startDrag(event, slide, 'viewer')
            slide.setPointerCapture(event.pointerId)
            return
          }
          if (!pointers.has(event.pointerId) || !gesture) return
          pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
          if (gesture.type === 'pinch') {
            pinchFrame ??= requestAnimationFrame(() => {
              stretchByPinch(slide)
            })
            return
          }
          let dx = event.clientX - gesture.startX
          let dy = event.clientY - gesture.startY
          if (!gesture.axis) {
            gesture.axis = getViewerDragAxis(
              gesture.edges,
              zoom,
              event.pointerType === 'mouse',
              dx,
              dy
            )
            dragging = gesture.axis === 'close'
            if (gesture.axis && gesture.axis !== 'none') {
              slide.setPointerCapture(event.pointerId)
            }
          }
          if (gesture.axis === 'close') {
            if (
              isViewerDragFar(dy, screen) &&
              !isViewerDragFar(dragY, screen)
            ) {
              playHaptic('close')
            }
            dragY = dy
          } else if (gesture.axis === 'swipe') {
            swipeX = dx
            stackAt(gesture.index - (dx * getDirection()) / getStep())
          } else if (gesture.axis === 'pan') {
            slide.scrollLeft = gesture.left - dx
            slide.scrollTop = gesture.top - dy
          }
        }),
        on(slide, 'pointerup', event => {
          if (!pointers.delete(event.pointerId) || !gesture) return
          if (gesture.type === 'pinch') {
            finishPinch(slide, gesture)
            gesture = undefined
            return
          }
          if (gesture.axis === 'close') {
            dragging = false
            if (isViewerDragClosing(dragY, Date.now() - gesture.time, screen)) {
              close()
            } else {
              dragY = 0
            }
          } else if (gesture.axis === 'swipe') {
            finishSwipe(
              gesture.index,
              event.clientX - gesture.startX,
              Date.now() - gesture.time
            )
          } else if (!gesture.axis && gesture.videoClick === 'viewer') {
            let video = slide.querySelector('video')!
            if (video.paused) {
              video.play().catch(ignoreAbortError)
            } else {
              video.pause()
            }
          } else if (!gesture.axis && gesture.videoClick === 'none') {
            tap(event, slide, gesture.onPhoto)
          }
          gesture = undefined
        }),
        on(
          slide,
          'touchmove',
          event => {
            if (gesture?.type !== 'drag') return
            let touch = event.touches[0]
            // Chrome ignores the next tap after a swipe, which it did not scroll.
            // Safari and Firefox have no pan-up and pan-down to stop scroll.
            if (
              gesture.axis === 'close' ||
              (!gesture.axis &&
                zoom > 1 &&
                touch &&
                isViewerCloseSwipe(
                  gesture.edges,
                  touch.clientX - gesture.startX,
                  touch.clientY - gesture.startY
                ))
            ) {
              event.preventDefault()
            }
          },
          { passive: false }
        ),
        on(slide, 'pointercancel', event => {
          pointers.delete(event.pointerId)
          if (gesture?.type === 'pinch') finishPinch(slide, gesture)
          gesture = undefined
          dragging = false
          dragY = 0
          swipeX = 0
          stackAt(getPlace())
        }),
        on(
          slide,
          'wheel',
          event => {
            if (slideIndex !== index) return
            if (
              !event.ctrlKey &&
              Math.abs(event.deltaX) >= Math.abs(event.deltaY)
            ) {
              return
            }
            event.preventDefault()
            let rect = slide.getBoundingClientRect()
            let delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY
            zoomAt(
              zoom * Math.exp(-delta * (event.ctrlKey ? 0.01 : 0.002)),
              event.clientX - rect.left,
              event.clientY - rect.top
            )
          },
          { passive: false }
        )
      ]
      return () => {
        for (let unbind of unbinds) unbind()
      }
    }
  }

  let escPressed = false

  function toggleFullscreen(): void {
    if (document.fullscreenElement) {
      void document.exitFullscreen()
    } else if (document.fullscreenEnabled) {
      // Browsers forbid fullscreen for <dialog>
      void document.documentElement.requestFullscreen()
    }
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'Escape') {
      // KeyUX moves the focus out of the viewer, and keyup would not come here
      event.stopPropagation()
      escPressed = true
      return
    }
    let arrow = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    let video = isPlayer(item) ? slides[index]?.querySelector('video') : null
    if (
      event.key === ' ' &&
      video &&
      // Focused video and buttons already react to Space by themselves
      !(
        event.target instanceof Element &&
        event.target.closest('a, button, video')
      )
    ) {
      event.preventDefault()
      if (video.paused) {
        video.play().catch(ignoreAbortError)
      } else {
        video.pause()
      }
      return
    }
    if (
      event.key.toLowerCase() === 'f' ||
      (event.code === 'KeyF' && !/^[a-z]$/i.test(event.key))
    ) {
      event.preventDefault()
      if (!event.repeat) toggleFullscreen()
      return
    }
    if (arrow && video && (event.shiftKey || items.length === 1)) {
      event.preventDefault()
      video.currentTime = Math.min(
        Math.max(video.currentTime + arrow * 5, 0),
        video.duration || 0
      )
      return
    }
    if (!arrow && event.target instanceof HTMLVideoElement) return
    let slide = slides[index]
    let pan = {
      ArrowDown: [0, 1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1]
    }[event.key]
    if (pan && zoom > 1) {
      event.preventDefault()
      slide?.scrollBy({ left: pan[0]! * 80, top: pan[1]! * 80 })
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      go((event.key === 'ArrowLeft' ? -1 : 1) * getDirection(), 'instant')
    } else if (event.key === '+' || event.key === '=') {
      zoomAt(zoom * 1.5, width / 2, height / 2)
    } else if (event.key === '-') {
      zoomAt(zoom / 1.5, width / 2, height / 2)
    } else if (event.key === '0') {
      zoomAt(1, width / 2, height / 2)
    }
  }

  function blockSaving(event: Event): void {
    if (album.protect) event.preventDefault()
  }

  onMount(() => {
    let opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : undefined
    document.getElementById(VIEWER_ID)?.focus({ preventScroll: true })
    let openerSize = getOpenerSize(item.url)
    let fit = getFit(item)
    if (
      $layoutType === 'mobile' &&
      items.length === 1 &&
      !item.type.startsWith('video') &&
      openerSize &&
      fit
    ) {
      setZoom(getViewerOpenZoom(fit, openerSize, screen), width / 2, height / 2)
    }
    return () => {
      clearTimeout(closing)
      if (document.fullscreenElement) void document.exitFullscreen()
      // Page is inert until the viewer’s removal is rendered
      void tick().then(() => {
        if (opener?.isConnected) opener.focus({ preventScroll: true })
      })
    }
  })
</script>

<svelte:window bind:innerHeight={height} bind:innerWidth={width} />

{#snippet media(entry: ReaderMedia, slideIndex: number)}
  {#if broken.has(entry.url)}
    <BrokenImage
      alt={entry.alt}
      height={entry.size?.height}
      placeholder={$isSensitiveHidden(entry) ? undefined : entry.placeholder}
      width={entry.size?.width}
    />
  {:else if $saveData && !$downloadedMedia.has(entry.url)}
    <span class="sr-only">{entry.alt}</span>
  {:else if entry.type === 'video;mode=gif'}
    <video
      class="viewer_media"
      {@attach mediaSrc(entry.url, {
        published: album.published,
        stream: true,
        web: false
      })}
      {@attach mediaSrc(entry.poster, { attribute: 'poster' })}
      aria-label={entry.alt}
      autoplay
      disablepictureinpicture
      loop
      muted
      onerror={() => {
        broken.add(entry.url)
      }}
      playsinline
    >
      {#each entry.sources as source, i (`${source.url}${i}`)}
        <source src={source.url} type={source.type} />
      {/each}
      {#if !isLoaderMedia(entry.url)}
        <source src={entry.url} />
      {/if}
    </video>
  {:else if isPlayer(entry)}
    <!-- svelte-ignore a11y_media_has_caption: feeds have no captions -->
    <video
      class="viewer_media"
      {@attach mediaSrc(entry.url, {
        published: album.published,
        stream: true,
        web: false
      })}
      {@attach mediaSrc(entry.poster, { attribute: 'poster' })}
      {@attach playWhenShown(slideIndex)}
      aria-label={entry.alt}
      controls
      controlslist={hiddenControls(entry.url, album.protect)}
      disablepictureinpicture={album.protect}
      onerror={() => {
        broken.add(entry.url)
      }}
      onloadedmetadata={event => {
        let video = event.currentTarget
        if (!entry.size?.width || !entry.size.height) {
          natural.set(entry.url, {
            height: video.videoHeight,
            width: video.videoWidth
          })
        }
      }}
      onloadstart={() => {
        loaded.add(entry.url)
      }}
      playsinline
      preload={slideIndex === index ? 'auto' : 'none'}
    >
      {#each entry.sources as source, i (`${source.url}${i}`)}
        <source src={source.url} type={source.type} />
      {/each}
      {#if !isLoaderMedia(entry.url)}
        <source src={entry.url} />
      {/if}
    </video>
    {@render loader(entry)}
  {:else}
    <img
      class={{
        'is-pixelated': slideIndex === index && pixelated,
        'viewer_media': true
      }}
      {@attach mediaSrc(entry.url, {
        copies: slideIndex === index && original ? undefined : entry.copies,
        once: album.protect,
        published: album.published
      })}
      alt={entry.alt ?? ''}
      decoding="async"
      draggable={false}
      loading="lazy"
      onerror={() => {
        broken.add(entry.url)
      }}
      onload={async event => {
        let img = event.currentTarget
        await waitImageDecoded(img)
        loaded.add(entry.url)
        if (
          (!entry.size?.width || !entry.size.height) &&
          img instanceof HTMLImageElement
        ) {
          natural.set(entry.url, {
            height: img.naturalHeight,
            width: img.naturalWidth
          })
        }
      }}
    />
    {@render loader(entry)}
  {/if}
{/snippet}

{#snippet collapse()}
  <Clickable
    class="viewer_button viewer_collapse"
    aria-label={$t.hideThumbnails}
    onclick={() => {
      void toggleThumbnails(false)
    }}
    title={$t.hideThumbnails}
  >
    <Icon path={mdiUnfoldMoreVertical} />
  </Clickable>
{/snippet}

{#snippet loader(entry: ReaderMedia)}
  {#if isLoaderMedia(entry.url) && !loaded.has(entry.url)}
    <svg
      class="viewer_loader"
      {@attach () => reportLoader('media')}
      aria-label={$commonMessages.loading}
      role="progressbar"
      viewBox="0 0 56 56"
    >
      <circle
        class="viewer_spinner"
        cx="28"
        cy="28"
        fill="none"
        r="25"
        stroke-dasharray="40 200"
        stroke-linecap="round"
        stroke-width="3.5"
      />
    </svg>
  {/if}
{/snippet}

<dialog
  id={VIEWER_ID}
  style:--viewer-fade={1 - Math.min(Math.abs(dragY) / height, 1)}
  class={{
    'is-dragging': dragging,
    'is-protected': album.protect,
    'viewer': true
  }}
  {@attach autoplayOnlyInside}
  aria-label={visibleItem.alt || position}
  oncontextmenu={blockSaving}
  ondragstart={blockSaving}
  onkeydown={onKeyDown}
  onkeyup={event => {
    if (event.key === 'Escape') {
      // Safari sends only keyup for Esc, which closed fullscreen
      if (escPressed) close()
      escPressed = false
    }
  }}
  open
  tabindex="-1"
>
  <div class="viewer_backdrop"></div>
  <div
    class={{
      'is-grabbing': (swipeX !== 0 && !sliding) || dragging,
      'is-sliding': sliding,
      'viewer_strip': true
    }}
    {@attach watchStrip}
  >
    {#each items as entry, slideIndex (`${entry.url}${slideIndex}`)}
      {let box = $derived(getBox(entry, slideIndex === index ? zoom : 1))}
      {let isUnder = $derived(slideIndex > 0 && slideIndex === under)}
      <!-- Sticky slide changes its place on scroll, so it can't be a snap point -->
      <div class="viewer_snap"></div>
      <!-- Strip cuts photos at its own edges, so it can't move itself -->
      <div
        style:--viewer-depth={isUnder ? depth : undefined}
        style:z-index={items.length - slideIndex}
        style:translate={swipeX && !isUnder ? `${swipeX}px 0` : undefined}
        class={{
          'is-at-bottom': edges.bottom,
          'is-at-top': edges.top,
          'is-stuck': slideIndex > 0 && slideIndex <= under,
          'is-under': isUnder,
          'is-zoomed': slideIndex === index && zoom > 1,
          'viewer_slide': true
        }}
        {@attach watchSlide(slideIndex)}
      >
        <div
          style:width={`${box.canvasWidth}px`}
          style:height={`${box.canvasHeight}px`}
          class="viewer_canvas"
        >
          <div
            style:top={`${box.top}px`}
            style:left={`${box.left}px`}
            style:width={`${box.width}px`}
            style:height={`${box.height}px`}
            style:transform={
              slideIndex === index && pinchView
                ? `translate(${pinchView.x}px, ${pinchView.y}px) ` +
                  `scale(${pinchView.scale})`
                : undefined
            }
            style:translate={
              slideIndex === index && dragY ? `0 ${dragY}px` : undefined
            }
            class={{
              'is-blurred': $isSensitiveHidden(entry),
              'is-dragging': dragging,
              'is-pinching': slideIndex === index && !!pinchView,
              'viewer_photo': true
            }}
          >
            {@render media(entry, slideIndex)}
          </div>
          {#if $isSensitiveHidden(entry)}
            <div class="viewer_cover">
              <Button
                icon={mdiEyeOutline}
                onclick={() => {
                  revealMedia(items)
                }}
              >
                {$t.showSensitive}
              </Button>
            </div>
          {/if}
        </div>
      </div>
    {/each}
  </div>
  <div
    bind:this={bar}
    style:--viewer-bar-clip={barClip}
    class={{ 'is-thumbnails': $thumbnails, 'viewer_bar': true }}
    {@attach scrollHeaderByWheel}
    bind:offsetHeight={barHeight}
  >
    <Clickable
      class="viewer_button viewer_close"
      aria-label={$commonMessages.closePopup}
      onclick={close}
      title={$commonMessages.closePopup}
    >
      <Icon path={mdiClose} />
    </Clickable>
    {#if $thumbnails}
      {#if $layoutType !== 'mobile'}
        {@render collapse()}
      {/if}
      <div class="viewer_thumbnails" {@attach followVisible}>
        {#each items as entry, thumbnailIndex (`${entry.url}${thumbnailIndex}`)}
          {let file = $derived(
            getMediaPreview(entry, $saveData, $downloadedMedia)
          )}
          <button
            style:aspect-ratio={getThumbnailRatio(entry)}
            class="viewer_thumbnail"
            aria-current={thumbnailIndex === visible ? 'true' : undefined}
            aria-label={
              entry.alt ||
              $t.imagePosition({
                current: $i18nFormat.number(thumbnailIndex + 1),
                total: $i18nFormat.number(items.length)
              })
            }
            onclick={() => {
              current.set(thumbnailIndex)
            }}
            tabindex={thumbnailIndex === visible ? 0 : -1}
            type="button"
          >
            {#if entry.placeholder && !$isSensitiveHidden(entry)}
              <img
                class="viewer_preview"
                alt=""
                draggable={!album.protect}
                src={entry.placeholder}
              />
            {/if}
            {#if file}
              <img
                class={{
                  'is-blurred': $isSensitiveHidden(entry),
                  'viewer_preview': true
                }}
                {@attach mediaSrc(file, {
                  copies: file === entry.url ? entry.copies : undefined,
                  once: album.protect,
                  published: album.published
                })}
                alt=""
                decoding="async"
                draggable={!album.protect}
                loading="lazy"
                onload={event => {
                  let img = event.currentTarget
                  if (!getSize(entry) && img instanceof HTMLImageElement) {
                    thumbnailRatios.set(
                      entry.url,
                      img.naturalWidth / img.naturalHeight
                    )
                  }
                }}
              />
            {/if}
            {#if isPlayer(entry)}
              <span class="viewer_play">
                <Icon path={mdiPlay} />
              </span>
            {/if}
          </button>
        {/each}
      </div>
      {#if $layoutType === 'mobile'}
        {@render collapse()}
      {/if}
    {:else if items.length > 1}
      <div class="viewer_counter">
        {#if $layoutType !== 'mobile'}
          <Clickable
            class="viewer_button"
            aria-label={$t.previousImage}
            disabled={visible === 0}
            onclick={() => {
              go(-1)
            }}
            title={$t.previousImage}
          >
            <Icon path={mdiChevronLeft} />
          </Clickable>
        {/if}
        <Clickable
          class="viewer_button viewer_count"
          aria-hidden="true"
          onclick={() => {
            void toggleThumbnails(true)
          }}
          title={$t.showThumbnails}
        >
          {$t.imageCounter({
            current: $i18nFormat.number(visible + 1),
            total: $i18nFormat.number(items.length)
          })}
        </Clickable>
        {#if $layoutType !== 'mobile'}
          <Clickable
            class="viewer_button"
            aria-label={$t.nextImage}
            disabled={visible === items.length - 1}
            onclick={() => {
              go(1)
            }}
            title={$t.nextImage}
          >
            <Icon path={mdiChevronRight} />
          </Clickable>
        {/if}
      </div>
    {/if}
    {#if items.length > 1}
      <span class="sr-only" aria-live="polite">{position}</span>
    {/if}
    {#if
      (hasAlt || !album.protect) && !($thumbnails && $layoutType === 'mobile')
    }
      <div class="viewer_actions">
        {#if hasAlt}
          <Clickable
            class="viewer_button viewer_alt-button"
            aria-pressed={$viewerAlt}
            disabled={!visibleItem.alt}
            onclick={() => {
              viewerAlt.set(!$viewerAlt)
            }}
            title={$t.imageDescription}
          >
            {$t.alt}
          </Clickable>
        {/if}
        {#if !album.protect}
          {#if isLoaderMedia(visibleItem.url) ? $canShareFiles : $canShare}
            <Clickable
              class="viewer_button"
              aria-label={$t.shareMedia}
              onclick={share}
              title={$t.shareMedia}
            >
              <Icon path={mdiShareVariantOutline} />
            </Clickable>
          {/if}
          {#if isLoaderMedia(visibleItem.url)}
            <Clickable
              class="viewer_button"
              aria-label={$t.download}
              onclick={save}
              title={$t.download}
            >
              <Icon path={mdiArrowDown} />
            </Clickable>
          {:else}
            <Clickable
              class="viewer_button"
              aria-label={$t.download}
              href={visibleItem.url}
              rel="noopener"
              target="_blank"
              title={$t.download}
            >
              <Icon path={mdiArrowDown} />
            </Clickable>
          {/if}
        {/if}
      </div>
    {/if}
  </div>
  {#if altShown}
    <p class="viewer_alt" aria-hidden="true">{visibleItem.alt}</p>
  {/if}
</dialog>

<style lang="postcss">
  :global {
    .viewer {
      position: fixed;
      inset: 0;
      z-index: 30;
      width: auto;
      max-width: none;
      height: auto;
      max-height: none;
      padding: 0;
      margin: 0;
      overflow: hidden;
      color: var(--viewer-color);
      user-select: none;
      background: none;
      border: none;

      &.is-protected {
        -webkit-touch-callout: none;
      }

      &:focus-visible {
        outline: none;
      }
    }

    .viewer_backdrop {
      position: absolute;
      inset: 0;
      background: var(--viewer-background);
      opacity: var(--viewer-fade);
    }

    .viewer_strip {
      position: absolute;
      inset: 0;
      isolation: isolate;
      display: flex;
      overflow: auto hidden;
      overscroll-behavior: contain;
      scroll-behavior: smooth;
      scroll-snap-type: x mandatory;
      scrollbar-width: none;

      @media (prefers-reduced-motion: reduce) {
        scroll-behavior: auto;
      }

      html:not(.is-quiet-cursor) &.is-grabbing {
        cursor: grabbing;
      }

      /* Room to pull the first or the last photo, which snaps back */
      &::before,
      &::after {
        flex: 0 0 15%;
        content: '';
      }

      /* Firefox has own bounce */
      @supports (-moz-appearance: none) {
        &::before {
          content: none;
        }

        &::after {
          flex-basis: 0.125rem;
        }
      }
    }

    .viewer_snap {
      flex: 0 0 100%;
      margin-inline-end: -100%;
      scroll-snap-align: center;
      scroll-snap-stop: always;
    }

    .viewer_slide {
      position: relative;
      flex: 0 0 100%;
      overflow: hidden;
      direction: ltr;
      touch-action: pan-x;
      background: var(--viewer-background);
      scrollbar-width: none;

      .viewer.is-dragging & {
        background: none;
      }

      .viewer_strip.is-sliding & {
        transition:
          translate 300ms ease-out,
          scale 300ms ease-out;
      }

      &.is-stuck {
        position: sticky;
        inset-inline-end: 0;

        /* Slide has own LTR direction, so its end is not the strip's end */
        .viewer_strip:dir(rtl) & {
          inset-inline: 0 auto;
        }
      }

      &.is-under {
        scale: calc(1 - 0.1 * var(--viewer-depth));
        will-change: scale;

        @media (prefers-reduced-motion: reduce) {
          scale: none;
        }
      }

      html:not(.is-quiet-cursor)
        .viewer_strip:not(.is-grabbing)
        &:not(.is-zoomed) {
        cursor: pointer;
      }

      &.is-zoomed {
        overflow: auto;
        touch-action: pan-x pan-y;

        &.is-at-top {
          touch-action: pan-x pan-down;
        }

        &.is-at-bottom {
          touch-action: pan-x pan-up;
        }

        &.is-at-top.is-at-bottom {
          touch-action: pan-x;
        }

        html:not(.is-quiet-cursor) & {
          cursor: zoom-out;
        }
      }
    }

    .viewer_canvas {
      position: relative;
    }

    .viewer_photo {
      position: absolute;
      display: grid;
      grid-template: 100% / 100%;
      overflow: hidden;
      background-position: center;
      background-size: cover;
      transition: translate var(--simple-time);

      &.is-dragging {
        transition: none;
      }

      &.is-pinching {
        transform-origin: 0 0;
        will-change: transform;
      }

      html:not(.is-quiet-cursor)
        .viewer_strip:not(.is-grabbing)
        .viewer_slide:not(.is-zoomed)
        &:not(:has(.viewer_loader)) {
        cursor: zoom-in;
      }

      html:not(.is-quiet-cursor)
        .viewer_strip:not(.is-grabbing):has(.viewer_slide ~ .viewer_slide)
        .viewer_slide:not(.is-zoomed)
        &:not(:has(.viewer_loader)) {
        cursor: grab;
      }

      html:not(.is-quiet-cursor)
        .viewer_strip:not(.is-grabbing)
        &:has(.viewer_loader) {
        cursor: progress;
      }
    }

    .viewer_media {
      display: block;
      grid-area: 1 / 1;
      width: 100%;
      height: 100%;
      object-fit: contain;

      &.is-pixelated {
        image-rendering: pixelated;
      }

      .viewer_photo.is-blurred & {
        filter: blur(2rem);
      }
    }

    .viewer_loader {
      grid-area: 1 / 1;
      place-self: center;
      width: 3.5rem;
      height: 3.5rem;
      background: var(--media-loader-background);
      border-radius: 50%;
    }

    .viewer_spinner {
      stroke: var(--media-loader-color);
      transform-box: fill-box;
      transform-origin: center;
      animation: --viewer-spin 1.5s linear infinite;

      @media (prefers-reduced-motion: reduce) {
        animation: none;
      }
    }

    @keyframes --viewer-spin {
      to {
        transform: rotate(1turn);
      }
    }

    .viewer_cover {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .viewer_bar {
      position: absolute;
      inset-inline: 0;
      box-sizing: border-box;
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      gap: 0.25rem;
      align-items: center;
      padding-inline: calc(var(--safe-left) + var(--navbar-padding))
        calc(var(--safe-right) + var(--navbar-padding));
      clip-path: var(--viewer-bar-clip, none);
      pointer-events: none;
      transition: opacity var(--simple-time);

      .viewer.is-dragging & {
        opacity: 0%;
      }

      &:has(:focus-visible) {
        clip-path: none;
      }

      &.is-thumbnails {
        grid-template-columns: auto auto minmax(0, 1fr) auto;

        @media (--mobile) {
          grid-template-columns: auto minmax(0, 1fr) auto;
        }
      }

      @media (--no-mobile) {
        top: 0;
        height: calc(var(--navbar-height) + var(--safe-top));
        padding-top: var(--safe-top);
      }

      @media (--mobile) {
        bottom: 0;
        height: calc(
          var(--control-height) + var(--navbar-padding) +
            max(var(--navbar-padding), var(--safe-bottom))
        );
        padding-bottom: max(var(--navbar-padding), var(--safe-bottom));
      }
    }

    .viewer_button {
      --icon-size: 1.5rem;

      box-sizing: border-box;
      display: flex;
      align-items: center;
      justify-content: center;
      min-width: var(--control-height);
      height: var(--control-height);
      padding: 0;
      font: var(--control-font);
      color: var(--viewer-button-color);
      text-decoration: none;
      background: none;
      pointer-events: auto;
      border: none;
      border-radius: var(--base-radius);

      &:hover:not([aria-disabled='true']),
      &:focus-visible {
        color: var(--viewer-color);
        background: var(--viewer-hover-background);
      }

      &[aria-disabled='true'] {
        opacity: 40%;
      }

      html:not(.is-quiet-cursor) &:not([aria-disabled='true']) {
        cursor: pointer;
      }
    }

    .viewer_close {
      grid-column: 1;
      justify-self: start;
    }

    .viewer_counter {
      display: flex;
      grid-column: 2;
      justify-self: center;
      gap: 0.25rem;
      align-items: center;
    }

    .viewer_count {
      padding-inline: 0.5rem;
      font-variant-numeric: tabular-nums;
    }

    .viewer_thumbnails {
      box-sizing: border-box;
      display: flex;
      grid-column: 3;

      @media (--mobile) {
        grid-column: 2;
      }

      justify-self: center;
      gap: 0.25rem;
      max-width: 100%;
      padding: 0.25rem;
      overflow: auto hidden;
      pointer-events: auto;
      overscroll-behavior: contain;
      scrollbar-width: none;
    }

    .viewer_thumbnail {
      position: relative;
      box-sizing: border-box;
      display: grid;
      flex: none;
      min-width: calc(var(--control-height) / 2);
      max-width: calc(var(--control-height) * 2);
      height: var(--control-height);
      padding: 0;
      overflow: hidden;
      background: var(--viewer-hover-background);
      border: none;
      border-radius: calc(var(--base-radius) / 2);
      opacity: 50%;

      &:hover,
      &[aria-current='true'] {
        opacity: 100%;
      }

      &[aria-current='true'] {
        outline: 2px solid var(--viewer-color);
        outline-offset: 1px;
      }

      &:focus-visible {
        @mixin focus;
      }

      html:not(.is-quiet-cursor) & {
        cursor: pointer;
      }
    }

    .viewer_preview {
      grid-area: 1 / 1;
      width: 100%;
      height: 100%;
      object-fit: cover;

      &.is-blurred {
        filter: blur(0.25rem);
      }
    }

    .viewer_play {
      --icon-size: 1rem;

      display: flex;
      grid-area: 1 / 1;
      place-self: center;
      color: var(--viewer-color);
      filter: drop-shadow(0 0 0.125rem var(--viewer-background));
    }

    .viewer_collapse {
      grid-column: 2;

      @media (--mobile) {
        grid-column: 3;
      }
    }

    .viewer_alt-button {
      width: var(--control-height);
      font: var(--badge-font);
      font-weight: var(--bold-weight);

      &[aria-pressed='true'] {
        &,
        &:hover,
        &:focus-visible {
          color: var(--viewer-background);
          background: var(--viewer-color);
        }
      }
    }

    .viewer_alt {
      position: absolute;
      inset-inline: 0;
      box-sizing: border-box;
      width: fit-content;
      max-width: min(
        40rem,
        100% - 2 *
          (max(var(--safe-left), var(--safe-right)) + var(--navbar-padding))
      );
      max-height: 30%;
      padding: 0.5rem 0.75rem;
      margin: 0 auto;
      overflow-y: auto;
      overscroll-behavior: contain;
      font: var(--secondary-font);
      line-height: 1.35;
      color: var(--viewer-color);
      white-space: pre-line;
      user-select: text;
      background: var(--viewer-alt-background);
      border-radius: var(--base-radius);
      transition: opacity var(--simple-time);

      .viewer.is-dragging & {
        opacity: 0%;
      }

      @media (--no-mobile) {
        top: calc(var(--navbar-height) + var(--safe-top));
      }

      @media (--mobile) {
        top: calc(var(--safe-top) + var(--navbar-padding));
      }
    }

    .viewer_actions {
      display: flex;
      grid-column: -2;
      justify-self: end;
      gap: 0.25rem;
    }
  }
</style>
