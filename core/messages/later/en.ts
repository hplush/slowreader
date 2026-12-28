import { params } from '@nanostores/i18n'

import { i18n } from '../../i18n.ts'

export const laterMessages = i18n('later', {
  add: 'Add',
  addTitle: 'Add to Read later',
  already: 'This post is already in Read later',
  delete: 'Delete from Read later',
  empty: 'Press “Read later” on a post or add a link to read it later',
  moved: params('Moved to {section}'),
  noClipboard: 'No access to the clipboard',
  notUrl: 'It is not a link to a web page',
  paste: 'Paste',
  removed: 'Removed from Read later',
  save: 'Read later',
  saved: 'Saved to Read later',
  submit: 'Add',
  title: 'Read later',
  undo: 'Undo',
  url: 'Link to the post'
})
