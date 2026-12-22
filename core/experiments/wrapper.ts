import { wrapperFailure } from '../request.ts'
import type { Experiment } from './common.ts'

export const wrapper: Experiment = {
  autostart: false,
  collects: true,
  description:
    'Saves on this device when and why Android stopped the Slow Reader app.',
  hidden: false,
  name: 'wrapper',
  onStart(records) {
    return wrapperFailure.listen(value => {
      if (value) records.addRecord(value)
    })
  },
  sending: false,
  title: 'Record Android app stops'
}
