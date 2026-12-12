import type { SqlParam, SqlStore } from '@nanostores/sql'
import { atom } from 'nanostores'

import { onEnvironment } from './environment.ts'
import type { FeedValue } from './feed.ts'
import { currentTime, nowInSeconds } from './lib/date.ts'
import { waitLoading } from './lib/stores.ts'
import { YEAR } from './lib/time.ts'
import { COACH_FEED } from './loader/coach.ts'
import { WEB_LOADERS } from './loader/index.ts'
import { getMissingSince } from './missing-feeds.ts'
import { getCrdt, getDatabase } from './schema.ts'
import { deadFeedsSeenAt, syncedSettingsLoading } from './settings.ts'

export type DeadFeed =
  | { lastPost: number; since: number; type: 'twoYears' | 'year' }
  | { since: number; type: 'missing' }

export function getDeadFeed(
  feed: FeedValue,
  now: number
): DeadFeed | undefined {
  if (feed.id === COACH_FEED) return undefined
  let missingSince = getMissingSince(feed)
  if (missingSince) return { since: missingSince, type: 'missing' }
  let lastPost = feed.lastPublishedAt
  if (!lastPost || now - lastPost <= YEAR) return undefined
  return {
    lastPost,
    since: lastPost + YEAR,
    type: now - lastPost > 2 * YEAR ? 'twoYears' : 'year'
  }
}

export type DeadFeedRow = {
  reason: DeadFeed['type']
  /**
   * Dead feeds without the limit.
   */
  total: number
} & Pick<
  FeedValue,
  | 'accountId'
  | 'avatar'
  | 'id'
  | 'lastPublishedAt'
  | 'loader'
  | 'reading'
  | 'title'
  | 'url'
>

/**
 * The rules of `getDeadFeed()` in SQL, so 10K feeds are not loaded
 * to the memory. Rows are in the order of the Dead feeds page.
 */
function queryDeadFeeds<Result>(
  query: (sql: TemplateStringsArray, ...params: SqlParam[]) => Result,
  now: number,
  keptBefore: number,
  limit: number
): Result {
  return query`
    WITH "dead" AS (
      SELECT "id", "title", "url", "loader", "avatar", "accountId",
        "reading", "lastPublishedAt",
        CASE
          WHEN "loader" IN (
              SELECT "value" FROM json_each(${JSON.stringify(WEB_LOADERS)})
            )
            -- SQLite does not stop at false json_valid() in AND
            AND CASE WHEN json_valid("loaderData") THEN
              json_type("loaderData", '$.missing') = 'true'
              AND json_type("loaderData", '$.failedSince') IN ('integer', 'real')
            END
            THEN 'missing'
          WHEN "lastPublishedAt" < ${now - 2 * YEAR} THEN 'twoYears'
          WHEN "lastPublishedAt" < ${now - YEAR} THEN 'year'
        END AS "reason"
      FROM "feeds"
      WHERE "id" != ${COACH_FEED}
        AND COALESCE("keptAt", 0) <= ${keptBefore}
    )
    SELECT *, COUNT(*) OVER () AS "total"
    FROM "dead"
    WHERE "reason" IS NOT NULL
    ORDER BY
      CASE "reason" WHEN 'missing' THEN 0 WHEN 'twoYears' THEN 1 ELSE 2 END,
      CASE "reason" WHEN 'missing' THEN 0 ELSE "lastPublishedAt" END,
      "title"
    LIMIT ${limit}
  `
}

export function getDeadFeeds(now: number): SqlStore<DeadFeedRow[]> {
  return queryDeadFeeds(
    (sql, ...params) => getDatabase().store<DeadFeedRow>(sql, ...params),
    now,
    Number.MAX_SAFE_INTEGER,
    -1
  )
}

export function loadDeadFeeds(
  now: number,
  keptBefore: number,
  limit: number
): Promise<DeadFeedRow[]> {
  return queryDeadFeeds(
    (sql, ...params) => getCrdt().select<DeadFeedRow>(sql, ...params),
    now,
    keptBefore,
    limit
  )
}

export const manyDeadFeeds = atom(false)

// Not on import, since `migrations.ts` imports this file in a cycle with settings
onEnvironment(() =>
  deadFeedsSeenAt.listen(() => {
    manyDeadFeeds.set(false)
  })
)

export async function markDeadFeedsSeen(): Promise<void> {
  await waitLoading(syncedSettingsLoading)
  deadFeedsSeenAt.set(nowInSeconds())
}

export function checkDeadFeeds(feeds: FeedValue[]): void {
  let now = currentTime() / 1000
  let seenAt = deadFeedsSeenAt.get()
  let missing = 0
  let silent = 0
  for (let feed of feeds) {
    let dead = getDeadFeed(feed, now)
    // User could decide to keep feeds, which they saw on the Dead feeds page
    if (!dead || dead.since <= seenAt) continue
    if (dead.type === 'missing') {
      missing += 1
    } else {
      silent += 1
    }
  }
  manyDeadFeeds.set(missing > 2 || (silent > 10 && silent > feeds.length / 10))
}
