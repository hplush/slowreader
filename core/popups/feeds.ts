import debounce from 'just-debounce-it'
import {
  atom,
  computed,
  type ReadableAtom,
  type WritableAtom
} from 'nanostores'

import { getAccounts } from '../account.ts'
import { getCategories } from '../category.ts'
import { NotFoundError } from '../errors.ts'
import { foundFeeds, resetFeedsFilters } from '../feed.ts'
import {
  countFeedQueryChanges,
  type FeedQueryKey,
  type FeedQueryValues,
  getFeedQueryValue,
  parseFeedSort,
  setFeedQueryValue
} from '../lib/feed-query.ts'
import { viewOf, waitSql } from '../lib/stores.ts'
import {
  addMessages,
  commonMessages,
  organizeMessages,
  allFeedsMessages as t
} from '../messages/index.ts'
import { navigate, router, type Routes } from '../router.ts'
import { type CreatedLoadedPopup, definePopup } from './common.ts'

type Options = [string, string][]

type SliderKey = 'disliked>' | 'liked<' | 'seen>'

const SEEN_STEPS = [undefined, 0, 5, 10, 20, 50, 100, 200, 500, 1000]

function nearestStep(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value / 5) * 5))
}

/**
 * A value typed by hand, which the control has no option for, is added
 * as an option, so the control never shows “Any” while the list
 * is filtered by it.
 */
function withValue(options: Options, value: string, label: string): Options {
  return options.some(([key]) => key === value)
    ? options
    : [...options, [value, label]]
}

