import { atom, computed, effect } from 'nanostores'

import { getAccounts } from '../account.ts'
import { getCategoryOptions } from '../category.ts'
import { type FeedValue, getFeedReadings, getFeedsByIds } from '../feed.ts'
import { warnIfOpened } from '../lib/sign-out.ts'
import { suggestionsMessages } from '../messages/index.ts'
import { getFeedStats } from '../reactions.ts'
import { navigate, router, stringifyPopups } from '../router.ts'
import { openedDatabase } from '../schema.ts'
import {
  findSuggestions,
  type Suggestion,
  type SuggestionAction,
  suggested
} from '../suggestions.ts'
import { createPage, routeParam } from './common.ts'
import { injectOpenedFeed } from './mixins/opened-feed.ts'

export type SuggestionGroups = [SuggestionAction, FeedValue[]][]

export const suggestionsPage = createPage('suggestions', () => {
  let openedFeedMixin = injectOpenedFeed()
  let $category = routeParam('suggestions', 'category')

  let $list = atom<Suggestion[]>([])
  let $ids = computed($list, list => list.map(i => i.id))
  let $feeds = atom<FeedValue[]>([])
  let $loading = atom(true)

  function find(): void {
    findSuggestions($category.get())
      .then(list => {
        $list.set(list)
        suggested.set(Object.fromEntries(list.map(i => [i.id, i.action])))
        $loading.set(false)
      })
      .catch(warnIfOpened)
  }

  let unbindFind = effect([$category, openedDatabase], (category, db) => {
    if (db) find()
  })

  // Changes are made in popups and the page does not watch them
  let $popups = computed(router, route => stringifyPopups(route.popups))
  let prevPopups = $popups.get()
  let unbindPopups = $popups.listen(popups => {
    if (prevPopups !== '' && openedDatabase.get()) find()
    prevPopups = popups
  })

  let unbindFeeds = effect($ids, ids => {
    return getFeedsByIds(ids).subscribe(feeds => {
      if (feeds.status === 'ready') $feeds.set(feeds.value)
    })
  })

  let $accounts = getAccounts()

  return {
    ...openedFeedMixin,
    categories: computed(
      [getCategoryOptions(), suggestionsMessages],
      (options, t) => [
        ['', t.allFeeds] as [string, string],
        ...options.filter(([id]) => id !== 'new')
      ]
    ),
    exit() {
      unbindFind()
      unbindPopups()
      unbindFeeds()
      suggested.set({})
    },
    groups: computed([$list, $feeds], (list, feeds) => {
      let groups: SuggestionGroups = []
      for (let { action, id } of list) {
        let feed = feeds.find(i => i.id === id)
        if (!feed) continue
        let last = groups.at(-1)
        if (last?.[0] === action) {
          last[1].push(feed)
        } else {
          groups.push([action, [feed]])
        }
      }
      return groups
    }),
    loading: $loading,
    params: { category: $category },
    readings: computed([$feeds, $accounts], (feeds, accounts) => {
      return accounts.status === 'ready'
        ? getFeedReadings(feeds, accounts.value)
        : {}
    }),
    setCategory(category: string) {
      navigate(route => {
        if (route.route !== 'suggestions') return route
        return { ...route, params: { category: category || undefined } }
      }, true)
    },
    stats: getFeedStats($ids)
  }
})

export type SuggestionsPage = ReturnType<typeof suggestionsPage>
