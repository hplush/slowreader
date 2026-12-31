import { formatter, type Formatter } from '@nanostores/i18n'
import { atom } from 'nanostores'
import { deepEqual, equal, match } from 'node:assert/strict'
import { describe, test } from 'node:test'

import {
  formatDuration,
  formatActivity,
  formatFrequency,
  formatHour,
  formatPercent,
  formatPublishedAt,
  formatPublishedDay,
  formatRelativeTime,
  formatShortHour,
  formatSize,
  formatStatsCount,
  formatTime,
  formatTimeShort,
  getMediaFileName,
  humanizeUrl
} from '../format.ts'
import { commonMessages, organizeMessages } from '../messages/index.ts'

describe('format', () => {
  function createMockFormatter(): Formatter {
    return {
      number: (num, opts) => `${num} ${opts?.unit}`,
      relativeTime: (num, unit) => `${num} ${unit}`,
      time: (date, opts) => {
        let d = date instanceof Date ? date : new Date(date ?? 0)
        if (opts?.hour) return 'hour'
        if (opts?.timeStyle && !opts.dateStyle) return 'time'
        if (opts?.dateStyle && !opts.timeStyle) return 'date'
        return d.toISOString()
      }
    }
  }

  test('formats size and percent', () => {
    let format = createMockFormatter()

    equal(formatSize(format, 8192), '8 kilobyte')
    equal(formatSize(format, 5_500_000), '5.5 megabyte')

    equal(formatPercent(formatter(atom('en')).get(), 0.25), '25%')
    equal(formatPercent(formatter(atom('ru')).get(), 0.25), '25\u202F%')
  })

  test('formats duration in the biggest unit', () => {
    let format = createMockFormatter()

    equal(formatDuration(format, 45), '45 second')
    equal(formatDuration(format, 42.342), '42 second')
    equal(formatDuration(format, 59.6), '1 minute')
    equal(formatDuration(format, 59.6 * 60), '1 hour')
    equal(formatDuration(format, 23.6 * 3600), '1 day')
    equal(formatDuration(format, 1000), '17 minute')
    equal(formatDuration(format, 3 * 3600), '3 hour')
    equal(formatDuration(format, 2 * 86400), '2 day')
  })

  test('formats publish time relative only for today and yesterday', t => {
    t.mock.timers.enable({
      apis: ['Date'],
      now: new Date(2026, 10, 26, 15, 0)
    })
    let format = formatter(atom('en')).get()
    let common = commonMessages.get()
    function check(date: Date, day: string, full: string): void {
      let time = date.getTime() / 1000
      equal(formatPublishedDay(format, time), day)
      equal(formatPublishedAt(common, format, time), full)
    }

    check(new Date(2026, 10, 26, 14, 30), '30 minutes ago', '30 minutes ago')
    check(new Date(2026, 10, 26, 15, 30), 'in 30 minutes', 'in 30 minutes')
    check(new Date(2026, 10, 26, 0, 30), '14 hours ago', '14 hours ago')
    check(new Date(2026, 10, 25, 23, 10), 'yesterday', 'yesterday, 11:10 PM')
    check(new Date(2026, 10, 14, 10, 0), 'Nov 14', 'Nov 14, 10:00 AM')
    check(new Date(2025, 11, 20, 8, 0), 'Dec 20, 2025', 'Dec 20, 2025, 8:00 AM')
  })

  test('humanizes URL without protocol and www or as handle', () => {
    equal(
      humanizeUrl('https://www.example.com/feed', 'rss'),
      'example.com/feed'
    )
    equal(humanizeUrl('http://example.com/', undefined), 'example.com/')
    equal(humanizeUrl('https://wwwexample.com', 'rss'), 'wwwexample.com')
    equal(
      humanizeUrl(
        'https://bsky.app/profile/publicdomainrev.bsky.social',
        'bluesky'
      ),
      '@publicdomainrev.bsky.social'
    )
    equal(humanizeUrl('https://bsky.app/', 'bluesky'), 'bsky.app/')
    equal(
      humanizeUrl('https://chaos.social/@jane', 'mastodon'),
      '@jane@chaos.social'
    )
    equal(humanizeUrl('https://t.me/durov', 'telegram'), '@durov')
    equal(humanizeUrl('https://t.me/s/durov', 'telegram'), '@durov')
    equal(humanizeUrl('https://t.me/c/1234', 'telegram'), 't.me/c/1234')
    equal(humanizeUrl('https://t.me/+AbCd', 'telegram'), 't.me/+AbCd')
    equal(humanizeUrl('https://t.me/durov/5', 'telegram'), 't.me/durov/5')
    equal(humanizeUrl('https://medium.com/@jane', 'rss'), 'medium.com/@jane')
    equal(
      humanizeUrl('https://medium.com/@jane', undefined),
      'medium.com/@jane'
    )
  })

  test('formats relative time in the biggest unit', () => {
    let format = createMockFormatter()
    let now = Date.now() / 1000

    equal(formatRelativeTime(format, now - 5 * 60), '-5 minute')
    equal(formatRelativeTime(format, now - 3 * 3600), '-3 hour')
    equal(formatRelativeTime(format, now - 2 * 86400), '-2 day')
    equal(formatRelativeTime(format, now - 60 * 86400), '-2 month')
    equal(formatRelativeTime(format, now - 800 * 86400), '-2 year')
    equal(formatRelativeTime(format, now + 5 * 60), '5 minute')
    equal(formatRelativeTime(format, now + 3 * 3600), '3 hour')
    equal(formatRelativeTime(format, now + 29 * 86400), '29 day')
    equal(formatRelativeTime(format, now + 60 * 86400), '2 month')
  })

  test('formats short time as time for today and as date before', () => {
    let format = createMockFormatter()
    let yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)

    equal(formatTimeShort(format, new Date()), 'time')
    equal(formatTimeShort(format, yesterday), 'date')
  })

  test('formats hour as short time', () => {
    let format = createMockFormatter()
    equal(formatHour(format, 23), 'time')
  })

  test('formats hour without minutes', () => {
    let format = createMockFormatter()
    equal(formatShortHour(format, Date.now()), 'hour')
  })

  test('formats timestamp as short time', () => {
    let format = createMockFormatter()
    equal(formatTime(format, Date.now()), 'time')
  })

  test('formats frequency and stats shortly', () => {
    let t = organizeMessages.get()
    equal(formatFrequency(t, 10), '10 new\u00A0per\u00A0day')
    equal(formatFrequency(t, 1), '1 new\u00A0per\u00A0day')
    equal(formatFrequency(t, 0.2), '1 new\u00A0per\u00A0week')
    equal(formatFrequency(t, 0.04), '1 new\u00A0per\u00A0month')
    equal(formatFrequency(t, 0.02), '7 new\u00A0per\u00A0year')
    equal(formatFrequency(t, 0.0009), '1 new\u00A0per\u00A0year')

    let format = formatter(atom('en')).get()
    equal(formatStatsCount(t, format, 999), '999')
    equal(formatStatsCount(t, format, 1234), '1.2K')
    equal(formatStatsCount(t, format, 12_345), '12K')
  })
  test('formats posts activity', () => {
    let t = organizeMessages.get()
    let format = createMockFormatter()
    deepEqual(formatActivity(t, format, { frequency: 1, dead: false }), {
      hint: '1 new\u00A0per\u00A0day',
      silence: undefined,
      warning: undefined
    })
    deepEqual(formatActivity(t, format, { frequency: 11, dead: false }), {
      hint: '11 new\u00A0per\u00A0day',
      silence: undefined,
      warning: t.tooFrequent
    })
    deepEqual(
      formatActivity(t, format, {
        lastPostAt: Date.now() / 1000 - 200 * 86400,
        dead: true,
        silence: 'halfYear'
      }),
      { hint: 'Last post -7 month', silence: 'halfYear', warning: undefined }
    )
    deepEqual(
      formatActivity(t, format, {
        lastPostAt: Date.now() / 1000 - 400 * 86400,
        dead: true,
        silence: 'year'
      }),
      { hint: 'Last post -1 year', silence: 'year', warning: t.abandoned }
    )
    deepEqual(
      formatActivity(t, format, {
        lastPostAt: Date.now() / 1000 - 800 * 86400,
        dead: true,
        silence: 'twoYears'
      }),
      { hint: 'Last post -2 year', silence: 'twoYears', warning: t.abandoned }
    )
  })

  test('names media files by post date', () => {
    let published = new Date(2026, 10, 26, 15, 7, 8).getTime() / 1000
    match(getMediaFileName(published), /^2026-11-26-\d+$/)
    match(getMediaFileName(null), /^\d+$/)
  })
})
