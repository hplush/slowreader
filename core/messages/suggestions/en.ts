import { i18n } from '../../i18n.ts'

export const suggestionsMessages = i18n('suggestions', {
  allFeeds: 'All feeds',
  description:
    'We recommend changes by your {likes}, {dislikes}, opened posts, ' +
    'and reading time. React more for better advice.',
  dislikes: 'dislikes',
  empty: 'No suggestions yet',
  filter: 'Add a filter',
  filterNote: 'We recommend adding a filter',
  filterWhy: 'You like some of their posts and dislike others.',
  keep: 'Keep as is',
  likes: 'likes',
  move: 'Move',
  statsOff:
    'Turn on reading statistics for better suggestions. ' +
    'They are private: only your devices can read them.',
  title: 'Suggestions',
  toFun: 'Move to Fun',
  toFunNote: 'We recommend moving it to Fun',
  toFunWhy: 'Other feeds need your Useful time more.',
  toUseful: 'Move to Useful',
  toUsefulNote: 'We recommend moving it to Useful',
  toUsefulWhy: 'You like them more than other feeds and have time for them.',
  unfollow: 'Unfollow',
  unfollowNote: 'We recommend unfollowing it',
  unfollowWhy:
    'You dislike them, or have no time for them while other feeds are better.'
})
