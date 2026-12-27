import { params } from '@nanostores/i18n'

import { i18n } from '../../i18n.ts'

export const postsMessages = i18n('posts', {
  autoplayAlways: 'Always',
  autoplayFree: 'Wi-Fi',
  autoplayNever: 'Never',
  autoplaySaveData: 'Save Data mode is on. Videos do not autoplay.',
  autoplayVideos: 'Autoplay videos without sound',
  autoplayVideosNote: 'Starts when you scroll to the video',
  inAppBrowser: 'Use in-app browser',
  inAppBrowserLimit: 'For post links',
  markReadOn: 'Mark as read on',
  markReadOnNone: 'None',
  markReadOnOpen: 'Open',
  newFeedPosts: 'Add latest posts of new feeds',
  newFeedPostsNote: 'Last 10 posts when you follow',
  openLinksInApp: params('Open {service} links in app'),
  openLinksInAppNote: params('Needs the {service} app on this device'),
  openWarnings: 'Open content warnings',
  openWarningsNote: 'Spoilers in the text open too',
  pageTitle: 'Posts',
  removeTrackers: 'Remove trackers from posts',
  removeTrackersNote: 'Invisible read-tracking images',
  showReadFeeds: 'Show read feeds and categories',
  showReadFeedsNote: 'Feeds where you read all posts',
  showSensitiveMedia: 'Show sensitive media without blur',
  showSensitiveMediaIos: 'Can be changed only in the web client',
  showSensitiveMediaNote: 'Nudity, violence, or spoilers'
})
