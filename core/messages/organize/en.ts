import { count, params } from '@nanostores/i18n'

import { i18n } from '../../i18n.ts'

export const organizeMessages = i18n('organize', {
  abandoned: 'Feed seems abandoned',
  account: params('{service} account'),
  accountReading: 'Account',
  addCategory: 'Add category',
  addShort: 'Add',
  anonymous: 'Anonymous',
  categoriesTitle: 'Categories',
  deleteCategory: 'Delete category',
  deleteCategoryConform:
    'All feeds in this category will be moved to General. Are you sure you want to continue?',
  deleteConform:
    'This will permanently delete the feed, including its statistics and posts. Are you sure?',
  dislikedPosts: 'Disliked',
  extract: 'Download full posts',
  extractBlocked:
    'The site asks robots in robots.txt not to download its pages',
  extractChecking: 'Checking site rules for robots…',
  extractDonate:
    'Many authors dislike it, especially if ads pay for their work. Consider supporting them directly.',
  extractDownloading: 'Downloading unread posts…',
  extractNoArticle: 'The post’s page has no article',
  extractStopped:
    'Full posts turned off: the site now forbids robots in robots.txt',
  editCategory: 'Edit category',
  deleteFinalConform:
    'This will delete the feed and leave the private channel. You can return only by an invite. Are you sure?',
  fast: 'Fun',
  perDay: params('{count} new per day'),
  perMonth: params('{count} new per month'),
  perWeek: params('{count} new per week'),
  perYear: params('{count} new per year'),
  feedsCount: count({
    many: '{count} feeds',
    one: '{count} feed'
  }),
  feedsTitle: 'Feeds',
  lastPost: params('Last post {time}'),
  likedPosts: 'Liked',
  follow: 'Follow',
  morePosts: 'More posts',
  noDislikedPosts: 'No dislikes',
  noLikedPosts: 'No likes',
  noOpenedPosts:
    'Open a post, share it, or click a link in it, and it will be here for 90 days',
  openedPosts: 'Opened',
  openWebsite: 'Open website',
  postsList: 'Posts list',
  resetStats: 'Reset stats',
  resetStatsConfirm:
    'This will delete the feed’s statistics, likes, and dislikes. Are you sure?',
  sameAsAccount: 'Same as account',
  settings: 'Settings',
  showFeeds: 'Show feeds',
  slow: 'Useful',
  stats: 'Last 90 days',
  statsDisliked: params('{count} disliked'),
  statsDislikedShare: params('{share} disliked'),
  statsLiked: params('{count} liked'),
  statsLikedOrOpened: params('{share} liked or opened'),
  statsOpened: params('{count} opened'),
  statsOther: params('{count} only seen'),
  statsSeen: count({
    many: '{count} posts seen',
    one: '{count} post seen'
  }),
  statsThousands: params('{count}K'),
  syncingFollows: 'Loading your follows…',
  title: 'Feed name',
  tooFrequent: 'Feed posts too often',
  type: 'Feed type',
  unfollow: 'Unfollow',
  view: 'Feed view',
  viewFeed: 'Cards',
  viewList: 'Titles'
})
