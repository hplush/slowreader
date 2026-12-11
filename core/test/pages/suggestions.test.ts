import { deepEqual, equal } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  addCategory,
  addFilter,
  changeFeed,
  closeLastPopup,
  deleteFeed,
  GENERAL_CATEGORY,
  keepFeed,
  openPopup,
  setPopups,
  type SuggestionGroups,
  suggested,
  waitLoading
} from '../../index.ts'
import {
  DISLIKING,
  fillSuggestions,
  many,
  type SuggestedFeed
} from '../suggestions-data.ts'
import { cleanClient, openPage, startClient, waitUntil } from '../utils.ts'

function ids(groups: SuggestionGroups): [string, string[]][] {
  return groups.map(([action, feeds]) => [action, feeds.map(i => i.id)])
}

describe('suggestions page', () => {
  beforeEach(() => {
    startClient()
  })

  afterEach(async () => {
    await cleanClient()
  })

  test('works on empty database', async () => {
    let page = openPage({ params: {}, route: 'suggestions' })
    equal(page.loading.get(), true)
    await waitLoading(page.loading)
    deepEqual(page.groups.get(), [])
  })

  test('shows suggestions by groups and categories', async t => {
    let tech = await addCategory({ title: 'Tech' })
    await fillSuggestions(
      DISLIKING.map((feed): SuggestedFeed => {
        let [id, side, frequency, seen, liked, opened, disliked] = feed
        if (id !== 'mixed') return feed
        return [
          id,
          side,
          frequency,
          seen,
          liked,
          opened,
          disliked,
          {
            category: tech
          }
        ]
      }),
      { fast: 8, slow: 6 }
    )
    let page = openPage({ params: {}, route: 'suggestions' })
    t.after(page.stats.listen(() => {}))
    t.after(page.readings.listen(() => {}))
    t.after(page.categories.listen(() => {}))
    await waitLoading(page.loading)
    deepEqual(ids(page.groups.get()), [
      ['unfollow', ['hated']],
      ['filter', ['mixed', 'weak-mixed']]
    ])
    deepEqual(suggested.get(), {
      'hated': 'unfollow',
      'mixed': 'filter',
      'weak-mixed': 'filter'
    })
    let mixed = page.groups.get()[1]![1][0]!
    await waitUntil(() => page.readings.get()[mixed.url] === 'slow')
    await waitUntil(() => page.stats.get().get('hated')?.disliked === 14)
    await waitUntil(() => page.categories.get().length === 3)
    deepEqual(
      page.categories.get().map(i => i[0]),
      ['', GENERAL_CATEGORY, tech]
    )

    page.setCategory(tech)
    equal(page.params.category.get(), tech)
    await waitUntil(() => page.groups.get().length === 1)
    deepEqual(ids(page.groups.get()), [['filter', ['mixed']]])
    deepEqual(suggested.get(), { mixed: 'filter' })

    page.setCategory('')
    equal(page.params.category.get(), undefined)
    await waitUntil(() => page.groups.get().length === 2)

    openPage({ params: {}, route: 'deadFeeds' })
    deepEqual(suggested.get(), {})
  })

  test('updates suggestions after closing popups', async () => {
    await fillSuggestions(
      [...DISLIKING, ...many(5, i => [`weak${i}`, 'slow', 2, 180, 8, 4, 2])],
      { fast: 1, slow: 40 }
    )
    let page = openPage({ params: {}, route: 'suggestions' })
    await waitLoading(page.loading)
    deepEqual(ids(page.groups.get()), [
      ['unfollow', ['hated']],
      ['filter', ['mixed', 'weak-mixed']],
      ['toFun', ['weak1', 'weak2', 'weak3', 'weak4', 'weak5']]
    ])

    openPopup('feedSettings', 'mixed')
    await deleteFeed('hated')
    await addFilter({ action: 'delete', feedId: 'mixed', query: '"a"' })
    await keepFeed('weak-mixed')
    await changeFeed('weak1', { reading: 'fast' })
    await setTimeout(50)
    deepEqual(ids(page.groups.get()), [
      ['filter', ['mixed', 'weak-mixed']],
      ['toFun', ['weak1', 'weak2', 'weak3', 'weak4', 'weak5']]
    ])

    closeLastPopup()
    await waitUntil(() => page.groups.get().length === 1)
    deepEqual(ids(page.groups.get()), [
      ['toFun', ['weak2', 'weak3', 'weak4', 'weak5']]
    ])
  })

  test('updates suggestions after opening another feed in popup', async () => {
    await fillSuggestions(DISLIKING, { fast: 1, slow: 40 })
    let page = openPage({ params: {}, route: 'suggestions' })
    await waitLoading(page.loading)
    deepEqual(ids(page.groups.get()), [
      ['unfollow', ['hated']],
      ['filter', ['mixed', 'weak-mixed']]
    ])

    openPopup('feedSettings', 'weak-mixed')
    await keepFeed('weak-mixed')
    await setTimeout(50)
    equal(page.groups.get()[1]![1].length, 2)

    setPopups([['feedSettings', 'mixed']])
    await waitUntil(() => page.groups.get()[1]![1].length === 1)
    deepEqual(ids(page.groups.get()), [
      ['unfollow', ['hated']],
      ['filter', ['mixed']]
    ])
  })
})
