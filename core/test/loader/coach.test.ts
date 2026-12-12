import { deepEqual, equal } from 'node:assert/strict'
import { describe, test } from 'node:test'

import {
  createDownloadTask,
  createTextResponse,
  loaders,
  testFeed
} from '../../index.ts'
import { expectNotMine, setupNodeDom } from '../utils.ts'

setupNodeDom()

describe('coach loader', () => {
  test('has no source in the network', async () => {
    let task = createDownloadTask()
    let response = createTextResponse('<html></html>')
    equal(loaders.coach.isMineUrl(task, new URL('https://example.com/')), false)
    await expectNotMine(loaders.coach, response)
    deepEqual(loaders.coach.getMineLinksFromText(response), [])
    deepEqual(loaders.coach.getSuggestedLinksFromText(response), [])
    equal(await loaders.coach.loadFeedData(task, 'slowreader:coach'), undefined)
    equal(await loaders.coach.getPostSource(testFeed(), '1'), undefined)
  })
})
