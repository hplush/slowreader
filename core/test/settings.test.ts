import { equal } from 'node:assert/strict'
import { describe, test } from 'node:test'

import {
  autoplayVideos,
  cacheImages,
  cacheMediaReading,
  cacheVideos,
  canAutoplayVideos,
  customPostFont,
  extensionState,
  fastPostsMaxAge,
  markReadOn,
  requestMethod,
  theme,
  openWarnings,
  newFeedPosts,
  removeTrackers,
  postFont,
  postLineHeight,
  showSensitiveMedia,
  remindUseful,
  showUsageBalance,
  trackUsage,
  textSize,
  usedRequestMethod,
  useQuietCursor,
  useReducedMotion,
  wrapperState
} from '../index.ts'

describe('settings', () => {
  test('has store for theme', () => {
    equal(theme.get(), 'system')
  })

  test('has stores for media download settings', () => {
    equal(cacheImages.get(), 'always')
    equal(cacheVideos.get(), 'never')
    equal(cacheMediaReading.get(), 'all')
  })

  test('has store for video autoplay', () => {
    equal(autoplayVideos.get(), 'always')
    equal(canAutoplayVideos.get(), true)
  })

  test('uses the best available request method', t => {
    t.after(() => {
      requestMethod.set(undefined)
      extensionState.set(false)
      wrapperState.set(false)
    })
    equal(requestMethod.get(), undefined)
    equal(usedRequestMethod.get(), 'proxy')
    extensionState.set('granted')
    equal(usedRequestMethod.get(), 'extension')
    extensionState.set(false)
    wrapperState.set('connecting')
    equal(usedRequestMethod.get(), 'wrapper')
    wrapperState.set('connected')
    equal(usedRequestMethod.get(), 'wrapper')
    requestMethod.set('proxy')
    equal(usedRequestMethod.get(), 'proxy')
  })

  test('has store for animations settings', () => {
    equal(useReducedMotion.get(), false)
  })

  test('has store for cursor reactions settings', () => {
    equal(useQuietCursor.get(), false)
  })

  test('has store for content warnings settings', () => {
    equal(openWarnings.get(), false)
    equal(removeTrackers.get(), true)
  })

  test('marks posts as read on open by default', () => {
    equal(markReadOn.get(), 'open')
  })

  test('adds 10 latest posts of new feed by default', () => {
    equal(newFeedPosts.get(), 10)
  })

  test('has store for fast posts lifetime', () => {
    equal(fastPostsMaxAge.get(), 604800)
  })

  test('has stores for font settings', () => {
    equal(textSize.get(), 100)
    equal(postFont.get(), 'default')
    equal(postLineHeight.get(), 'normal')
    equal(customPostFont.get(), '')
  })

  test('has store for sensitive media settings', () => {
    equal(showSensitiveMedia.get(), false)
  })

  test('hides reading balance by default', () => {
    equal(showUsageBalance.get(), false)
  })

  test('reminds about Useful by default', () => {
    equal(remindUseful.get(), true)
  })

  test('tracks reading time by default', () => {
    equal(trackUsage.get(), true)
  })
})
