import { deepEqual } from 'node:assert/strict'
import { describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import { runWhenIdle } from '../../lib/idle.ts'

describe('idle queue', () => {
  test('runs jobs one by one and removes cancelled', async () => {
    let calls: string[] = []
    runWhenIdle(() => calls.push('a'))
    let cancel = runWhenIdle(() => calls.push('b'))
    runWhenIdle(() => calls.push('c'))
    cancel()
    await setTimeout(1)
    deepEqual(calls, ['a'])
    await setTimeout(10)
    deepEqual(calls, ['a', 'c'])
  })
})
