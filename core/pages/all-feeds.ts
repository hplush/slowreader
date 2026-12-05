import debounce from 'just-debounce-it'
import { atom, computed, effect } from 'nanostores'

import { getAccounts } from '../account.ts'
import {
  type FeedValue,
  findFeeds,
  foundFeeds,
  getFeedReadings,
  getFeedsByIds
} from '../feed.ts'
import { countFeedQueryChanges, parseFeedQuery } from '../lib/feed-query.ts'
import {
  createPagination,
  moveToPage,
  setPagination
} from '../lib/pagination.ts'
import { warnIfOpened } from '../lib/sign-out.ts'
import { getFeedStats } from '../reactions.ts'
import { navigate, router } from '../router.ts'
import { openedDatabase } from '../schema.ts'
import { createPage, routeParam } from './common.ts'

export type AllFeedsResult = 'empty' | 'list' | 'notFound'

export const allFeedsPage = createPage('allFeeds', () => {
  let $q = routeParam('allFeeds', 'q')
  let $sort = routeParam('allFeeds', 'sort')
  let $from = routeParam('allFeeds', 'from')

  let $text = atom($q.get() ?? '')
  let $loading = atom(true)
  let $ids = atom<string[]>([])
  let $all = atom(0)
  let $found = atom(0)
  let $feeds = atom<FeedValue[]>([])
  let $pages = createPagination(0)

  let writeText = debounce((text: string) => {
    navigate(route => {
      if (route.route !== 'allFeeds') return route
      return { ...route, params: { q: text, sort: route.params.sort } }
    }, true)
  }, 300)

  let unbindQ = $q.subscribe(q => {
    writeText.cancel()
    $text.set(q ?? '')
  })

  let request = 0
  function search(
    q: string | undefined,
    sort: string | undefined,
    from: string | undefined
  ): void {
    request += 1
    let current = request
    let page = Number(from ?? 0)
    findFeeds(parseFeedQuery(q ?? ''), sort, page)
      .then(result => {
        if (current !== request) return
        if (result.ids.length === 0 && page > 0) {
          navigate(route => {
            if (route.route !== 'allFeeds') return route
            return { ...route, params: { ...route.params, from: undefined } }
          }, true)
          return
        }
        $ids.set(result.ids)
        $all.set(result.all)
        $found.set(result.found)
        foundFeeds.set(result.found)
        setPagination($pages, result.pages)
        moveToPage($pages, page)
        $loading.set(false)
      })
      .catch(warnIfOpened)
  }

  let unbindSearch = effect(
    [$q, $sort, $from, openedDatabase],
    (q, sort, from, db) => {
      if (db) search(q, sort, from)
    }
  )

  let unbindRows = effect($ids, ids => {
    return getFeedsByIds(ids).subscribe(rows => {
      if (rows.status !== 'ready') return
      if (rows.value.length < ids.length) {
        // Feed was unfollowed, so counts and pages are changed too
        search($q.get(), $sort.get(), $from.get())
      } else {
        $feeds.set(ids.map(id => rows.value.find(feed => feed.id === id)!))
      }
    })
  })

  let $accounts = getAccounts()

  return {
    canReset: computed([$text, $q, $sort], (text, q, sort) => {
      return text.trim() !== '' || countFeedQueryChanges(q, sort) > 0
    }),
    changes: computed([$q, $sort], countFeedQueryChanges),
    exit() {
      writeText.cancel()
      unbindQ()
      unbindSearch()
      unbindRows()
      foundFeeds.set(undefined)
    },
    feeds: $feeds,
    found: $found,
    all: $all,
    inputText(text: string) {
      $text.set(text)
      writeText(text)
    },
    loading: $loading,
    opened: computed(router, route => {
      return route.popups.findLast(popup => popup.popup === 'feed')?.param
    }),
    pages: $pages,
    params: { from: $from, q: $q, sort: $sort },
    readings: computed([$feeds, $accounts], (feeds, accounts) => {
      return accounts.status === 'ready'
        ? getFeedReadings(feeds, accounts.value)
        : {}
    }),
    reset() {
      writeText.cancel()
      $text.set('')
      navigate(route => {
        if (route.route !== 'allFeeds') return route
        return { ...route, params: {} }
      }, true)
    },
    result: computed([$all, $found], (all, found): AllFeedsResult => {
      if (all === 0) return 'empty'
      return found === 0 ? 'notFound' : 'list'
    }),
    stats: getFeedStats($ids),
    text: $text
  }
})

export type AllFeedsPage = ReturnType<typeof allFeedsPage>
