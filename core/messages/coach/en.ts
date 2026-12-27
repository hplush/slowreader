import { params } from '@nanostores/i18n'

import { i18n } from '../../i18n.ts'

export const coachMessages = i18n('coach', {
  deadFeedsMore: '{count} more on the {page} page',
  deadFeedsText: 'These feeds are broken or silent for a long time.',
  deadFeedsTitle: params('Broken and silent feeds on {date}'),
  filterAdded: 'Filter added',
  focusLockNote:
    'To lock Fun in Work or Sleep Focus too, open iOS Settings → Focus, ' +
    'select a Focus, add Slow Reader to its filters, and turn on Lock Fun.',
  from: 'From',
  kept: 'Kept',
  messages: 'Messages',
  moved: 'Moved',
  nightLock: 'Lock Fun at night',
  nightLockNote:
    'Keeps late-night Fun scrolling from eating your sleep. ' +
    'Solve a math task if you need to open Fun.',
  localDataText:
    'Your feeds and reading history are stored only on this device ' +
    'and will be lost with it. A cloud account keeps a copy and lets you ' +
    'read on your phone and computer at the same time. Or set a monthly ' +
    'reminder to export the app state.',
  localDataTitle: 'Back up your app state',
  locked: params('Fun feed is locked until {time}'),
  lockedBySystem: 'Fun feed is locked by system Focus',
  pageTitle: 'Coach',
  remindUseful: 'Remind about Useful',
  remindUsefulNote:
    'Helps you not get stuck in Fun when you have time for long Useful posts.',
  showBalance: 'Show balance',
  showBalanceNote: 'Smile near Useful and Fun menu',
  settingsLocked: params('Solve a task to change settings until {time}'),
  suggestionsText:
    'By your likes, dislikes, opened posts, and reading time, ' +
    'the {page} page suggests these changes:',
  suggestionsTitle: params('Suggested changes to your feeds on {date}'),
  themeWarmth: 'Theme warmth',
  themeWarmthAuto: 'Auto',
  themeWarmthNeutral: 'Neutral',
  themeWarmthNote:
    'Warm colors feel cozy and keep you reading. ' +
    'Auto keeps warmth for Useful, so Fun is easier to leave.',
  themeWarmthWarm: 'Warm',
  to: 'To',
  unfollowed: 'Unfollowed',
  unlock: 'Unlock',
  usageCategories: 'Reading time by category',
  usageCategoryPart: params('{type}, {duration}'),
  usageDayAgo: '24h ago',
  usageDisabled: 'Reading statistics are turned off.',
  usageEmpty:
    'You haven’t read anything in the last 7 days. ' +
    'Once you start, you’ll see how much time you spend on each category.',
  usageNow: 'now',
  usagePerDay: params('{minutes} min/day'),
  usagePart: params('{type}, {duration}, {from}–{to}'),
  usagePartAt: params('{type}, {duration}, {time}'),
  usageSessions: '24h sessions',
  usageShort: 'Stats',
  usageNote:
    'When you see how you spend your reading time, it is easier to change your habits.',
  usageTitle: 'Reading statistics',
  usageWeek: 'Last 7 days',
  usageTurnOn: 'Turn on in Coach',
  wrong: 'Wrong answer. Try another task.'
})
