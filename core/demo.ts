import { busyDuring } from './busy.ts'
import { deleteCategory, loadCategories } from './category.ts'
import { changeFeed, loadFeed, loadFeedByUrl, RELEASES_FEED } from './feed.ts'
import { deleteOrphanFilters } from './filter.ts'
import { textOf } from './lib/stores.ts'
import { COACH_FEED } from './loader/coach.ts'
import { welcomeMessages } from './messages/index.ts'
import { deleteOrphanStats } from './reactions.ts'
import { freeDatabasePages, getTables } from './schema.ts'
import { isDemo } from './welcome.ts'

export async function deleteDemo(): Promise<void> {
  let releases = await loadFeedByUrl(RELEASES_FEED)
  let coach = await loadFeed(COACH_FEED)
  await getTables().posts.deleteWhere`
    "feedId" IS NULL OR "feedId" NOT IN (
      SELECT "id" FROM "feeds" WHERE "url" = ${RELEASES_FEED}
    )
  `
  await getTables().feeds.deleteWhere`
    "url" != ${RELEASES_FEED} AND "id" != ${COACH_FEED}
  `
  for (let category of await loadCategories()) {
    if (
      category.id !== releases?.categoryId &&
      category.id !== coach?.categoryId
    ) {
      await deleteCategory(category.id)
    }
  }
  if (coach) {
    await changeFeed(COACH_FEED, { lastOriginId: null, lastPublishedAt: null })
  }
  await deleteOrphanStats()
  await deleteOrphanFilters()
  await freeDatabasePages()
  isDemo.set(false)
}

export function deleteDemoWithBusy(): Promise<void> {
  return busyDuring(textOf(welcomeMessages, 'deleting'), deleteDemo, true)
}

export function keepDemo(): void {
  isDemo.set(false)
}
