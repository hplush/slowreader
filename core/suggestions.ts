import { atom } from 'nanostores'

import { changeFeed } from './feed.ts'
import { getDay, nowInSeconds } from './lib/date.ts'
import { COACH_FEED } from './loader/coach.ts'
import { GENERAL_CATEGORY, getCrdt } from './schema.ts'
import { flushSeen, STATS_DAYS } from './views.ts'

export type SuggestionAction = 'filter' | 'toFun' | 'toUseful' | 'unfollow'

export interface Suggestion {
  action: SuggestionAction
  id: string
}

/**
 * Advice of the open Suggestions page, which the feed popup shows.
 */
export const suggested = atom<Readonly<Record<string, SuggestionAction>>>({})

/**
 * Only until the Suggestions page runs the query again.
 */
export function forgetSuggestion(feedId: string): void {
  suggested.set(
    Object.fromEntries(
      Object.entries(suggested.get()).filter(([id]) => id !== feedId)
    )
  )
}

/**
 * Seconds, while kept feed is hidden from Suggestions and Dead feeds message.
 */
export const KEEP_PERIOD = 180 * 86400

/**
 * Hides the feed from Suggestions for 6 months.
 */
export async function keepFeed(feedId: string): Promise<void> {
  forgetSuggestion(feedId)
  await changeFeed(feedId, { keptAt: nowInSeconds() })
}

/**
 * Ranks feeds by likes and opens, fills Useful time with the best ones,
 * Fun time with the next. Advice only for feeds, which are surely
 * in a wrong place, up to 10 for each action.
 *
 * 0.8 and 0.4 are product decisions. Other numbers are tuned on readers
 * of `test/suggestions-data.ts`: retune there, do not add a rule per case.
 */
