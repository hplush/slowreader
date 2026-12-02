import { computed } from 'nanostores'

import type { FeedValue } from '../feed.ts'
import { getFilterList, getNewFilterParam } from '../filter.ts'
import { filtersMessages } from '../messages/index.ts'
import { router } from '../router.ts'
import { getTables, lazyDbQuery } from '../schema.ts'
import { createPage } from './common.ts'

export const filtersPage = createPage('filters', () => {
  let $feeds = getTables().feeds.select`
    WHERE "id" IN (SELECT "feedId" FROM "filters")
    ORDER BY "title"
  `
  let $counts = lazyDbQuery(
    db => db.store<{ count: number; feedId: string }>`
      SELECT "feedId", COUNT("id") AS "count" FROM "filters"
      WHERE "feedId" IS NOT NULL
      GROUP BY "feedId"
    `,
    rows => new Map(rows.map(row => [row.feedId, row.count]))
  )

  return {
    exit() {},
    feedHints: computed(
      [$feeds, $counts, filtersMessages],
      (feeds, counts, t) => {
        if (feeds.status !== 'ready') return {}
        return Object.fromEntries(
          feeds.value.map(feed => [
            feed.url,
            t.feedFilters(counts?.get(feed.id) ?? 0)
          ])
        )
      }
    ),
    feeds: computed($feeds, (feeds): FeedValue[] => {
      return feeds.status === 'ready' ? feeds.value : []
    }),
    filters: getFilterList({ global: true }),
    newFilter: getNewFilterParam({ global: true }),
    openedFeed: computed(router, route => {
      let popup = route.popups[0]
      return popup?.popup === 'feedSettings' ? popup.param : undefined
    }),
    params: {}
  }
})

export type FiltersPage = ReturnType<typeof filtersPage>
