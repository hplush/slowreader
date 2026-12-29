import type { SqlStore } from '@nanostores/sql'
import { computed, type ReadableAtom } from 'nanostores'

import { getGeneralCategory, loadCategories } from './category.ts'
import { getFeedCategory, getFeedReading } from './feed.ts'
import { isFullTextDownloaded } from './full-text.ts'
import { nowInSeconds } from './lib/date.ts'
import {
  type FilterFeed,
  type FilterPost,
  type FilterSource,
  type FilterTest,
  parseFilterQuery,
  prepareFilterQuery,
  toFilterPost
} from './lib/filter-query.ts'
import type { Loadable } from './lib/stores.ts'
import { filtersMessages } from './messages/index.ts'
import { changePost, deletePost } from './post.ts'
import { loadSamples } from './reactions.ts'
import {
  type AccountValue,
  type FeedValue,
  type FilterChanges,
  type FilterValue,
  getTables,
  type NewFilter,
  type PostSample,
  type PostValue,
  type ReactionType,
  type ReactionValue
} from './schema.ts'

export type { FilterValue, NewFilter }

export type FilterAction = FilterValue['action']

export type FilterScope = { feedId: string } | { global: true }

export function getFilterScope(filter: Pick<NewFilter, 'feedId'>): FilterScope {
  return filter.feedId ? { feedId: filter.feedId } : { global: true }
}

export function getFilterScopeColumns(
  scope: FilterScope
): Pick<FilterValue, 'feedId'> {
  return { feedId: 'feedId' in scope ? scope.feedId : null }
}

function getScopeKey(scope: FilterScope): string {
  return 'feedId' in scope ? `feed:${scope.feedId}` : 'global'
}

type SqlTag<Result> = (sql: TemplateStringsArray, ...params: string[]) => Result

function queryScopeFilters<Result>(
  scope: FilterScope,
  tag: SqlTag<Result>
): Result {
  if ('feedId' in scope) {
    return tag`WHERE "feedId" = ${scope.feedId} ORDER BY "priority", "id"`
  } else {
    return tag`WHERE "feedId" IS NULL ORDER BY "priority", "id"`
  }
}

export function loadFilters(): Promise<FilterValue[]> {
  return getTables().filters.load`ORDER BY "priority", "id"`
}

export function loadScopeFilters(scope: FilterScope): Promise<FilterValue[]> {
  return queryScopeFilters(scope, (sql, ...params) => {
    return getTables().filters.load(sql, ...params)
  })
}

export function getScopeFilters(scope: FilterScope): SqlStore<FilterValue[]> {
  return queryScopeFilters(scope, (sql, ...params) => {
    return getTables().filters.select(sql, ...params)
  })
}

export type FilterListItem = {
  broken: boolean
  hint: string
  id: string
  query: string
}

/**
 * Filters of the scope for the lists in popups and on the page.
 */
export function getFilterList(
  scope: FilterScope
): ReadableAtom<Loadable<FilterListItem[]>> {
  return computed(
    [getScopeFilters(scope), filtersMessages],
    (filters, t): Loadable<FilterListItem[]> => {
      if (filters.status === 'loading') return filters
      return {
        status: 'ready',
        value: filters.value.map(filter => {
          let broken = !parseFilterQuery(filter.query).valid
          return {
            broken,
            hint: broken ? t.broken : t[filter.action],
            id: filter.id,
            query: filter.query
          }
        })
      }
    }
  )
}

/**
 * Param of the `filter` popup for a new filter of the scope.
 */
export function getNewFilterParam(scope: FilterScope): string {
  return `new:${getScopeKey(scope)}`
}

export function loadFilter(filterId: string): Promise<FilterValue | undefined> {
  return getTables().filters.get(filterId)
}

function maxPriority(filters: FilterValue[]): number {
  let max = 0
  for (let filter of filters) {
    if (max < filter.priority) max = filter.priority
  }
  return max
}

export async function addFilter(
  fields: { priority?: number } & Omit<NewFilter, 'priority'>
): Promise<string> {
  let scope = getFilterScope(fields)
  let priority = maxPriority(await loadScopeFilters(scope)) + 100
  let id = await getTables().filters.create({
    priority,
    ...fields,
    changedAt: nowInSeconds()
  })
  await recalcPostsReading(scope)
  return id
}

