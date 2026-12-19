import { params } from '@nanostores/i18n'

import { i18n } from '../../i18n.ts'

export const welcomeMessages = i18n('welcome', {
  addDesc: 'Leave the demo mode to add your own feeds.',
  clean: 'Delete the demo feeds',
  cloudDesc:
    'Choose what to do with the demo feeds before you create an account.',
  deleting: 'Deleting the demo feeds',
  demoTitle: 'You are in the demo mode',
  drop: 'Clean demo',
  emptyAdd: 'Add feeds',
  emptyImport: 'Import RSS feeds',
  emptyText: 'You haven’t subscribed to any feed yet',
  explore: 'Press **Mark read** at the end of demo feeds',
  extension: 'Install the browser extension',
  fastDesc:
    'Light posts to read quickly.\n\n**Fine to miss**: short videos, jokes, noisy news, guilty pleasures.',
  fastCategoryEmpty: 'You read all Fun posts of this category',
  fastEmpty: 'You read all Fun posts',
  fastFeeds: 'Fun feeds',
  import: 'Add social feeds or/and import RSS',
  install: 'Install',
  installApp: 'Install the app',
  installSteps:
    '[Install] via **…** → **Share** → **Add to Home Screen**, or create a cloud account',
  signUp: 'Sign up for cloud',
  installWarning: 'Safari deletes your feeds after 7 days without visits',
  keep: 'Keep as mine',
  openImport: 'Import RSS',
  openSlow: 'Read Useful posts',
  openWelcome: 'Back to welcome',
  pageTitle: 'Welcome',
  read: 'Start reading',
  refresh: 'Download new posts',
  reset: params('To start over, delete data in [{storage}]'),
  slowDesc:
    'Deep, long posts to read slowly and mindfully.\n\n**Knowledge over emotion**, **quality over quantity**: experts’ blogs, newsletters, book summaries, detailed threads.',
  slowEmpty: 'You read all Useful posts',
  slowFeeds: 'Useful feeds',
  storageDesc: 'Choose what to do with the demo feeds:',
  title: 'Get the most out of our app'
})