export const feeds = definePopup('feeds', async () => {
  let start = router.get()
  if (start.route !== 'allFeeds') throw new NotFoundError()

  let [$categories, $accounts] = await Promise.all([
    waitSql(getCategories()),
    waitSql(getAccounts())
  ])

  let last: Routes['allFeeds'] = start.params
  let $params = computed(router, route => {
    if (route.route === 'allFeeds') last = route.params
    return last
  })
  let $q = computed($params, params => params.q ?? '')

  function write(params: Routes['allFeeds']): void {
    navigate(route => {
      if (route.route !== 'allFeeds') return route
      return { ...route, params: { q: params.q, sort: params.sort } }
    }, true)
  }

  function writeQuery(q: string): void {
    write({ ...$params.get(), q })
  }

  function setValue<Key extends FeedQueryKey>(
    key: Key,
    value: FeedQueryValues[Key] | undefined
  ): void {
    writeQuery(setFeedQueryValue($q.get(), key, value))
  }

  function lastOptions(key: 'last<' | 'last>'): ReadableAtom<Options> {
    return computed([$q, t], (q, messages) => {
      let value = getFeedQueryValue(q, key)
      let options: Options = [
        ['', messages.any],
        ['7', messages.week],
        ['30', messages.month],
        ['180', messages.sixMonths],
        ['365', messages.year],
        ['730', messages.twoYears]
      ]
      return value === undefined
        ? options
        : withValue(options, String(value), messages.days(value))
    })
  }

  function lastView(key: 'last<' | 'last>'): WritableAtom<string> {
    return viewOf(
      $q,
      q => String(getFeedQueryValue(q, key) ?? ''),
      value => {
        setValue(key, value ? Number(value) : undefined)
      }
    )
  }

  let cancels: (() => void)[] = []
  let moves: WritableAtom<number | undefined>[] = []

  /**
   * Every step of the slider would start a search, so the slider shows
   * the moved position at once and writes it to the query later.
   */
  function sliderOf(
    key: SliderKey,
    toPosition: (value: number | undefined) => number,
    toValue: (position: number) => number | undefined,
    toOutput: (value: number, messages: ReturnType<typeof t.get>) => string
  ): {
    output: ReadableAtom<string>
    position: WritableAtom<number>
  } {
    let $moved = atom<number | undefined>()
    moves.push($moved)
    let save = debounce((position: number) => {
      setValue(key, toValue(position))
      $moved.set(undefined)
    }, 300)
    cancels.push(save.cancel)
    let $value = computed([$q, $moved], (q, moved) => ({
      moved,
      value: getFeedQueryValue(q, key)
    }))
    return {
      output: computed([$value, t], ({ moved, value }, messages) => {
        let shown = moved === undefined ? value : toValue(moved)
        return shown === undefined ? messages.any : toOutput(shown, messages)
      }),
      position: viewOf(
        $value,
        ({ moved, value }) => moved ?? toPosition(value),
        position => {
          $moved.set(position)
          save(position)
        }
      )
    }
  }

  let liked = sliderOf(
    'liked<',
    value => (value === undefined ? 100 : nearestStep(value, 5, 100)),
    position => (position === 100 ? undefined : position),
    (value, messages) => messages.lessThanPercent({ count: value })
  )

  let disliked = sliderOf(
    'disliked>',
    value => (value === undefined ? 0 : nearestStep(value, 0, 95)),
    position => (position === 0 ? undefined : position),
    (value, messages) => messages.moreThanPercent({ count: value })
  )

  let seen = sliderOf(
    'seen>',
    value => {
      if (value === undefined) return 0
      let nearest = 1
      for (let i = 2; i < SEEN_STEPS.length; i++) {
        if (
          Math.abs(SEEN_STEPS[i]! - value) <
          Math.abs(SEEN_STEPS[nearest]! - value)
        ) {
          nearest = i
        }
      }
      return nearest
    },
    position => SEEN_STEPS[position],
    (value, messages) => messages.moreThan({ count: value })
  )

  return {
    account: viewOf(
      $q,
      q => getFeedQueryValue(q, 'account') ?? '',
      value => {
        setValue('account', value || undefined)
      }
    ),
    accounts: computed([$q, $accounts, t], (q, accounts, messages) => {
      let options: Options = [
        ['', messages.any],
        ...accounts.value.map((i): [string, string] => [i.id, i.handle])
      ]
      let value = getFeedQueryValue(q, 'account')
      return value ? withValue(options, value, value) : options
    }),
    categories: computed(
      [$q, $categories, t, commonMessages],
      (q, categories, messages, common) => {
        let options: Options = [
          ['', messages.any],
          ['general', common.generalCategory],
          ...categories.value.map((i): [string, string] => [i.id, i.title])
        ]
        let value = getFeedQueryValue(q, 'category')
        return value ? withValue(options, value, value) : options
      }
    ),
    category: viewOf(
      $q,
      q => getFeedQueryValue(q, 'category') ?? '',
      value => {
        setValue('category', value || undefined)
      }
    ),
    changes: computed($params, params => {
      return countFeedQueryChanges(params.q, params.sort)
    }),
    destroy() {
      for (let cancel of cancels) cancel()
    },
    disliked: disliked.position,
    dislikedOutput: disliked.output,
    found: foundFeeds,
    lastNewer: lastView('last<'),
    lastNewerOptions: lastOptions('last<'),
    lastOlder: lastView('last>'),
    lastOlderOptions: lastOptions('last>'),
    liked: liked.position,
    likedOutput: liked.output,
    reading: viewOf(
      $q,
      (q): '' | FeedQueryValues['reading'] => {
        return getFeedQueryValue(q, 'reading') ?? ''
      },
      value => {
        setValue('reading', value || undefined)
      }
    ),
    readings: computed(
      [t, organizeMessages],
      (messages, organize): ['' | FeedQueryValues['reading'], string][] => [
        ['', messages.any],
        ['useful', organize.slow],
        ['fun', organize.fast]
      ]
    ),
    reset() {
      for (let cancel of cancels) cancel()
      for (let moved of moves) moved.set(undefined)
      resetFeedsFilters()
    },
    seen: seen.position,
    seenOutput: seen.output,
    sort: viewOf(
      $params,
      params => {
        let { by, reversed } = parseFeedSort(params.sort)
        return reversed ? `-${by}` : by
      },
      value => {
        write({ ...$params.get(), sort: value === 'title' ? undefined : value })
      }
    ),
    sorts: computed(t, (messages): Options => [
      ['title', messages.sortTitle],
      ['-title', messages.sortTitleReversed],
      ['liked', messages.sortLikedMost],
      ['-liked', messages.sortLikedLeast],
      ['disliked', messages.sortDislikedMost],
      ['-disliked', messages.sortDislikedLeast],
      ['seen', messages.sortSeenMost],
      ['-seen', messages.sortSeenLeast],
      ['frequency', messages.sortFrequencyMost],
      ['-frequency', messages.sortFrequencyFewest],
      ['last', messages.sortLastNewest],
      ['-last', messages.sortLastOldest]
    ]),
    source: viewOf(
      $q,
      q => {
        let via = getFeedQueryValue(q, 'via')
        let format = getFeedQueryValue(q, 'format')
        return [via && `via:${via}`, format && `format:${format}`]
          .filter(Boolean)
          .join(' ')
      },
      value => {
        let q = setFeedQueryValue($q.get(), 'via', undefined)
        q = setFeedQueryValue(q, 'format', undefined)
        writeQuery([q, value].filter(Boolean).join(' '))
      }
    ),
    sources: computed([$q, t, addMessages], (q, messages, add) => {
      let via = getFeedQueryValue(q, 'via')
      let format = getFeedQueryValue(q, 'format')
      let options: Options = [
        ['', messages.any],
        ['via:rss', messages.webFeed],
        ['format:rss', add.rssLoader],
        ['format:atom', add.atomLoader],
        ['format:rss1', add.rss1Loader],
        ['format:jsonfeed', add.jsonFeedLoader],
        ['via:mastodon', add.mastodonLoader],
        ['via:bluesky', add.blueskyLoader],
        ['via:telegram', add.telegramLoader]
      ]
      if (via && format) {
        let both = `via:${via} format:${format}`
        return withValue(options, both, both)
      }
      return options
    })
  }
})

export type FeedsPopup = CreatedLoadedPopup<typeof feeds>
