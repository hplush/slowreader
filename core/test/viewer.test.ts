import { deepEqual, equal, ok } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'

import {
  addFeed,
  addPost,
  closeLastPopup,
  downloadedMedia,
  GENERAL_CATEGORY,
  getGestureDirection,
  getTables,
  getViewerBarCover,
  getViewerBox,
  getViewerClickZoom,
  getViewerDragAxis,
  getViewerFit,
  getViewerHeaderWheel,
  getViewerItems,
  getViewerMaxZoom,
  getViewerOpenZoom,
  getViewerPinch,
  getViewerScrollEdges,
  getViewerSwipeStep,
  getViewerZoomScroll,
  hasPhotos,
  isSensitiveHidden,
  isViewerCloseSwipe,
  isViewerDoubleTap,
  isViewerDragClosing,
  isViewerDragFar,
  isViewerPixelated,
  loadPost,
  loadViewerAlbum,
  openViewer,
  popupsStatus,
  type PopupsStatus,
  type ReaderMedia,
  revealedMedia,
  revealMedia,
  router,
  saveDataMode,
  setMediaDownloaded,
  showSensitiveMedia,
  testFeed,
  testPost,
  viewerAlt,
  viewerThumbnails
} from '../index.ts'
import { getPostPopupParam } from '../popups/post.ts'
import {
  cleanClient,
  openRoute,
  openTestPopup,
  setupNodeDom,
  startClient,
  testHistory,
  waitFor
} from './utils.ts'

setupNodeDom()

function photo(url: string, extra: Partial<ReaderMedia> = {}): ReaderMedia {
  return { type: 'image', url, ...extra }
}

function urls(items: ReaderMedia[]): string[] {
  return items.map(i => i.url)
}

function viewerParam(): string | undefined {
  return router.get().popups.find(i => i.popup === 'viewer')?.param
}

async function waitViewer(): Promise<PopupsStatus> {
  await waitFor(popupsStatus, status => !!status.fullscreen)
  return popupsStatus.get()
}

async function addAlbumPost(): Promise<{ feedId: string; id: string }> {
  let feedId = await addFeed(testFeed({ categoryId: GENERAL_CATEGORY }))
  let id = await addPost(
    testPost({
      feedId,
      full:
        '<p><img src="https://a.com/text.jpg" width="40" height="30"></p>' +
        '<p>Text</p>',
      intro: '<p>Short</p>',
      media: [
        { type: 'image', url: 'https://a.com/1.jpg' },
        { sensitive: true, type: 'image', url: 'https://a.com/2.jpg' },
        { fromText: true, type: 'image', url: 'https://a.com/text.jpg' }
      ],
      mediaSizes: [{ height: 3, width: 4 }, null, { height: 30, width: 40 }],
      quoted: {
        full: '<p><img src="https://a.com/quoted.jpg"></p>',
        media: [
          { type: 'image', url: 'https://a.com/quoted-2.jpg' },
          { fromText: true, type: 'image', url: 'https://a.com/quoted.jpg' }
        ],
        missing: false,
        url: 'https://other.com/1'
      }
    })
  )
  return { feedId, id }
}

