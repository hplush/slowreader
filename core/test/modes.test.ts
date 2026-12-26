import { deepEqual, equal } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'

import {
  fatal,
  GENERAL_CATEGORY,
  pageWarmth,
  readingWarmth,
  themeMode,
  themeWarmth
} from '../index.ts'
import { cleanClient, startClient, openRoute, setTestUser } from './utils.ts'

describe('modes', () => {
  beforeEach(() => {
    startClient()
  })

  afterEach(async () => {
    await cleanClient()
  })

  test('has routes groups', () => {
    setTestUser(false)
    openRoute({ params: {}, route: 'home' })
    equal(themeMode.get(), 'comfort')

    setTestUser()

    openRoute({ params: {}, route: 'slow' })
    equal(themeMode.get(), 'comfort')
    equal(pageWarmth.get(), 'warm')
    themeWarmth.set('neutral')
    equal(pageWarmth.get(), 'neutral')
    deepEqual(readingWarmth.get(), { fast: 'neutral', slow: 'neutral' })

    openRoute({ params: {}, route: 'fatal' })
    equal(themeMode.get(), 'error')
    equal(pageWarmth.get(), 'warm')

    themeWarmth.set('auto')
    openRoute({ params: { category: GENERAL_CATEGORY }, route: 'fast' })
    equal(themeMode.get(), 'fast')
    equal(pageWarmth.get(), 'neutral')
    deepEqual(readingWarmth.get(), { fast: 'neutral', slow: 'warm' })
    themeWarmth.set('warm')
    equal(pageWarmth.get(), 'warm')
    deepEqual(readingWarmth.get(), { fast: 'warm', slow: 'warm' })

    openRoute({ params: {}, route: 'cloud' })
    equal(themeMode.get(), 'comfort')

    // The error can break the app on any page
    fatal.set({ type: 'outdated' })
    equal(themeMode.get(), 'error')
  })
})