/**
 * Create filters from a backup by a single action.
 *
 * Unlike {@link addFilter}, rows keep their priority from the backup and
 * posts are not recalculated: the backup has `reading` in every post.
 */
export function importFilters(filters: NewFilter[]): Promise<string[]> {
  return getTables().filters.create(filters)
}

export async function deleteFilter(filterId: string): Promise<void> {
  let filter = await loadFilter(filterId)
  await getTables().filters.delete(filterId)
  if (filter) await recalcPostsReading(getFilterScope(filter))
}

export async function changeFilter(
  filterId: string,
  changes: FilterChanges
): Promise<void> {
  let filter = await loadFilter(filterId)
  let changed =
    filter &&
    ((changes.query !== undefined && changes.query !== filter.query) ||
      (changes.action !== undefined && changes.action !== filter.action))
  await getTables().filters.update(
    filterId,
    changed ? { ...changes, changedAt: nowInSeconds() } : changes
  )
  if (filter) {
    await recalcPostsReading(getFilterScope({ ...filter, ...changes }))
  }
}

export function sortFilters(filters: FilterValue[]): FilterValue[] {
  return filters.toSorted((a, b) => {
    if (a.priority > b.priority) {
      return 1
    } else if (a.priority < b.priority) {
      return -1
    } else {
      return a.id.localeCompare(b.id)
    }
  })
}

/**
 * Priority between the neighbours changes one filter instead of all of them.
 */
async function move(filterId: string, diff: -1 | 1): Promise<void> {
  let filter = await loadFilter(filterId)
  if (!filter) return
  let sorted = sortFilters(await loadScopeFilters(getFilterScope(filter)))
  let index = sorted.findIndex(i => i.id === filterId)
  let next = index + diff
  if (index === -1 || next < 0 || next >= sorted.length) return
  sorted.splice(index, 1)
  let before = sorted[next - 1]
  let after = sorted[next]
  let priority
  if (!before) {
    priority = after!.priority - 100
  } else if (!after) {
    priority = before.priority + 100
  } else {
    priority = (before.priority + after.priority) / 2
  }
  await changeFilter(filterId, { priority })
}

export async function moveFilterUp(filterId: string): Promise<void> {
  await move(filterId, -1)
}

export async function moveFilterDown(filterId: string): Promise<void> {
  await move(filterId, 1)
}

type PreparedFilter = { action: FilterAction; test: FilterTest }

function prepareList(filters: FilterValue[]): PreparedFilter[] {
  return sortFilters(filters).map(filter => ({
    action: filter.action,
    test: prepareFilterQuery(filter.query)
  }))
}

/**
 * The first filter which matches decides. A post is deleted only when every
 * filter before the deleting one answered a clear no. `unsure` tells that
 * some filter could not answer before the decision.
 */
function decide(
  filters: PreparedFilter[],
  post: FilterPost
): { action: FilterAction | undefined; unsure: boolean } {
  let unsure = false
  for (let filter of filters) {
    let answer = filter.test(post)
    if (answer === undefined) {
      unsure = true
    } else if (answer && (filter.action !== 'delete' || !unsure)) {
      return { action: filter.action, unsure }
    }
  }
  return { action: undefined, unsure }
}

export interface FilterChecker {
  (post: FilterSource): FilterAction | undefined
}

function getChain(
  scopes: Map<string, PreparedFilter[]>,
  own: PreparedFilter[]
): PreparedFilter[] {
  return [...own, ...(scopes.get('global') ?? [])]
}

function groupByScope(filters: FilterValue[]): Map<string, PreparedFilter[]> {
  let groups = new Map<string, FilterValue[]>()
  for (let filter of filters) {
    let key = getScopeKey(getFilterScope(filter))
    groups.set(key, [...(groups.get(key) ?? []), filter])
  }
  return new Map([...groups].map(([key, list]) => [key, prepareList(list)]))
}

type CategoryTitles = Map<string, string>

async function loadCategoryTitles(): Promise<CategoryTitles> {
  let categories = [getGeneralCategory(), ...(await loadCategories())]
  return new Map(categories.map(category => [category.id, category.title]))
}

type FilterFeedSource = Pick<FeedValue, 'categoryId' | 'loader'>

type FilterAccountSource = Pick<AccountValue, 'categoryId' | 'service'>

