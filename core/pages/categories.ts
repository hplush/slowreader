import { atom, computed, effect } from 'nanostores'

import { getAccounts } from '../account.ts'
import {
  addCategory,
  feedsByCategory,
  type FeedsByCategory,
  getCategories
} from '../category.ts'
import { layoutType } from '../environment.ts'
import { getFeedReadings, getFeeds } from '../feed.ts'
import { getFeedStats } from '../reactions.ts'
import type { PostValue } from '../schema.ts'
import { trackUsage } from '../settings.ts'
import { type UsageCategory, usageCategories } from '../usage.ts'
import { createPage } from './common.ts'
import { injectFollowsSync } from './mixins/follows-sync.ts'
import { injectOpenedFeed } from './mixins/opened-feed.ts'

export const categoriesPage = createPage('categories', () => {
  let openedFeedMixin = injectOpenedFeed()

  let $accounts = getAccounts()
  let $categories = getCategories()
  let $feeds = getFeeds()
  let followsSyncMixin = injectFollowsSync()

  let $expanded = atom(new Set<string>())
  let $groups = atom<FeedsByCategory>([])
  let $readings = atom<Record<string, PostValue['reading']>>({})
  let $loading = atom(true)
  let $scrollTarget = atom<string | undefined>()

  let unbind = effect(
    [$categories, $feeds, $accounts, followsSyncMixin.sync],
    (categories, feeds, accounts, sync) => {
      if (
        categories.status === 'ready' &&
        feeds.status === 'ready' &&
        accounts.status === 'ready' &&
        sync !== 'checking'
      ) {
        $groups.set(
          feedsByCategory(categories.value, feeds.value, accounts.value)
        )
        $readings.set(getFeedReadings(feeds.value, accounts.value))
        $loading.set(false)
      } else {
        $loading.set(true)
      }
    }
  )

  return {
    ...openedFeedMixin,
    async add(title: string) {
      $scrollTarget.set(await addCategory({ title }))
    },
    exit() {
      unbind()
    },
    expand(categoryId: string) {
      $expanded.set(new Set($expanded.get()).add(categoryId))
    },
    expanded: $expanded,
    groups: $groups,
    loading: $loading,
    params: {},
    readings: $readings,
    scrolled() {
      $scrollTarget.set(undefined)
    },
    scrollTarget: $scrollTarget,
    // User can have 10K feeds, so only opened categories are counted
    stats: getFeedStats(
      computed([$groups, $expanded, layoutType], (groups, expanded, layout) => {
        if (layout === 'mobile') return []
        return groups.flatMap(([category, feeds]) => {
          return expanded.has(category.id) ? feeds.map(feed => feed.id) : []
        })
      })
    ),
    sync: followsSyncMixin.sync,
    toggle(categoryId: string) {
      let expanded = new Set($expanded.get())
      if (!expanded.delete(categoryId)) expanded.add(categoryId)
      $expanded.set(expanded)
    },
    usage: computed(
      [trackUsage, usageCategories, layoutType],
      (tracking, list, layout): ReadonlyMap<string, UsageCategory['parts']> => {
        return new Map(
          tracking && layout !== 'mobile'
            ? list.map(category => [category.id, category.parts])
            : []
        )
      }
    )
  }
})

export type CategoriesPage = ReturnType<typeof categoriesPage>
