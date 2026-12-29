import { atom } from 'nanostores'
import { deepStrictEqual, equal } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import { busy, busyDuring, commonMessages, setupEnvironment } from '../index.ts'
import { textOf } from '../lib/stores.ts'
import { cleanClient, getTestEnvironment, setTestTranslation } from './utils.ts'

describe('busy', () => {
  beforeEach(() => {
    setupEnvironment(getTestEnvironment())
  })

  afterEach(async () => {
    await cleanClient()
  })

  test('allows to manually set busy state', async () => {
    equal(busy.get(), false)
    await busyDuring(undefined, async () => {
      deepStrictEqual(busy.get(), {
        blocking: false,
        label: '',
        progress: undefined
      })
      await busyDuring(undefined, async () => {
        await setTimeout(10)
      })
      deepStrictEqual(busy.get(), {
        blocking: false,
        label: '',
        progress: undefined
      })
    })
    equal(busy.get(), false)
  })

  test('shows label and progress of the latest task', async t => {
    let result = await busyDuring(atom('Loading'), async setProgress => {
      deepStrictEqual(busy.get(), {
        blocking: false,
        label: 'Loading',
        progress: undefined
      })
      setProgress(0.5)
      deepStrictEqual(busy.get(), {
        blocking: false,
        label: 'Loading',
        progress: 0.5
      })

      await busyDuring(undefined, async setNested => {
        deepStrictEqual(busy.get(), {
          blocking: false,
          label: 'Loading',
          progress: 0.5
        })
        setNested(0.1)
        deepStrictEqual(busy.get(), {
          blocking: false,
          label: '',
          progress: 0.1
        })
        await busyDuring(atom('Saving'), async () => {
          deepStrictEqual(busy.get(), {
            blocking: false,
            label: 'Saving',
            progress: undefined
          })
          await setTimeout(10)
        })
      })

      deepStrictEqual(busy.get(), {
        blocking: false,
        label: 'Loading',
        progress: 0.5
      })

      await busyDuring(textOf(commonMessages, 'loadingData'), async () => {
        await setTestTranslation(t, { common: { loadingData: 'Загрузка' } })
        equal((busy.get() || undefined)?.label, 'Загрузка')
      })
      return 'done'
    })
    equal(result, 'done')
    equal(busy.get(), false)
  })

  test('shows label of the blocking task over later tasks', async () => {
    await busyDuring(
      atom('Migrating'),
      async () => {
        await busyDuring(atom('Loading'), async () => {
          deepStrictEqual(busy.get(), {
            blocking: true,
            label: 'Migrating',
            progress: undefined
          })
          await setTimeout(10)
        })
      },
      true
    )
    equal(busy.get(), false)
  })
})
