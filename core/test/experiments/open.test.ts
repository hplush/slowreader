import { deepEqual, equal, ok } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  closeAllPopups,
  experimentChoices,
  getCrdt,
  getDatabase,
  getExperimentRecords,
  toggleExperiment,
  waitLoading
} from '../../index.ts'
import { cleanClient, openTestPopup, startClient } from '../utils.ts'

interface Opening {
  end: string
  events: [number, number, string, string][]
  popup: string
  refresh: string
  short: Record<string, [number, number]>
  sync: string
  took: number
  watched: number
}

function getOpenings(): Opening[] {
  return JSON.parse(getExperimentRecords('openTimeline')) as Opening[]
}

describe('popup opening timeline', () => {
  beforeEach(async () => {
    startClient()
    toggleExperiment('openTimeline', true)
    await getCrdt().ready
  })

  afterEach(async () => {
    experimentChoices.set({})
    await cleanClient()
  })

  test('saves what the popup waited for', async () => {
    let reading = getDatabase().driver.select(
      `SELECT COUNT(*) AS "count"
       FROM (
         WITH RECURSIVE numbers(i) AS (
           SELECT 1 UNION ALL SELECT i + 1 FROM numbers WHERE i < 1000000
         )
         SELECT i FROM numbers
       )`,
      []
    )
    let writing = getDatabase().transaction(async tx => {
      await tx.exec`CREATE TABLE "slow" ("id" TEXT)`
      await setTimeout(40)
    })
    let post = openTestPopup('post', 'id:unknown')
    await waitLoading(post.loading)
    await reading
    await writing
    deepEqual(getOpenings(), [])

    await waitLoading(openTestPopup('experiment', 'openTimeline').loading)
    let openings = getOpenings()
    equal(openings.length, 1)
    let opening = openings[0]!
    equal(opening.popup, 'post')
    equal(opening.end, 'notFound')
    equal(opening.refresh, 'no')
    equal(opening.sync, 'disconnected')
    ok(opening.took >= 0)
    ok(opening.watched >= opening.took)
    ok(opening.short.read![0] > 0)
    ok(opening.short.statement![0] > 0)

    let read = opening.events.find(i => {
      return i[2] === 'read' && i[3].includes('numbers')
    })!
    ok(read[0] < 0)
    ok(read[1] >= 20)
    equal(
      read[3],
      'SELECT … FROM ( WITH RECURSIVE numbers(i) AS ( SELECT 1 UNION ALL ' +
        'SELECT i + 1 FROM numbers WHERE i < 1000000 ) SELECT i FROM numbers )'
    )

    ok(
      opening.events.some(i => {
        return (
          i[0] <= 0 &&
          i[1] >= 35 &&
          i[2] === 'transaction' &&
          i[3] === '1 statements'
        )
      })
    )
  })

  test('saves the opening closed before the end of loading', async () => {
    let writing = getDatabase().transaction(async tx => {
      await tx.exec`CREATE TABLE "slow" ("id" TEXT)`
      await setTimeout(40)
    })
    openTestPopup('post', 'id:unknown')
    closeAllPopups()
    await writing

    let openings = getOpenings()
    equal(openings.length, 1)
    equal(openings[0]!.end, 'closed')
    ok(
      openings[0]!.events.some(i => {
        return i[1] < 0 && i[2] === 'transaction' && i[3] === '1 statements'
      })
    )
  })

  test('keeps only the last openings', () => {
    for (let i = 0; i < 32; i++) {
      openTestPopup('experiment', `unknown${i}`)
      closeAllPopups()
    }
    equal(getOpenings().length, 30)
  })
})
