import { atom, computed } from 'nanostores'

import {
  callAccountApi,
  followByAccount,
  isAccountService,
  loadAccounts,
  unfollowByAccount
} from '../account.ts'
import { changeFeed, getFeedCategory, getFeedReading } from '../feed.ts'
import { getFilterList, getNewFilterParam } from '../filter.ts'
import { addFullTextsToUnread, isAllowedByRobots } from '../full-text.ts'
import {
  createDownloadTask,
  type DownloadTask,
  ignoreAbortError
} from '../lib/download.ts'
import { viewOf } from '../lib/stores.ts'
import { COACH_FEED } from '../loader/coach.ts'
import { isWebFeed, loaders } from '../loader/index.ts'
import { loadPostsByFeed } from '../post.ts'
import { changeReader } from '../reader.ts'
import type { UsefulReaderName } from '../readers/common.ts'
import { loadRecentPosts } from '../refresh.ts'
import type { FeedChanges } from '../schema.ts'
import {
  type CreatedLoadedPopup,
  definePopup,
  loadPopupFeed
} from './common.ts'

export const feedSettings = definePopup('feedSettings', async feedId => {
  let { $feed, unbindFeed } = await loadPopupFeed(feedId)

  let loader = $feed.get().loader
  let accounts = isAccountService(loader) ? await loadAccounts(loader) : []
  let $accountError = atom<string | undefined>()

  async function changeAccount(accountId: string | undefined): Promise<void> {
    let row = $feed.get()
    let prev = accounts.find(i => i.id === row.accountId)
    let next = accounts.find(i => i.id === accountId)
    if (prev === next) return
    let changed = await callAccountApi($accountError, async () => {
      if (next) await followByAccount(next, row.url)
      if (prev) await unfollowByAccount(prev, row.url)
    })
    if (!changed) return
    let changes: FeedChanges = { accountId: next?.id ?? null }
    if (prev && !next) {
      changes.categoryId = getFeedCategory(row, prev)
      changes.reading = getFeedReading(row, prev)
    }
    await changeFeed(feedId, changes)
    if (next && !prev) await loadRecentPosts(feedId).catch(() => {})
  }

  let task = createDownloadTask({ cache: 'read' })

  let $extractStatus = atom<
    'blocked' | 'checking' | 'downloading' | 'enabled' | undefined
  >()
  let $extractProgress = atom(0)
  let extracting: DownloadTask | undefined

  async function changeExtract(enabled: boolean): Promise<void> {
    if (!enabled) {
      extracting?.destroy()
      $extractStatus.set(undefined)
      await changeFeed(feedId, { extract: null })
      return
    }
    $extractStatus.set('checking')
    let urls = (await loadPostsByFeed(feedId)).flatMap(post => {
      return post.url ? [post.url] : []
    })
    let allowed = await isAllowedByRobots(
      task,
      urls.length > 0 ? urls : [$feed.get().url]
    )
    if ($extractStatus.get() !== 'checking') return
    if (allowed) {
      await changeFeed(feedId, { extract: true })
      $extractProgress.set(0)
      $extractStatus.set('downloading')
      extracting = createDownloadTask()
      await addFullTextsToUnread(feedId, extracting, value => {
        $extractProgress.set(value)
      })
      if ($extractStatus.get() === 'downloading') $extractStatus.set('enabled')
    } else {
      $extractStatus.set('blocked')
    }
  }

  return {
    accountError: $accountError,
    accounts,
    canExtract: isWebFeed(loader),
    canFilter: feedId !== COACH_FEED,
    changeAccount,
    changeReader(reader: UsefulReaderName): Promise<void> {
      return changeReader({ feedId }, reader)
    },
    destroy() {
      task.destroy()
      unbindFeed()
    },
    extract: viewOf(
      computed([$feed, $extractStatus], (row, status) => {
        return !!row.extract || status === 'checking'
      }),
      value => value,
      value => {
        void changeExtract(value).catch(ignoreAbortError)
      }
    ),
    extractProgress: $extractProgress,
    extractStatus: $extractStatus,
    feed: $feed,
    filters: getFilterList({ feedId }),
    newFilter: getNewFilterParam({ feedId }),
    noAnonymous: !!loaders[loader].account?.noAnonymous,
    reader: computed($feed, row => row.reader ?? 'feed'),
    /**
     * Empty title returns the title from the feed’s source.
     */
    async rename(title: string): Promise<void> {
      let row = $feed.get()
      await changeFeed(feedId, {
        title: title.trim() || row.originTitle || row.title
      })
    }
  }
})

export type FeedSettingsPopup = CreatedLoadedPopup<typeof feedSettings>
