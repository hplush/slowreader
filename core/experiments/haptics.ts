import { atom, computed } from 'nanostores'

import type { Experiment } from './common.ts'

export type ReadHaptic =
  | 'hapticClick'
  | 'hapticDouble'
  | 'hapticSoftClick'
  | 'hapticStamp'

let enabled = atom<ReadHaptic[]>([])

export const readHaptic = computed(enabled, list => list.at(-1))

function defineHaptic(
  name: ReadHaptic,
  title: string,
  feeling: string
): Experiment {
  return {
    autostart: false,
    collects: false,
    description: `Mark as read in the Android app feels like ${feeling}. Turn on only one vibration experiment.`,
    hidden: false,
    name,
    onStart() {
      enabled.set([...enabled.get(), name])
      return () => {
        enabled.set(enabled.get().filter(i => i !== name))
      }
    },
    sending: false,
    title: `Vibration: ${title}`
  }
}

export const haptics: Experiment[] = [
  defineHaptic('hapticClick', 'Click', 'a hard click'),
  defineHaptic('hapticSoftClick', 'Softer click', 'a softer click'),
  defineHaptic('hapticStamp', 'Stamp', 'a hit with a heavy tail'),
  defineHaptic('hapticDouble', 'Double', 'two hits, light and then strong')
]
