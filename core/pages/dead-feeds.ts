import { atom, effect } from 'nanostores'

import { getAccounts } from '../account.ts'
import {
  type DeadFeed,
  type DeadFeedRow,
  getDeadFeeds,
  markDeadFeedsSeen
} from '../dead-feeds.ts'
import { getFeedReadings } from '../feed.ts'
import { i18nFormat } from '../format.ts'
import { clock } from '../lib/date.ts'
import type { PostValue } from '../schema.ts'
import { createPage } from './common.ts'
import { injectOpenedFeed } from './mixins/opened-feed.ts'

export const deadFeedsPage = createPage('deadFeeds', () => {
  let openedFeedMixin = injectOpenedFeed()
  void markDeadFeedsSeen()

  let $accounts = getAccounts()
  let $feeds = getDeadFeeds(clock.get().getTime() / 1000)
  let $groups = atom<[DeadFeed['type'], DeadFeedRow[]][]>([])
  let $hints = atom<Record<string, string>>({})
  let $readings = atom<Record<string, PostValue['reading']>>({})
  let $loading = atom(true)

  let unbind = effect(
    [$feeds, $accounts, i18nFormat],
    (feeds, accounts, format) => {
      if (feeds.status !== 'ready' || accounts.status !== 'ready') {
        $loading.set(true)
        return
      }
      let groups: [DeadFeed['type'], DeadFeedRow[]][] = []
      let hints: Record<string, string> = {}
      for (let feed of feeds.value) {
        let last = groups.at(-1)
        if (last?.[0] === feed.reason) {
          last[1].push(feed)
        } else {
          groups.push([feed.reason, [feed]])
        }
        if (feed.reason !== 'missing') {
          hints[feed.url] = format.time(
            new Date(feed.lastPublishedAt! * 1000),
            { month: 'short', year: 'numeric' }
          )
        }
      }
      $groups.set(groups)
      $hints.set(hints)
      $readings.set(getFeedReadings(feeds.value, accounts.value))
      $loading.set(false)
    }
  )

  return {
    ...openedFeedMixin,
    exit() {
      unbind()
    },
    groups: $groups,
    hints: $hints,
    loading: $loading,
    params: {},
    readings: $readings
  }
})

export type DeadFeedsPage = ReturnType<typeof deadFeedsPage>
