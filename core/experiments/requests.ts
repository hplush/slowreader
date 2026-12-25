import { atom } from 'nanostores'

import type { Experiment } from './common.ts'

export interface WrapperTrace {
  active: number
  browser?: string
  bytes: number
  head?: number
  ms: number
  network?: string
  oneByOne: boolean
  pong?: number
  result: string
  siteActive: number
  siteDone: number
  time: string
  url: string
  visible: boolean
}

export const wrapperTrace = atom<undefined | WrapperTrace>()

export const requests: Experiment = {
  autostart: false,
  collects: true,
  description:
    'Saves on this device addresses of failed and slow downloads by the Android app. For a slow one, it also asks the browser to load the same address.',
  hidden: false,
  name: 'requests',
  onStart(records) {
    return wrapperTrace.listen(value => {
      if (value) {
        records.setRecords([...records.loadRecords().slice(-199), value])
      }
    })
  },
  sending: false,
  title: 'Record Android app downloads'
}

export const oneByOne: Experiment = {
  autostart: false,
  collects: false,
  description:
    'The Android app loads feeds from LiveJournal one after another instead of six at once. If LiveJournal does not answer, the app skips its other feeds for a minute.',
  hidden: false,
  name: 'oneByOne',
  onStart() {
    return () => {}
  },
  sending: false,
  title: 'Load LiveJournal one by one'
}