function toFilterFeed(
  titles: CategoryTitles,
  feed: FilterFeedSource | undefined,
  account: FilterAccountSource | undefined
): FilterFeed | undefined {
  let loader = feed?.loader ?? account?.service
  if (!loader || loader === 'coach') return undefined
  let categoryId = getFeedCategory(
    { categoryId: feed?.categoryId ?? null },
    account
  )
  return {
    category: titles.get(categoryId) ?? '',
    via:
      loader === 'atom' ||
      loader === 'jsonFeed' ||
      loader === 'releases' ||
      loader === 'rss1'
        ? 'rss'
        : loader
  }
}

export type FilterLoader = (
  feed: (FilterFeedSource & Pick<FeedValue, 'id'>) | undefined,
  account: FilterAccountSource | undefined
) => Promise<FilterChecker>

/**
 * Filters for one refresh. Global filters and categories are loaded once,
 * filters of a feed on the first post of the feed.
 */
export function createFilterLoader(): FilterLoader {
  let scopes: Promise<Map<string, PreparedFilter[]>> | undefined
  let titles: Promise<CategoryTitles> | undefined
  let feeds = new Map<string, Promise<PreparedFilter[]>>()
  return async (feed, account) => {
    scopes ??= loadScopeFilters({ global: true }).then(groupByScope)
    titles ??= loadCategoryTitles()
    let own: PreparedFilter[] = []
    if (feed) {
      let loading = feeds.get(feed.id)
      if (!loading) {
        loading = loadScopeFilters({ feedId: feed.id }).then(prepareList)
        feeds.set(feed.id, loading)
      }
      own = await loading
    }
    let chain = getChain(await scopes, own)
    let context = toFilterFeed(await titles, feed, account)
    return post => decide(chain, toFilterPost(post, context)).action
  }
}

/**
 * Refresh never sees a downloaded article, so filters on saved posts
 * do not see it too.
 */
function withoutArticle(post: PostValue): PostValue {
  return isFullTextDownloaded(post) ? { ...post, full: null } : post
}

function loadUnreadPage(
  scope: FilterScope,
  after: string
): Promise<PostValue[]> {
  let posts = getTables().posts
  if ('feedId' in scope) {
    return posts.load`
      WHERE "read" = 0 AND "later" IS NULL AND "id" > ${after}
        AND "feedId" = ${scope.feedId}
      ORDER BY "id" LIMIT 500
    `
  } else {
    return posts.load`
      WHERE "read" = 0 AND "later" IS NULL AND "id" > ${after}
      ORDER BY "id" LIMIT 500
    `
  }
}

export type FilterPostChanges = {
  delete: string[]
  fast: string[]
  slow: string[]
}

/**
 * Readings of saved unread posts of the scope by pages. `replace` is a new
 * list of filters of the scope, which is not saved yet.
 */
async function* planReadings(
  scope: FilterScope,
  replace?: FilterValue[]
): AsyncGenerator<FilterPostChanges> {
  let tables = getTables()
  let [all, accountsList, titles] = await Promise.all([
    loadFilters(),
    tables.accounts.load(),
    loadCategoryTitles()
  ])
  let scopes = groupByScope(all)
  if (replace) scopes.set(getScopeKey(scope), prepareList(replace))
  let accounts = new Map(accountsList.map(account => [account.id, account]))
  let feeds = new Map<string, FeedValue>()
  let after = ''
  while (true) {
    let posts = await loadUnreadPage(scope, after)
    if (posts.length === 0) return
    after = posts.at(-1)!.id
    let missing = [
      ...new Set(posts.flatMap(post => (post.feedId ? [post.feedId] : [])))
    ].filter(id => !feeds.has(id))
    for (let feed of await tables.feeds.load`
      WHERE "id" IN (SELECT "value" FROM json_each(${JSON.stringify(missing)}))
    `) {
      feeds.set(feed.id, feed)
    }
    let changes: FilterPostChanges = { delete: [], fast: [], slow: [] }
    for (let post of posts) {
      let feed = post.feedId ? feeds.get(post.feedId) : undefined
      if (post.feedId && !feed) continue
      let own = feed ? (scopes.get(`feed:${feed.id}`) ?? []) : []
      let chain = getChain(scopes, own)
      let account = accounts.get(feed?.accountId ?? post.accountId ?? '')
      let context = toFilterFeed(titles, feed, account)
      let action = decide(
        chain,
        toFilterPost(withoutArticle(post), context)
      ).action
      let reading =
        action ?? (feed && !post.story ? getFeedReading(feed, account) : 'fast')
      if (reading === 'delete') {
        changes.delete.push(post.id)
      } else if (reading !== post.reading) {
        changes[reading].push(post.id)
      }
    }
    yield changes
  }
}

