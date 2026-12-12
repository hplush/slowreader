import { openDb, type SqlParam } from '@nanostores/sql'
import { nodeDriver } from '@nanostores/sql/node'
import { deepEqual, ok } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'

import { COACH_FEED, findSuggestions, getDatabase } from '../index.ts'
import {
  BLOGS,
  DISLIKING,
  fillSuggestions,
  FRIENDS,
  many,
  type SuggestedFeed
} from './suggestions-data.ts'
import { cleanClient, setupNodeDom, startClient } from './utils.ts'

setupNodeDom()

async function suggest(category?: string): Promise<string[]> {
  let list = await findSuggestions(category)
  return list.map(i => `${i.action} ${i.id}`)
}

let longReads: SuggestedFeed[] = [
  ...many(5, i => [`essay${i}`, 'slow', 0.2, 18, 9, 2, 0]),
  ...many(4, i => [`author${i}`, 'fast', 2, 180, 60, 10, 2]),
  ...many(12, i => [`friend${i}`, 'fast', 5, 450, 60, 10, 5])
]

describe('suggestions', () => {
  beforeEach(() => {
    startClient()
  })

  afterEach(async () => {
    await cleanClient()
  })

  test('works on empty database', async () => {
    deepEqual(await suggest(), [])
  })

  test('advises by dislikes', async () => {
    await fillSuggestions(DISLIKING, { fast: 8, slow: 6 })
    deepEqual(await suggest(), [
      'unfollow hated',
      'filter mixed',
      'filter weak-mixed'
    ])
  })

  test('shows only feeds of category', async () => {
    await fillSuggestions(
      DISLIKING.map(feed => {
        let [id, side, frequency, seen, liked, opened, disliked] = feed
        if (id !== 'mixed' && id !== 'blog1') return feed
        return [
          id,
          side,
          frequency,
          seen,
          liked,
          opened,
          disliked,
          {
            category: 'tech'
          }
        ]
      }),
      { fast: 8, slow: 6 }
    )
    deepEqual(await suggest('tech'), ['filter mixed'])
  })

  test('forgets dislikes before filter', async () => {
    await fillSuggestions(
      [
        ['mixed-new-filter', 'slow', 1, 90, 30, 0, 30, { filterDaysAgo: 5 }],
        ['mixed-old-filter', 'slow', 1, 90, 30, 0, 30, { filterDaysAgo: 80 }],
        ['hated-new-filter', 'fast', 1, 60, 2, 1, 14, { filterDaysAgo: 5 }],
        ...BLOGS,
        ...FRIENDS
      ],
      { fast: 8, slow: 6 }
    )
    deepEqual(await suggest(), ['filter mixed-old-filter'])
  })

  test('moves liked feeds to small Useful', async () => {
    await fillSuggestions(
      [
        ...many(2, i => [`blog${i}`, 'slow', 0.3, 27, 13, 2, 0]),
        ...many(3, i => [`author${i}`, 'fast', 0.5, 45, 20, 2, 0]),
        ['channel', 'fast', 25, 2250, 900, 0, 20],
        ['rare-gem', 'fast', 0.1, 9, 7, 0, 0],
        ...many(10, i => [`friend${i}`, 'fast', 1, 90, 12, 2, 1])
      ],
      { fast: 40, slow: 2 }
    )
    deepEqual(await suggest(), [
      'toUseful rare-gem',
      'toUseful author1',
      'toUseful author2',
      'toUseful author3'
    ])
  })

  test('moves weak feeds out of Useful, which takes all time', async () => {
    await fillSuggestions(
      [
        ...many(5, i => [`good${i}`, 'slow', 1, 90, 40, 5, 1]),
        ...many(5, i => [`weak${i}`, 'slow', 2, 180, 8, 4, 2]),
        ...many(3, i => [`dull${i}`, 'slow', 2, 180, 0, 2, 0]),
        ...many(3, i => [`author${i}`, 'fast', 0.5, 6, 3, 0, 0]),
        ...many(10, i => [`friend${i}`, 'fast', 1, 4, 0, 0, 0])
      ],
      { fast: 1, slow: 40 }
    )
    deepEqual(await suggest(), [
      'unfollow dull1',
      'unfollow dull2',
      'unfollow dull3',
      'toFun weak1',
      'toFun weak2',
      'toFun weak3',
      'toFun weak4',
      'toFun weak5'
    ])
  })

  test('cuts Fun bigger than reading time', async () => {
    await fillSuggestions(
      [
        ...many(4, i => [`blog${i}`, 'slow', 0.5, 45, 20, 3, 0]),
        ...many(3, i => [`author${i}`, 'fast', 0.5, 15, 7, 1, 0]),
        ...many(10, i => [`friend${i}`, 'fast', 1, 30, 5, 1, 0]),
        ['memes', 'fast', 60, 1800, 30, 6, 10],
        ...many(3, i => [`boring${i}`, 'fast', 2, 60, 0, 0, 0])
      ],
      { fast: 10, slow: 4 }
    )
    deepEqual(await suggest(), [
      'unfollow memes',
      'toUseful author1',
      'toUseful author2',
      'toUseful author3'
    ])
  })

  test('hides just followed, kept and coach feeds', async () => {
    await fillSuggestions(
      [
        ...many(4, i => [`read${i}`, 'slow', 0.5, 45, 20, 3, 0]),
        ...many(6, i => [
          `ignored${i}`,
          'slow',
          1,
          0,
          0,
          0,
          0,
          { waiting: 80 }
        ]),
        [
          'just-followed',
          'slow',
          1,
          0,
          0,
          0,
          0,
          { createdDaysAgo: 2, waiting: 10 }
        ],
        ['kept', 'slow', 1, 0, 0, 0, 0, { keptDaysAgo: 30, waiting: 80 }],
        [COACH_FEED, 'slow', 1, 0, 0, 0, 0, { waiting: 80 }],
        [
          'kept-long-ago',
          'slow',
          1,
          0,
          0,
          0,
          0,
          { keptDaysAgo: 200, waiting: 80 }
        ],
        ...many(6, i => [`friend${i}`, 'fast', 1, 90, 12, 2, 1])
      ],
      { fast: 5, slow: 10 }
    )
    deepEqual(await suggest(), [
      'unfollow ignored1',
      'unfollow ignored2',
      'unfollow ignored3',
      'unfollow ignored4',
      'unfollow ignored5',
      'unfollow ignored6',
      'unfollow kept-long-ago'
    ])
  })

  test('needs reactions', async () => {
    await fillSuggestions(
      [
        ...many(5, i => [`blog${i}`, 'slow', 0.5, 45, 0, 0, 0]),
        ...many(10, i => [`friend${i}`, 'fast', 1, 90, 0, 0, 0])
      ],
      { fast: 5, slow: 10 }
    )
    deepEqual(await suggest(), [])
  })

  test('counts minutes of long reads', async () => {
    await fillSuggestions(longReads, { fast: 20, slow: 30 })
    deepEqual(await suggest(), [])
  })

  test('counts posts without minutes', async () => {
    await fillSuggestions(longReads)
    deepEqual(await suggest(), [
      'toUseful author1',
      'toUseful author2',
      'toUseful author3',
      'toUseful author4'
    ])
  })
})

describe('suggestions query', () => {
  let queries: { params: SqlParam[]; query: string }[] = []

  beforeEach(() => {
    startClient({
      databaseCreator() {
        let driver = nodeDriver(':memory:')
        return openDb({
          ...driver,
          select(query, params) {
            queries.push({ params, query })
            return driver.select(query, params)
          }
        })
      }
    })
  })

  afterEach(async () => {
    queries = []
    await cleanClient()
  })

  test('counts posts without reading post rows', async () => {
    await findSuggestions()
    let { params, query } = queries.find(i => i.query.includes('"waiting"'))!
    let rows = await getDatabase().driver.select(
      `EXPLAIN QUERY PLAN ${query}`,
      params
    )
    let lines = rows
      .map(row => (row as { detail: string }).detail)
      .filter(line => / posts( |$)/.test(line))
    ok(lines.length > 0)
    for (let line of lines) {
      ok(line.includes('COVERING INDEX'), line)
    }
  })
})
