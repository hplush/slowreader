import { deepEqual, equal } from 'node:assert/strict'
import { describe, test } from 'node:test'

import {
  countFeedQueryChanges,
  getFeedQueryValue,
  parseFeedQuery,
  parseFeedSort,
  removeFeedQueryFilters,
  setFeedQueryValue
} from '../../index.ts'

describe('feed query', () => {
  test('parses examples', () => {
    deepEqual(parseFeedQuery('habr'), { filters: {}, text: ['habr'] })
    deepEqual(parseFeedQuery('https://example.com/feed.xml'), {
      filters: {},
      text: ['https://example.com/feed.xml']
    })
    deepEqual(parseFeedQuery('"smashing magazine" via:rss reading:useful'), {
      filters: { reading: 'useful', via: 'rss' },
      text: ['smashing magazine']
    })
    deepEqual(parseFeedQuery('category:V1StGX liked:<10 seen:>20'), {
      filters: { 'category': 'V1StGX', 'liked<': 10, 'seen>': 20 },
      text: []
    })
    deepEqual(parseFeedQuery('account:hR8kQ2pL last:>180 last:<730'), {
      filters: { 'account': 'hR8kQ2pL', 'last<': 730, 'last>': 180 },
      text: []
    })
    deepEqual(parseFeedQuery('  '), { filters: {}, text: [] })
  })

  test('keeps unknown names and wrong values as text', () => {
    deepEqual(
      parseFeedQuery(
        'C++: via:foo liked:many seen:10 format:xml category:a.b https://a.b'
      ),
      {
        filters: {},
        text: [
          'C++:',
          'via:foo',
          'liked:many',
          'seen:10',
          'format:xml',
          'category:a.b',
          'https://a.b'
        ]
      }
    )
  })

  test('ignores case of names and values', () => {
    deepEqual(
      parseFeedQuery('VIA:Mastodon Format:JSONFeed Reading:FUN Liked:>5'),
      {
        filters: {
          'format': 'jsonfeed',
          'liked>': 5,
          'reading': 'fun',
          'via': 'mastodon'
        },
        text: []
      }
    )
    deepEqual(parseFeedQuery('category:AbC'), {
      filters: { category: 'AbC' },
      text: []
    })
  })

  test('supports quotes and escapes', () => {
    deepEqual(parseFeedQuery('"a \\"b\\" \\\\c" "via:rss" "" x"y z"'), {
      filters: {},
      text: ['a "b" \\c', 'via:rss', 'xy z']
    })
    deepEqual(parseFeedQuery('"not closed'), {
      filters: {},
      text: ['not closed']
    })
  })

  test('uses the last word of a filter', () => {
    deepEqual(parseFeedQuery('via:rss via:telegram liked:<5 liked:<7'), {
      filters: { 'liked<': 7, 'via': 'telegram' },
      text: []
    })
    equal(getFeedQueryValue('liked:<10 liked:<20', 'liked<'), 20)
    equal(getFeedQueryValue('liked:<10', 'liked>'), undefined)
    equal(getFeedQueryValue('category:general', 'category'), 'general')
  })

  test('changes the value and keeps other words', () => {
    equal(
      setFeedQueryValue('seen:>5 "a  b"  C++: seen:<100', 'seen>', 20),
      '"a  b" C++: seen:<100 seen:>20'
    )
    equal(
      setFeedQueryValue('via:rss x VIA:telegram', 'via', 'mastodon'),
      'x via:mastodon'
    )
    equal(setFeedQueryValue('x liked:<10', 'liked<', undefined), 'x')
    equal(setFeedQueryValue('', 'category', 'abc'), 'category:abc')
    equal(setFeedQueryValue('"via:rss"', 'via', undefined), '"via:rss"')
  })

  test('removes filters', () => {
    equal(
      removeFeedQueryFilters('a via:rss "b c" liked:<5 via:foo'),
      'a "b c" via:foo'
    )
  })

  test('counts changes', () => {
    equal(countFeedQueryChanges(undefined, undefined), 0)
    equal(countFeedQueryChanges('habr via:foo', 'title'), 0)
    equal(countFeedQueryChanges('via:rss via:telegram', 'unknown'), 1)
    equal(countFeedQueryChanges('seen:<1 seen:>2', '-title'), 3)
  })

  test('parses sort', () => {
    deepEqual(parseFeedSort(undefined), { by: 'title', reversed: false })
    deepEqual(parseFeedSort('-liked'), { by: 'liked', reversed: true })
    deepEqual(parseFeedSort('last'), { by: 'last', reversed: false })
    deepEqual(parseFeedSort('-foo'), { by: 'title', reversed: false })
  })
})
