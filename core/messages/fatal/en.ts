import { i18n } from '../../i18n.ts'

export const fatalMessages = i18n('fatal', {
  brokenDatabaseDescription:
    'The app tried to download the data again, but the local database ' +
    'is still broken. Deleting the local data is the last thing, ' +
    'which can help.',
  brokenDatabaseText: 'Local database is broken',
  brokenDatabaseTitle: 'Broken DB',
  cleanButton: 'Delete local data',
  crashDescription:
    'Reload the app. If it happens again, contact the developers.',
  crashText: 'The app crashed',
  crashTitle: 'Crash',
  downloadButton: 'Download data from the cloud',
  error: 'Send this error to the developers',
  home: 'Home',
  lostWrapperDescription: 'Open it again to continue from the same page.',
  lostWrapperText: 'Android stopped the app',
  lostWrapperTitle: 'Stopped',
  noDbDescription:
    'This browser doesn’t allow Slow Reader to use local database.',
  noDbText: 'Your feeds can not be saved',
  noDbTitle: 'No DB',
  notFoundText: 'Page not found',
  notFoundTitle: '404',
  outdatedText: 'Your client is too old',
  outdatedTitle: 'Outdated',
  outdatedWrapperText: 'Your Android app is too old',
  outdatedWrapperTitle: 'Outdated',
  rejectedText: 'Cloud communication error',
  rejectedTitle: 'Rejected',
  newVersionButton: 'Update to new version',
  reloadButton: 'Reload the app',
  reopenButton: 'Open again',
  reportButton: 'Report an issue',
  updateButton: 'Update client now'
})
