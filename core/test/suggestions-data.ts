import { getTables, type ReactionType, testFeed, testPost } from '../index.ts'

export type SuggestedFeed = [
  id: string,
  side: 'fast' | 'slow',
  frequency: number,
  seen: number,
  liked: number,
  opened: number,
  disliked: number,
  extra?: {
    category?: string
    createdDaysAgo?: number
    filterDaysAgo?: number
    keptDaysAgo?: number
    waiting?: number
  }
]

type Minutes = { fast: number; slow: number }

export function many(
  count: number,
  make: (i: number) => SuggestedFeed
): SuggestedFeed[] {
  return Array.from({ length: count }, (_, i) => make(i + 1))
}

function ago(days: number): number {
  return Math.round(Date.now() / 1000) - days * 86400
}

/**
 * Rows of the feeds for 90 days of reading, as rules in `findSuggestions()`
 * were checked on simulated readers.
 */
export async function fillSuggestions(
  feeds: SuggestedFeed[],
  minutes?: Minutes
): Promise<void> {
  let tables = getTables()
  let today = Math.floor(Date.now() / 86_400_000)
  let reactions = 0
  for (let [
    id,
    side,
    frequency,
    seen,
    liked,
    opened,
    disliked,
    extra
  ] of feeds) {
    await tables.feeds.create(
      testFeed({
        categoryId: extra?.category ?? null,
        createdAt:
          extra?.createdDaysAgo === undefined
            ? null
            : ago(extra.createdDaysAgo),
        frequency,
        id,
        keptAt:
          extra?.keptDaysAgo === undefined ? null : ago(extra.keptDaysAgo),
        reading: side,
        title: id
      })
    )
    let week = Math.round((seen * 7) / 90)
    await tables.views.create({
      day: today - 3,
      days: [
        { count: 0, day: today - 89 },
        { count: seen - week, day: today - 50 },
        { count: week, day: today - 3 }
      ],
      feedId: id,
      id: `views-${id}`
    })
    let types = [
      ...Array<ReactionType>(liked).fill('like'),
      ...Array<ReactionType>(opened).fill('open'),
      ...Array<ReactionType>(disliked).fill('dislike')
    ]
    if (types.length > 0) {
      await tables.reactions.create(
        types.map(type => {
          reactions += 1
          return { at: ago(20), feedId: id, id: `reaction${reactions}`, type }
        })
      )
    }
    if (extra?.waiting) {
      await tables.posts.create(
        Array.from({ length: extra.waiting }, () => {
          return testPost({
            feedId: id,
            publishedAt: ago(8),
            reading: 'slow',
            sortedAt: ago(8)
          })
        })
      )
    }
    if (extra?.filterDaysAgo !== undefined) {
      await tables.filters.create({
        action: 'delete',
        changedAt: ago(extra.filterDaysAgo),
        feedId: id,
        priority: 100,
        query: '"a"'
      })
    }
  }
  if (minutes) {
    let from = Date.now() - 86_400_000
    await tables.usages.create(
      (['fast', 'slow'] as const).map(type => ({
        from,
        to: from + minutes[type] * 7 * 60_000,
        type
      }))
    )
  }
}

export const BLOGS = many(6, i => [`blog${i}`, 'slow', 0.5, 45, 20, 3, 0])
export const FRIENDS = many(8, i => [`friend${i}`, 'fast', 1, 90, 12, 2, 2])

export const DISLIKING: SuggestedFeed[] = [
  ['hated', 'fast', 1, 60, 2, 1, 14],
  ['mixed', 'slow', 1, 90, 30, 0, 30],
  ['weak-mixed', 'slow', 1, 90, 18, 0, 27],
  ['big-usual', 'fast', 10, 900, 135, 0, 27],
  ['rare', 'fast', 0.05, 3, 1, 0, 1],
  ...BLOGS,
  ...FRIENDS
]
