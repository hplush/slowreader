import { count, params } from '@nanostores/i18n'

import { i18n } from '../../i18n.ts'

export const filtersMessages = i18n('filters', {
  action: 'Action',
  add: 'Add filter',
  broken: 'Broken',
  delete: 'Delete',
  deleteFilter: 'Delete filter',
  dislikeDelete: count({
    many: 'Deletes {count} disliked posts',
    one: 'Deletes {count} disliked post'
  }),
  dislikeFast: count({
    many: 'Moves {count} disliked posts to Fun',
    one: 'Moves {count} disliked post to Fun'
  }),
  dislikeSlow: count({
    many: 'Moves {count} disliked posts to Useful',
    one: 'Moves {count} disliked post to Useful'
  }),
  dislikeUnknown: count({
    many: 'Can’t check {count} disliked posts',
    one: 'Can’t check {count} disliked post'
  }),
  disliked: 'Disliked',
  errorAt: params('{error}, char {position}'),
  depthError: 'More than 20 nested parentheses',
  emptyError: 'Write which posts to filter',
  emptyTextError: 'Text in quotes is empty',
  expectedError: 'Expected text in quotes or a term',
  extraParenError: 'Closing parenthesis without opening one',
  longError: 'Longer than 2,000 chars',
  nameError: 'Wrong name before :',
  numberError: 'Expected < or > and a number, like length:<500',
  operatorError: 'Write “and” or “or” between terms',
  parenError: 'Parenthesis is not closed',
  quoteError: 'Quote is not closed',
  termsError: 'More than 100 terms',
  textError: 'Put text in quotes, like "word"',
  valueError: 'Wrong value',
  errorValues: params('Wrong value, allowed: {values}'),
  fast: 'Move to Fun',
  feedFilters: count({
    many: '{count} filters',
    one: '{count} filter'
  }),
  feeds: 'Feeds with own filters',
  help: 'Help',
  globalNote:
    'Filters for all feeds. Feeds have own filters in their settings, which are asked first.',
  likeDelete: count({
    many: 'Deletes {count} liked posts',
    one: 'Deletes {count} liked post'
  }),
  likeFast: count({
    many: 'Moves {count} liked posts to Fun',
    one: 'Moves {count} liked post to Fun'
  }),
  likeSlow: count({
    many: 'Moves {count} liked posts to Useful',
    one: 'Moves {count} liked post to Useful'
  }),
  likeUnknown: count({
    many: 'Can’t check {count} liked posts',
    one: 'Can’t check {count} liked post'
  }),
  liked: 'Liked',
  moveDown: params('Move down, now {number} of {count}'),
  moved: params('Now {number} of {count}'),
  moveUp: params('Move up, now {number} of {count}'),
  openDelete: count({
    many: 'Deletes {count} opened posts',
    one: 'Deletes {count} opened post'
  }),
  openFast: count({
    many: 'Moves {count} opened posts to Fun',
    one: 'Moves {count} opened post to Fun'
  }),
  openSlow: count({
    many: 'Moves {count} opened posts to Useful',
    one: 'Moves {count} opened post to Useful'
  }),
  openUnknown: count({
    many: 'Can’t check {count} opened posts',
    one: 'Can’t check {count} opened post'
  }),
  opened: 'Opened',
  query: 'Query',
  save: 'Save',
  slow: 'Move to Useful',
  syntax: 'Query syntax',
  title: 'Filters',
  unreadDelete: count({
    many: 'Deletes {count} unread posts',
    one: 'Deletes {count} unread post'
  }),
  unreadFast: count({
    many: 'Moves {count} unread posts to Fun',
    one: 'Moves {count} unread post to Fun'
  }),
  unreadSlow: count({
    many: 'Moves {count} unread posts to Useful',
    one: 'Moves {count} unread post to Useful'
  })
})