export async function findSuggestions(
  category?: string
): Promise<Suggestion[]> {
  await flushSeen()
  let crdt = getCrdt()
  await crdt.ready
  let now = nowInSeconds()
  let day = getDay()
  let only = category ?? null
  return crdt.select<Suggestion>`
    WITH RECURSIVE
    "side" AS MATERIALIZED (
      SELECT "feeds"."id" AS "id",
        COALESCE("feeds"."reading", "accounts"."reading", 'fast') AS "reading",
        COALESCE(
          "feeds"."categoryId", "accounts"."categoryId", ${GENERAL_CATEGORY}
        ) AS "categoryId",
        COALESCE("feeds"."frequency", 0) AS "frequency",
        -- No createdAt is a feed from before the column, not a new one
        (COALESCE("feeds"."keptAt", 0) > ${now - KEEP_PERIOD}
          OR COALESCE("feeds"."createdAt", 0) > ${now} - 604800) AS "hidden"
      FROM "feeds"
      LEFT JOIN "accounts" ON "accounts"."id" = "feeds"."accountId"
      WHERE "feeds"."id" != ${COACH_FEED}
    ), "seen" AS (
      SELECT "views"."feedId" AS "feedId",
        SUM("item"."value" ->> 'count') AS "count",
        SUM(CASE WHEN "item"."value" ->> 'day' > ${day - 7}
          THEN "item"."value" ->> 'count' ELSE 0 END) AS "week",
        MIN("item"."value" ->> 'day') AS "first"
      FROM "views", json_each("views"."days") AS "item"
      WHERE "item"."value" ->> 'day' > ${day - STATS_DAYS}
      GROUP BY "views"."feedId"
    ), "filtered" AS (
      SELECT "feedId", MAX("changedAt") AS "at" FROM "filters"
      WHERE "feedId" IS NOT NULL GROUP BY "feedId"
    ), "reacted" AS (
      -- Dislikes before the last filter change are caught by the filter
      SELECT "reactions"."feedId" AS "feedId", COUNT(*) AS "count",
        SUM("type" = 'like') AS "liked",
        SUM("type" = 'dislike') AS "disliked",
        SUM("type" = 'dislike'
          AND "reactions"."at" <= COALESCE("filtered"."at", 0)) AS "caught"
      FROM "reactions"
      LEFT JOIN "filtered" ON "filtered"."feedId" = "reactions"."feedId"
      WHERE "reactions"."at" >= ${(day - STATS_DAYS + 1) * 86400}
      GROUP BY "reactions"."feedId"
    ), "waiting" AS (
      -- Old unread Useful posts count as skipped
      SELECT "feedId", COUNT(*) AS "count"
      FROM "posts" INDEXED BY "posts_feedId_reading_read_merged_sortedAt_id"
      WHERE "feedId" IS NOT NULL AND "reading" = 'slow' AND "read" = 0
        AND "merged" = 0 AND "sortedAt" < ${now} - 604800
      GROUP BY "feedId"
    ), "stat" AS MATERIALIZED (
      -- Opened single posts have reactions, but are not counted as seen
      SELECT "side".*,
        MAX(COALESCE("seen"."count", 0), COALESCE("reacted"."count", 0))
          AS "seen",
        COALESCE("seen"."week", 0) AS "week",
        COALESCE("reacted"."liked", 0) + 0.8 * (
          COALESCE("reacted"."count", 0) - COALESCE("reacted"."liked", 0)
          - COALESCE("reacted"."disliked", 0)
        ) AS "good",
        COALESCE("reacted"."disliked", 0) - COALESCE("reacted"."caught", 0)
          AS "bad",
        MAX(COALESCE("seen"."count", 0), COALESCE("reacted"."count", 0))
          - COALESCE("reacted"."caught", 0)
          + CASE WHEN "side"."reading" = 'slow'
            THEN COALESCE("waiting"."count", 0) ELSE 0 END AS "n"
      FROM "side"
      LEFT JOIN "seen" ON "seen"."feedId" = "side"."id"
      LEFT JOIN "reacted" ON "reacted"."feedId" = "side"."id"
      LEFT JOIN "waiting" ON "waiting"."feedId" = "side"."id"
    ), "usage" AS (
      SELECT
        COALESCE(SUM(CASE WHEN "type" = 'slow' THEN "to" - "from" END), 0)
          / 60000.0 AS "slow",
        COALESCE(SUM(CASE WHEN "type" = 'fast' THEN "to" - "from" END), 0)
          / 60000.0 AS "fast"
      FROM "usages" WHERE "from" >= ${(day - 6) * 86400000}
    ), "total" AS (
      SELECT
        SUM(CASE WHEN "reading" = 'slow' THEN "seen" ELSE 0 END) AS "slowSeen",
        SUM(CASE WHEN "reading" = 'fast' THEN "seen" ELSE 0 END) AS "fastSeen",
        SUM(CASE WHEN "reading" = 'slow' THEN "week" ELSE 0 END) AS "slowWeek",
        SUM(CASE WHEN "reading" = 'fast' THEN "week" ELSE 0 END) AS "fastWeek",
        SUM("good") AS "good", SUM("bad") AS "bad", SUM("n") AS "n",
        MIN(${STATS_DAYS}, MAX(1,
          ${day} - COALESCE((SELECT MIN("first") FROM "seen"), 0) + 1
        )) AS "days"
      FROM "stat"
    ), "pace" AS (
      SELECT
        CASE WHEN "usage"."slow" > 0 AND "total"."slowWeek" > 0
          THEN "usage"."slow" / "total"."slowWeek" END AS "slow",
        CASE WHEN "usage"."fast" > 0 AND "total"."fastWeek" > 0
          THEN "usage"."fast" / "total"."fastWeek" END AS "fast"
      FROM "usage", "total"
    ), "minutes" AS (
      -- Without reading statistics a post takes 1 minute
      SELECT
        COALESCE("pace"."slow", "pace"."fast", 1.0) AS "slowPace",
        COALESCE("pace"."fast", "pace"."slow", 1.0) AS "fastPace",
        COALESCE("pace"."slow", "pace"."fast", 1.0) * "total"."slowSeen"
          / "total"."days" AS "slow",
        COALESCE("pace"."fast", "pace"."slow", 1.0) * "total"."fastSeen"
          / "total"."days" AS "fast"
      FROM "pace", "total"
    ), "model" AS MATERIALIZED (
      -- 35% and 75% match usageMood and needUsefulReminder
      SELECT "minutes"."slowPace", "minutes"."fastPace",
        "minutes"."slow" + "minutes"."fast" AS "time",
        MIN(
          MAX("minutes"."slow", 0.35 * ("minutes"."slow" + "minutes"."fast")),
          0.75 * ("minutes"."slow" + "minutes"."fast")
        ) AS "place",
        CASE WHEN "total"."n" > 0
          THEN MAX(0, ("total"."good" - 0.4 * "total"."bad") / "total"."n")
          ELSE 0 END AS "average",
        CASE WHEN "total"."n" > 0
          THEN "total"."bad" * 1.0 / "total"."n" ELSE 0 END AS "badShare"
      FROM "minutes", "total"
    ), "share" AS (
      SELECT "stat".*,
        "frequency" * CASE WHEN "reading" = 'slow'
          THEN "model"."slowPace" ELSE "model"."fastPace" END AS "cost",
        CASE WHEN "n" > 0 THEN MIN(1, MAX(0, "good" * 1.0 / "n")) END AS "g",
        CASE WHEN "n" > 0 THEN MIN(1, MAX(0, "bad" * 1.0 / "n")) END AS "b"
      FROM "stat", "model"
    ), "range" AS (
      -- Wilson score bounds at 90%: 1.645 and its square 2.706025
      SELECT "share".*,
        COALESCE(MAX(0, ("g" + 2.706025 / (2 * "n")
          - 1.645 * sqrt("g" * (1 - "g") / "n" + 2.706025 / (4.0 * "n" * "n")))
          / (1 + 2.706025 / "n")), 0) AS "gLo",
        COALESCE(MIN(1, ("g" + 2.706025 / (2 * "n")
          + 1.645 * sqrt("g" * (1 - "g") / "n" + 2.706025 / (4.0 * "n" * "n")))
          / (1 + 2.706025 / "n")), 1) AS "gHi",
        COALESCE(MAX(0, ("b" + 2.706025 / (2 * "n")
          - 1.645 * sqrt("b" * (1 - "b") / "n" + 2.706025 / (4.0 * "n" * "n")))
          / (1 + 2.706025 / "n")), 0) AS "bLo",
        COALESCE(MIN(1, ("b" + 2.706025 / (2 * "n")
          + 1.645 * sqrt("b" * (1 - "b") / "n" + 2.706025 / (4.0 * "n" * "n")))
          / (1 + 2.706025 / "n")), 1) AS "bHi"
      FROM "share"
    ), "flagged" AS (
      SELECT "range".*,
        ("bad" >= 5 AND "good" < 0.4 * "bad") AS "hate",
        ("bad" >= 5 AND "good" >= 0.4 * "bad"
          AND "bLo" > 2 * "model"."badShare") AS "filter"
      FROM "range", "model"
    ), "valued" AS MATERIALIZED (
      SELECT "id", "reading", "categoryId", "hidden", "cost", "hate", "filter",
        "bLo",
        "gLo" - 0.4 * "bHi" AS "lo",
        "gHi" - 0.4 * "bLo" AS "hi",
        "model"."average" + (
          "good" - 0.4 * CASE WHEN "filter" THEN 0 ELSE "bad" END
          - "model"."average" * CASE WHEN "filter" THEN "n" - "bad" ELSE "n" END
        ) / (CASE WHEN "filter" THEN "n" - "bad" ELSE "n" END + 5) AS "v"
      FROM "flagged", "model"
    ), "ranked" AS MATERIALIZED (
      SELECT "id", "cost", "v",
        ROW_NUMBER() OVER (ORDER BY "v" DESC, "id") AS "rank"
      FROM "valued", "model" WHERE "v" > "model"."average"
    ), "walk"("rank", "used", "taken") AS (
      -- Recursive, because SUM() OVER can't skip a feed, which doesn't fit
      SELECT 0, 0.0, 0
      UNION ALL
      SELECT "ranked"."rank",
        "walk"."used" + CASE
          WHEN "walk"."used" + "ranked"."cost" <= "model"."place"
          THEN "ranked"."cost" ELSE 0 END,
        "walk"."used" + "ranked"."cost" <= "model"."place"
      FROM "walk"
      JOIN "ranked" ON "ranked"."rank" = "walk"."rank" + 1
      JOIN "model"
    ), "useful" AS MATERIALIZED (
      SELECT "ranked"."id", "ranked"."cost", "ranked"."v"
      FROM "walk" JOIN "ranked" ON "ranked"."rank" = "walk"."rank"
      WHERE "walk"."taken"
    ), "placed" AS MATERIALIZED (
      SELECT "valued".*, "useful"."id" IS NOT NULL AS "taken"
      FROM "valued" LEFT JOIN "useful" ON "useful"."id" = "valued"."id"
    ), "summed" AS (
      -- "used" and "last" in a CTE over "useful" fail in sqlite-wasm
      -- with "no such table: ranked"
      SELECT "placed".*,
        SUM(CASE WHEN "taken" THEN 0 ELSE "cost" END) OVER (
          ORDER BY "v" DESC, "id"
          ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
        ) AS "before",
        COALESCE(SUM(CASE WHEN "taken" THEN "cost" END) OVER (), 0) AS "used",
        MIN(CASE WHEN "taken" THEN "v" END) OVER () AS "last"
      FROM "placed"
    ), "zoned" AS (
      SELECT "summed".*,
        CASE WHEN "last" IS NULL OR "used" < "model"."place" * 0.85
          THEN "model"."average"
          ELSE MAX("last", "model"."average") END AS "bar",
        CASE
          WHEN "taken" THEN 'useful'
          WHEN "v" > 0 AND "used" + "before" <= "model"."time" * 1.15
            THEN 'fun'
          ELSE 'none'
        END AS "zone"
      FROM "summed", "model"
    ), "advice" AS (
      SELECT "zoned"."id", "categoryId", "hate",
        CASE
          WHEN "hate" THEN 'unfollow'
          WHEN "filter" THEN 'filter'
          WHEN "reading" = 'fast' AND "zone" = 'useful' AND "lo" > "bar"
            THEN 'toUseful'
          WHEN "zone" = 'none' AND "hi" < "model"."average" / 2
            THEN 'unfollow'
          WHEN "reading" = 'slow' AND "zone" != 'useful' AND "hi" < "bar"
            THEN 'toFun'
        END AS "action",
        CASE
          WHEN "hate" THEN "cost"
          WHEN "filter" THEN "cost" * "bLo"
          WHEN "reading" = 'fast' AND "zone" = 'useful' AND "lo" > "bar"
            THEN "lo"
          WHEN "zone" = 'none' AND "hi" < "model"."average" / 2
            THEN "cost" * ("model"."average" - "hi")
          ELSE "cost" * ("bar" - "hi")
        END AS "weight"
      FROM "zoned", "model"
      WHERE NOT "hidden"
    ), "listed" AS (
      SELECT "id", "action", ROW_NUMBER() OVER (
        PARTITION BY "action" ORDER BY "hate" DESC, "weight" DESC, "id"
      ) AS "place"
      FROM "advice"
      WHERE "action" IS NOT NULL
        AND (${only} IS NULL OR "categoryId" = ${only})
    )
    SELECT "id", "action" FROM "listed" WHERE "place" <= 10
    ORDER BY CASE "action"
      WHEN 'unfollow' THEN 0 WHEN 'filter' THEN 1 WHEN 'toUseful' THEN 2
      ELSE 3
    END, "place"
  `
}
