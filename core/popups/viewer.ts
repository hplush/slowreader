import { atom, computed } from 'nanostores'

import { NotFoundError } from '../errors.ts'
import { saveData } from '../lib/network.ts'
import { setMediaDownloaded } from '../post.ts'
import { navigate } from '../router.ts'
import { viewerThumbnails } from '../settings.ts'
import {
  parseViewerParam,
  stringifyViewerParam,
  takeViewerAlbum
} from '../viewer.ts'
import { type CreatedLoadedPopup, definePopup } from './common.ts'

export const viewer = definePopup('viewer', async (param, setParam) => {
  let parsed = parseViewerParam(param)
  let album = parsed ? await takeViewerAlbum(parsed.source) : undefined
  if (!parsed || !album?.items[parsed.index]) {
    navigate(route => {
      return {
        ...route,
        popups: route.popups.filter(i => i.popup !== 'viewer')
      }
    }, true)
    throw new NotFoundError()
  }
  let { items, postId } = album
  function markDownloaded(index: number): void {
    if (saveData.get()) setMediaDownloaded(items[index]!.url, true)
  }
  let $current = atom(parsed.index)
  markDownloaded(parsed.index)
  let unbindCurrent = $current.listen(index => {
    markDownloaded(index)
    setParam(stringifyViewerParam(index, postId))
  })

  return {
    album,
    current: $current,
    destroy: unbindCurrent,
    hasAlt: items.some(item => !!item.alt),
    thumbnails: computed(viewerThumbnails, show => show && items.length > 1)
  }
})

export type ViewerPopup = CreatedLoadedPopup<typeof viewer>
