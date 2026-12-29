import { params } from '@nanostores/i18n'

import { i18n } from '../../i18n.ts'

export const addMessages = i18n('add', {
  atomLoader: 'Atom',
  blueskyLoader: 'Bluesky',
  coachLoader: 'Slow Reader',
  invalidUrl: 'There seems to be a mistake in the URL. Please check it.',
  jsonFeedLoader: 'JSON Feed',
  mastodonLoader: 'Mastodon',
  needAccount: params(
    'Slow Reader supports {service}, but needs your account to read it.\n\n[Add {service} account] and open this link again.'
  ),
  noResults:
    'No feeds were found on this website.\n\n' +
    'Please check the URL or [open an issue] if it looks correct.',
  releasesLoader: 'Releases',
  releasesTitle: 'Slow Reader releases',
  rss1Loader: 'RSS 1.0',
  rssLoader: 'RSS',
  importGuide: 'Or bring everything you already follow:',
  searchGuide:
    'Enter a website, Telegram channel, Mastodon or Bluesky profile.',
  telegramLoader: 'Telegram',
  title: 'Add',
  unknownHandle: 'This user was not found on supported social networks.',
  unloadable: 'Can’t open this website',
  urlLabel: 'Web page URL or social media handle'
})