/**
 * Move saved unread posts of the scope between Fun and Useful by filters
 * and feed reading, and delete posts for `delete` filters.
 */
export async function recalcPostsReading(scope: FilterScope): Promise<void> {
  for await (let changes of planReadings(scope)) {
    await Promise.all([
      changes.delete.length > 0 ? deletePost(changes.delete) : undefined,
      changePost(changes.fast, { reading: 'fast' }),
      changePost(changes.slow, { reading: 'slow' })
    ])
  }
}

/**
 * Saved unread posts, which the new list of the scope’s filters
 * will delete or move.
 */
export async function findFilterChanges(
  scope: FilterScope,
  filters: FilterValue[]
): Promise<FilterPostChanges> {
  let result: FilterPostChanges = { delete: [], fast: [], slow: [] }
  for await (let changes of planReadings(scope, filters)) {
    result.delete.push(...changes.delete)
    result.fast.push(...changes.fast)
    result.slow.push(...changes.slow)
  }
  return result
}

export type SampleGroup = 'dislike' | 'like' | 'open'

export type SampleOutcome = 'none' | 'unknown' | FilterAction

export type SampleCounts = Record<SampleGroup, Record<SampleOutcome, number>>

export type AffectedSample = {
  feedId: string
  group: SampleGroup
  id: string
  outcome: Exclude<SampleOutcome, 'none'>
  post: PostSample
  url: null | string
}

export type SamplesCheck = { affected: AffectedSample[]; counts: SampleCounts }

function toSampleGroup(type: ReactionType): SampleGroup {
  return type === 'like' || type === 'dislike' ? type : 'open'
}

function loadScopeReactions(scope: FilterScope): Promise<ReactionValue[]> {
  let reactions = getTables().reactions
  return 'feedId' in scope
    ? reactions.load`WHERE "feedId" = ${scope.feedId}`
    : reactions.load()
}

/**
 * What the list of filters does with liked, disliked, and opened posts
 * of the scope. Pass one filter to check it alone.
 */
export async function checkSamples(
  scope: FilterScope,
  filters: FilterValue[]
): Promise<SamplesCheck> {
  let tables = getTables()
  let prepared = prepareList(filters)
  let reactions = await loadScopeReactions(scope)
  let feedIds = [...new Set(reactions.map(reaction => reaction.feedId))]
  let [samples, feedsList, accounts, titles] = await Promise.all([
    loadSamples(reactions.map(reaction => reaction.id)),
    tables.feeds.load`
      WHERE "id" IN (SELECT "value" FROM json_each(${JSON.stringify(feedIds)}))
    `,
    tables.accounts.load(),
    loadCategoryTitles()
  ])
  let posts = new Map(samples.map(sample => [sample.id, sample.post]))
  let feeds = new Map(feedsList.map(feed => [feed.id, feed]))
  let counts: SampleCounts = {
    dislike: { delete: 0, fast: 0, none: 0, slow: 0, unknown: 0 },
    like: { delete: 0, fast: 0, none: 0, slow: 0, unknown: 0 },
    open: { delete: 0, fast: 0, none: 0, slow: 0, unknown: 0 }
  }
  let affected: AffectedSample[] = []
  for (let reaction of reactions) {
    let post = posts.get(reaction.id)
    if (!post) continue
    let feed = feeds.get(reaction.feedId)
    let account = accounts.find(i => i.id === feed?.accountId)
    let context = toFilterFeed(titles, feed, account)
    let decision = decide(prepared, toFilterPost(post, context, true))
    let outcome: SampleOutcome = decision.unsure
      ? 'unknown'
      : (decision.action ?? 'none')
    let group = toSampleGroup(reaction.type)
    counts[group][outcome] += 1
    if (outcome !== 'none') {
      affected.push({
        feedId: reaction.feedId,
        group,
        id: reaction.id,
        outcome,
        post,
        url: reaction.url
      })
    }
  }
  return { affected, counts }
}

/**
 * Device, which was offline during the deletion, could bring filters
 * of the deleted feed back.
 */
export async function deleteOrphanFilters(): Promise<void> {
  await getTables().filters.deleteWhere`
    "feedId" IS NOT NULL AND "feedId" NOT IN (SELECT "id" FROM "feeds")
  `
}
