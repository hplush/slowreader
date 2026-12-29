import { params } from '@nanostores/i18n'

import { i18n } from '../../i18n.ts'

export const demoMessages = i18n('demo', {
  appOpen: 'Slow Reader is open in another tab. Close it and reload.',
  copying: 'Copy demo DB',
  differentBuilds: 'Demo files are from different builds. Reload the page.',
  failed: params('Failed to copy the demo: {error}'),
  hasData: 'Slow Reader has data here. Delete it in Storage settings.'
})
