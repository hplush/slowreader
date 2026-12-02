import { equal } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'

import { trackUsage, usageCategories, waitLoading } from '../../index.ts'
import {
  checkLoadedPopup,
  cleanClient,
  openTestPopup,
  startClient
} from '../utils.ts'

describe('usage popup', () => {
  beforeEach(() => {
    startClient()
  })

  afterEach(async () => {
    trackUsage.set(true)
    await cleanClient()
  })

  test('shows reading time by category', async () => {
    let opened = openTestPopup('usage', '1')
    await waitLoading(opened.loading)
    equal(checkLoadedPopup(opened).categories, usageCategories)
  })

  test('opens without reading statistics', async () => {
    trackUsage.set(false)
    let opened = openTestPopup('usage', '1')
    await waitLoading(opened.loading)
    equal(opened.notFound, false)
  })
})
