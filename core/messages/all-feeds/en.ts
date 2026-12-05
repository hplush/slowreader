import { count, params } from '@nanostores/i18n'

import { i18n } from '../../i18n.ts'

export const allFeedsMessages = i18n('allFeeds', {
  account: 'Account',
  any: 'Any',
  category: 'Category',
  days: count({
    many: '{count} days',
    one: '{count} day'
  }),
  disliked: 'Disliked',
  found: count({
    many: '{count} feeds found',
    one: '{count} feed found'
  }),
  foundOf: params('{found} of {all} feeds'),
  lastNewer: 'Last post newer than',
  lastOlder: 'Last post older than',
  lessThanPercent: params('less than {count}%'),
  liked: 'Liked+opened',
  month: 'Month',
  moreThan: params('more than {count}'),
  moreThanPercent: params('more than {count}%'),
  notFound: 'No feeds match the search',
  search: 'Search by title or URL',
  resetFilters: 'Reset filters',
  seen: 'Seen posts in 90 days',
  showAllFeeds: 'Show all feeds',
  showFeeds: count({
    many: 'Show {count} feeds',
    one: 'Show {count} feed'
  }),
  sixMonths: '6 months',
  sort: 'Sort',
  sortAndFilter: 'Sort & Filter',
  sortAndFilterChanged: params('Sort & Filter: {count}'),
  sortDislikedLeast: 'Least disliked',
  sortDislikedMost: 'Most disliked',
  sortFrequencyFewest: 'Fewest posts per day',
  sortFrequencyMost: 'Most posts per day',
  sortLastNewest: 'Newest last post',
  sortLastOldest: 'Oldest last post',
  sortLikedLeast: 'Least liked+opened',
  sortLikedMost: 'Most liked+opened',
  sortSeenLeast: 'Least seen',
  sortSeenMost: 'Most seen',
  sortTitle: 'Title A–Z',
  sortTitleReversed: 'Title Z–A',
  source: 'Source',
  title: 'All feeds',
  total: count({
    many: '{count} feeds',
    one: '{count} feed'
  }),
  twoYears: '2 years',
  webFeed: 'Web feed',
  week: 'Week',
  year: 'Year'
})