describe('viewer', () => {
  beforeEach(() => {
    startClient()
  })

  afterEach(async () => {
    showSensitiveMedia.set(false)
    saveDataMode.set('auto')
    viewerThumbnails.set(false)
    viewerAlt.set(false)
    await cleanClient()
  })

  test('builds album in the order of the screen', () => {
    let text = photo('https://a.com/text.jpg', { fromText: true })
    deepEqual(
      getViewerItems([
        photo('https://a.com/attached.jpg'),
        text,
        { type: 'image;mode=sticker', url: 'https://a.com/sticker.webp' },
        { type: 'video;mode=gif', url: 'https://a.com/gif.mp4' },
        { type: 'video', url: 'https://a.com/video.mp4' },
        { type: 'video;mode=round', url: 'https://a.com/round.mp4' },
        { type: 'audio', url: 'https://a.com/audio.mp3' }
      ]),
      [
        text,
        photo('https://a.com/attached.jpg'),
        { type: 'video;mode=gif', url: 'https://a.com/gif.mp4' },
        { type: 'video', url: 'https://a.com/video.mp4' }
      ]
    )

    let round = { type: 'video;mode=round', url: 'https://a.com/round.mp4' }
    let audio = { type: 'audio', url: 'https://a.com/audio.mp3' }
    equal(hasPhotos({ media: null }, { media: [round] }), true)
    equal(hasPhotos({ media: [audio] }, { missing: true }, null), false)
  })

  test('opens viewer above the post', async () => {
    let post = await addAlbumPost()
    let param = getPostPopupParam(post)
    let postPopup = openTestPopup('post', `read:${param}`)
    await waitFor(popupsStatus, status => status.loading === false)
    equal(
      'viewerSource' in postPopup ? postPopup.viewerSource.get() : undefined,
      param
    )
    let album = await loadViewerAlbum(param)
    deepEqual(urls(album!.items), [
      'https://a.com/text.jpg',
      'https://a.com/1.jpg',
      'https://a.com/2.jpg'
    ])
    deepEqual(album!.items[1]!.size, { height: 3, width: 4 })

    openViewer(album!, 'https://a.com/1.jpg', {
      feedId: post.feedId,
      id: post.id
    })
    equal(viewerParam(), `2:${param}`)
    let status = await waitViewer()
    equal(status.last?.name, 'post')
    equal(status.other.length, 0)
    equal(status.fullscreen?.current.get(), 1)
    deepEqual(status.fullscreen?.album, album)
    let reactions = await getTables().reactions.load``
    deepEqual(
      reactions.map(i => i.type),
      ['open']
    )
    equal((await loadPost(post.id))!.read, 0)

    closeLastPopup()
    equal(popupsStatus.get().fullscreen, undefined)
    equal(popupsStatus.get().last?.name, 'post')
  })

  test('keeps popup on another photo', async () => {
    let post = await addAlbumPost()
    let param = getPostPopupParam(post)
    openViewer((await loadViewerAlbum(param))!, 'https://a.com/text.jpg')
    let viewer = (await waitViewer()).fullscreen!
    let history = testHistory.length

    viewer.current.set(2)
    equal(viewerParam(), `3:${param}`)
    equal(testHistory.length, history)
    equal(popupsStatus.get().fullscreen, viewer)
    equal(viewer.param, `3:${param}`)

    openRoute({ hash: `viewer=1:${param}`, params: {}, route: 'home' })
    await waitFor(popupsStatus, status => {
      return !!status.fullscreen && status.fullscreen !== viewer
    })
    equal(popupsStatus.get().fullscreen!.current.get(), 0)

    closeLastPopup()
    openViewer((await loadViewerAlbum(param))!, 'https://a.com/old.jpg')
    await waitFor(popupsStatus, status => {
      return status.fullscreen?.album.items[0]?.url === 'https://a.com/old.jpg'
    })
    deepEqual(urls(popupsStatus.get().fullscreen!.album.items), [
      'https://a.com/old.jpg'
    ])
  })

  test('shares revealed sensitive media', async () => {
    let media = [
      photo('https://a.com/1.jpg', { sensitive: true }),
      photo('https://a.com/2.jpg')
    ]
    equal(isSensitiveHidden.get()(media[0]!), true)
    equal(isSensitiveHidden.get()(media[1]!), false)
    revealMedia(media)
    deepEqual([...revealedMedia.get()], ['https://a.com/1.jpg'])
    equal(isSensitiveHidden.get()(media[0]!), false)
    let before = revealedMedia.get()
    revealMedia(media)
    equal(revealedMedia.get(), before)

    let post = await addAlbumPost()
    let album = (await loadViewerAlbum(getPostPopupParam(post)))!
    openViewer({ ...album, revealed: true }, 'https://a.com/1.jpg')
    ok(revealedMedia.get().has('https://a.com/2.jpg'))

    setMediaDownloaded('https://a.com/1.jpg', true)
    ok(downloadedMedia.get().has('https://a.com/1.jpg'))
    setMediaDownloaded('https://a.com/1.jpg', false)
    equal(downloadedMedia.get().size, 0)
  })

  test('hides sensitive media by setting', () => {
    let media = photo('https://a.com/1.jpg', { sensitive: true })
    equal(isSensitiveHidden.get()(media), true)
    showSensitiveMedia.set(true)
    equal(isSensitiveHidden.get()(media), false)
  })

  test('shows previews and ALT button by album', async () => {
    let post = await addAlbumPost()
    openViewer(
      (await loadViewerAlbum(getPostPopupParam(post)))!,
      'https://a.com/1.jpg'
    )
    let viewer = (await waitViewer()).fullscreen!
    equal(viewer.thumbnails.get(), false)
    equal(viewer.hasAlt, false)
    viewerThumbnails.set(true)
    equal(viewer.thumbnails.get(), true)
    closeLastPopup()

    openViewer(
      {
        items: [photo('https://a.com/one.jpg', { alt: 'Cat' })],
        protect: false,
        published: 0
      },
      'https://a.com/one.jpg'
    )
    let single = (await waitViewer()).fullscreen!
    equal(single.thumbnails.get(), false)
    equal(single.hasAlt, true)
  })

  test('marks shown photos as downloaded in save data mode', async () => {
    saveDataMode.set('on')
    let post = await addAlbumPost()
    let album = (await loadViewerAlbum(getPostPopupParam(post)))!
    openViewer(album, 'https://a.com/1.jpg')
    let viewer = (await waitViewer()).fullscreen!
    deepEqual([...downloadedMedia.get()], ['https://a.com/1.jpg'])
    viewer.current.set(0)
    deepEqual(
      [...downloadedMedia.get()],
      ['https://a.com/1.jpg', 'https://a.com/text.jpg']
    )
  })

  test('marks nothing as downloaded without save data mode', async () => {
    let post = await addAlbumPost()
    let album = (await loadViewerAlbum(getPostPopupParam(post)))!
    openViewer(album, 'https://a.com/1.jpg')
    await waitViewer()
    equal(downloadedMedia.get().size, 0)
  })

  test('fits photo to the screen', () => {
    let screen = { barAtTop: false, barHeight: 50, height: 850, width: 400 }
    equal(getViewerFit(undefined, screen), undefined)
    deepEqual(getViewerFit({ height: 100, width: 100 }, screen), {
      height: 100,
      scale: 1,
      width: 100
    })
    let fit = getViewerFit({ height: 400, width: 800 }, screen)!
    deepEqual(fit, { height: 200, scale: 0.5, width: 400 })
    equal(getViewerClickZoom(fit, screen), 3)
    equal(getViewerMaxZoom(fit, screen), 6)

    let long = getViewerFit({ height: 10000, width: 1000 }, screen)!
    equal(getViewerClickZoom(long, screen), 5)
    equal(getViewerMaxZoom(long, screen), 25)

    equal(isViewerPixelated(fit, 3, 1), false)
    equal(isViewerPixelated(fit, 6, 1), true)
    equal(isViewerPixelated(fit, 3, 2), true)
    equal(isViewerPixelated({ height: 100, scale: 1, width: 100 }, 1, 3), false)

    deepEqual(getViewerBox(fit, 1, screen), {
      canvasHeight: 850,
      canvasWidth: 400,
      height: 200,
      left: 0,
      top: 300,
      width: 400
    })
    equal(getViewerBox(fit, 1, { ...screen, barAtTop: true }).top, 350)
    deepEqual(getViewerBox(fit, 5, screen), {
      canvasHeight: 1000,
      canvasWidth: 2000,
      height: 1000,
      left: 0,
      top: 0,
      width: 2000
    })
    deepEqual(getViewerBox(undefined, 1, screen), {
      canvasHeight: 850,
      canvasWidth: 400,
      height: 800,
      left: 0,
      top: 0,
      width: 400
    })
  })

  test('finds part of the bar under zoomed photo', () => {
    let phone = { barAtTop: false, barHeight: 74, height: 844, width: 390 }
    let box = { ...getViewerBox(undefined, 1, phone), height: 600, top: 300 }
    deepEqual(getViewerBarCover(box, { left: 100, top: 0 }, phone), {
      bottom: 130,
      left: -100,
      right: 290,
      top: -470
    })
    let desktop = { ...phone, barAtTop: true }
    deepEqual(getViewerBarCover(box, { left: 0, top: 250 }, desktop), {
      bottom: 650,
      left: 0,
      right: 390,
      top: 50
    })
  })

  test('finds vertical edges of zoomed photo', () => {
    let screen = { barAtTop: false, barHeight: 50, height: 850, width: 400 }
    let wide = getViewerBox(
      getViewerFit({ height: 200, width: 400 }, screen),
      3,
      screen
    )
    deepEqual(getViewerScrollEdges(wide, 0, screen), {
      bottom: true,
      top: true
    })
    let tall = getViewerBox(
      getViewerFit({ height: 800, width: 400 }, screen),
      3,
      screen
    )
    deepEqual(getViewerScrollEdges(tall, 0, screen), {
      bottom: false,
      top: true
    })
    deepEqual(getViewerScrollEdges(tall, 500, screen), {
      bottom: false,
      top: false
    })
    deepEqual(getViewerScrollEdges(tall, 1550, screen), {
      bottom: true,
      top: false
    })
  })

  test('chooses swipe action', () => {
    let top = { bottom: false, top: true }
    let middle = { bottom: false, top: false }
    let both = { bottom: true, top: true }
    equal(isViewerCloseSwipe(top, 0, 20), true)
    equal(isViewerCloseSwipe(top, 0, -20), false)
    equal(isViewerCloseSwipe({ bottom: true, top: false }, 0, -20), true)
    equal(isViewerCloseSwipe(both, 30, 20), false)

    equal(getViewerDragAxis(both, 1, false, 0, 5), undefined)
    equal(getViewerDragAxis(both, 1, false, 0, 20), 'close')
    equal(getViewerDragAxis(both, 1, true, 0, 20), 'close')
    equal(getViewerDragAxis(both, 1, true, 0, -20), 'close')
    equal(getViewerDragAxis(both, 1, false, 20, 0), 'none')
    equal(getViewerDragAxis(middle, 3, false, 0, 20), 'none')
    equal(getViewerDragAxis(middle, 3, true, 0, 20), 'pan')
    equal(getViewerDragAxis(both, 1, true, 20, 5), 'swipe')
    equal(getViewerDragAxis(middle, 3, true, 20, 5), 'pan')
  })

  test('waits for a finger move to tell the direction', () => {
    equal(getGestureDirection(0, 0), undefined)
    equal(getGestureDirection(8, 0), undefined)
    equal(getGestureDirection(-5, 5), undefined)
    equal(getGestureDirection(9, 0), 'right')
    equal(getGestureDirection(-9, 0), 'left')
    equal(getGestureDirection(20, -19), 'right')
    equal(getGestureDirection(-20, 19), 'left')
    equal(getGestureDirection(0, 9), 'down')
    equal(getGestureDirection(0, -9), 'up')
    equal(getGestureDirection(20, 20), 'down')
    equal(getGestureDirection(-20, -20), 'up')
  })

  test('chooses photo by mouse swipe', () => {
    let screen = { barAtTop: true, barHeight: 50, height: 800, width: 1000 }
    equal(getViewerSwipeStep(-300, 1000, screen), 1)
    equal(getViewerSwipeStep(300, 1000, screen), -1)
    equal(getViewerSwipeStep(-100, 1000, screen), 0)
    equal(getViewerSwipeStep(-100, 100, screen), 1)
  })

  test('chooses header wheel action', () => {
    let wheel = { ctrlKey: false, deltaMode: 0, deltaX: 0, deltaY: 40 }
    deepEqual(getViewerHeaderWheel(wheel, false), { delta: 1, type: 'go' })
    deepEqual(getViewerHeaderWheel({ ...wheel, deltaY: -3 }, false), {
      delta: -1,
      type: 'go'
    })
    deepEqual(getViewerHeaderWheel(wheel, true), { by: 40, type: 'scroll' })
    deepEqual(
      getViewerHeaderWheel({ ...wheel, deltaMode: 1, deltaY: 3 }, true),
      {
        by: 48,
        type: 'scroll'
      }
    )
    equal(getViewerHeaderWheel({ ...wheel, deltaX: 50 }, true), undefined)
    equal(getViewerHeaderWheel({ ...wheel, ctrlKey: true }, false), undefined)
  })

  test('closes viewer by long or fast drag', () => {
    let screen = { barAtTop: false, barHeight: 50, height: 1000, width: 400 }
    equal(isViewerDragClosing(100, 1000, screen), false)
    equal(isViewerDragClosing(-250, 1000, screen), true)
    equal(isViewerDragClosing(100, 100, screen), true)
    equal(isViewerDragFar(200, screen), false)
    equal(isViewerDragFar(201, screen), true)
    equal(isViewerDragFar(-201, screen), true)
  })

  test('detects double tap', () => {
    let first = { time: 1000, x: 100, y: 100 }
    equal(isViewerDoubleTap(undefined, first), false)
    equal(isViewerDoubleTap(first, { time: 1200, x: 110, y: 110 }), true)
    equal(isViewerDoubleTap(first, { time: 1400, x: 100, y: 100 }), false)
    equal(isViewerDoubleTap(first, { time: 1200, x: 150, y: 100 }), false)
  })

  test('keeps zoom point on the same place of photo', () => {
    let screen = { barAtTop: false, barHeight: 50, height: 850, width: 400 }
    let fit = getViewerFit({ height: 400, width: 400 }, screen)!
    let point = { x: 300, y: 600 }
    deepEqual(
      getViewerZoomScroll(
        getViewerBox(fit, 1, screen),
        getViewerBox(fit, 2, screen),
        { left: 0, top: 0 },
        point
      ),
      { left: 300, top: 200 }
    )
  })

  test('stretches photo by pinch and keeps it under fingers', () => {
    let screen = { barAtTop: false, barHeight: 50, height: 850, width: 400 }
    let fit = getViewerFit({ height: 400, width: 400 }, screen)!
    let before = getViewerBox(fit, 1, screen)
    let after = getViewerBox(fit, 2, screen)
    let start = { x: 300, y: 600 }
    let scroll = { left: 0, top: 0 }
    deepEqual(getViewerPinch(before, after, scroll, start, start, screen), {
      scale: 2,
      scroll: { left: 300, top: 0 },
      x: -300,
      y: -200
    })
    deepEqual(
      getViewerPinch(before, after, scroll, start, { x: 250, y: 600 }, screen),
      { scale: 2, scroll: { left: 350, top: 0 }, x: -350, y: -200 }
    )
    deepEqual(
      getViewerPinch(before, after, scroll, start, { x: 0, y: 600 }, screen),
      { scale: 2, scroll: { left: 400, top: 0 }, x: -400, y: -200 }
    )
  })

  test('zooms photo of the same size on opening', () => {
    let phone = { barAtTop: false, barHeight: 74, height: 844, width: 390 }
    let landscape = getViewerFit({ height: 300, width: 400 }, phone)!
    equal(getViewerOpenZoom(landscape, { height: 268, width: 358 }, phone), 2)
    let wide = getViewerFit({ height: 900, width: 1600 }, phone)!
    equal(getViewerOpenZoom(wide, { height: 201, width: 358 }, phone), 2)
    let portrait = getViewerFit({ height: 1200, width: 900 }, phone)!
    equal(
      getViewerOpenZoom(portrait, { height: 477, width: 358 }, phone),
      844 / portrait.height
    )
    let square = getViewerFit({ height: 400, width: 400 }, phone)!
    equal(
      getViewerOpenZoom(square, { height: 358, width: 358 }, phone),
      844 / 390
    )
    let panorama = getViewerFit({ height: 100, width: 400 }, phone)!
    equal(getViewerOpenZoom(panorama, { height: 90, width: 358 }, phone), 3)
    let tall = getViewerFit({ height: 3000, width: 1000 }, phone)!
    equal(getViewerOpenZoom(tall, { height: 1074, width: 358 }, phone), 1)
    equal(getViewerOpenZoom(landscape, { height: 150, width: 200 }, phone), 1)
  })

  test('restores album after reload', async () => {
    let post = await addAlbumPost()
    let param = getPostPopupParam(post)
    let opened = await loadViewerAlbum(param)
    openRoute({ hash: `viewer=3:${param}`, params: {}, route: 'home' })
    let viewer = (await waitViewer()).fullscreen!
    deepEqual(viewer.album, opened)
    equal(viewer.current.get(), 2)
    equal(viewer.album.protect, false)

    let quoted = await loadViewerAlbum(`quoted:${param}`)
    deepEqual(urls(quoted!.items), [
      'https://a.com/quoted.jpg',
      'https://a.com/quoted-2.jpg'
    ])
    equal(await loadViewerAlbum(`replied:${param}`), undefined)
    equal(await loadViewerAlbum('random'), undefined)

    let feedId = await addFeed(testFeed({ protected: true }))
    let protectedId = await addPost(
      testPost({ feedId, media: [photo('https://a.com/3.jpg')] })
    )
    let album = await loadViewerAlbum(`id:${protectedId}`)
    equal(album!.protect, true)
  })

  test('removes stale viewer from URL', async () => {
    let post = await addAlbumPost()
    let param = getPostPopupParam(post)
    for (let hash of [`viewer=9:${param}`, 'viewer=1:random', 'viewer=1']) {
      openRoute({ hash, params: {}, route: 'home' })
      let history = testHistory.length
      await waitFor(router, route => route.popups.length === 0)
      equal(testHistory.length, history)
      equal(popupsStatus.get().fullscreen, undefined)
    }
  })
})
