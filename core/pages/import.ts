import { SUBPROTOCOL } from '@slowreader/api'
import { atom } from 'nanostores'

import { addAccount } from '../account.ts'
import { busyDuring } from '../busy.ts'
import { addCategory, loadCategories } from '../category.ts'
import { deleteDemo } from '../demo.ts'
import {
  addCandidate,
  loadFeedByUrl,
  loadFeeds,
  loadFeedUrls
} from '../feed.ts'
import { importFilters } from '../filter.ts'
import {
  createDownloadTask,
  type DownloadTask,
  type TextResponse
} from '../lib/download.ts'
import { parseDocument } from '../lib/html.ts'
import { textOf } from '../lib/stores.ts'
import { type FeedLoader, findFeed } from '../loader/index.ts'
import { importMessages } from '../messages/index.ts'
import { addPost } from '../post.ts'
import { addReaction, addSample } from '../reactions.ts'
import { GENERAL_CATEGORY, getTables } from '../schema.ts'
import {
  customPostFont,
  disableHaptics,
  disableHotkeyHints,
  fastPostsMaxAge,
  floatingMenu,
  generalReader,
  markReadOn,
  newFeedPosts,
  nightLock,
  openWarnings,
  postFont,
  postLineHeight,
  remindUseful,
  removeTrackers,
  showReadFeeds,
  showSensitiveMedia,
  showUsageBalance,
  textSize,
  theme,
  trackUsage,
  useQuietCursor,
  useReducedMotion
} from '../settings.ts'
import { addView } from '../views.ts'
import { isDemo } from '../welcome.ts'
import { createPage } from './common.ts'
import { isStateExportFile, type StateExport } from './export.ts'

async function readFile(file: File): Promise<false | string> {
  try {
    return await file.text()
    /* node:coverage ignore next 3 */
  } catch {
    return false
  }
}

async function loadPreferringHttps(
  task: DownloadTask,
  url: string
): Promise<{ feed: false | FeedLoader; response: TextResponse | undefined }> {
  if (url.startsWith('http://')) {
    try {
      let found = await findFeed(task, url.replace(/^http:/, 'https:'))
      if (found.feed) return found
    } catch {}
  }
  return findFeed(task, url)
}

type FeedError = 'exists' | 'noFeeds' | 'unknown' | 'unloadable'

/**
 * Posts and samples are the biggest rows, so they are added by a few actions
 * instead of a single huge one.
 */
const ROWS_PER_ACTION = 100

export const importPage = createPage('import', () => {
  let $fileError = atom<
    | 'brokenFile'
    | 'cannotRead'
    | 'newBackup'
    | 'noFeeds'
    | 'oldBackup'
    | 'unknownFormat'
    | false
  >(false)
  let $feedErrors = atom<[string, FeedError][]>([])
  let $done = atom<false | number>(false)
  let $lastAdded = atom('')
  let $total = atom(0)
  let added = 0

  function startProgress(
    setProgress: (progress: number) => void,
    all: number
  ): (step?: number) => void {
    $total.set(all)
    let completed = 0
    setProgress(0)
    return (step = 1) => {
      completed += step
      setProgress(completed / all)
    }
  }

  function addFeedError(url: string, error: FeedError): void {
    $feedErrors.set([...$feedErrors.get(), [url, error]])
  }

  async function feedExists(url: string): Promise<boolean> {
    return !!(await loadFeedByUrl(url))
  }

  async function importOpml(
    doc: Document,
    setProgress: (progress: number) => void
  ): Promise<void> {
    let outlines = doc.getElementsByTagName('outline')
    let links = [...outlines].filter(i => i.getAttribute('xmlUrl'))
    if (links.length === 0) {
      $fileError.set('noFeeds')
      return
    }
    if (isDemo.get()) await deleteDemo()
    let task = createDownloadTask()
    let done = startProgress(setProgress, links.length)

    let categories = new Map(
      (await loadCategories()).map(category => [category.title, category.id])
    )
    for (let outline of links) {
      let parent = outline.parentElement!
      let category =
        parent.nodeName === 'outline' ? parent.getAttribute('text')! : undefined

      let title = outline.getAttribute('text')
      let url = outline.getAttribute('xmlUrl')!

      if (await feedExists(url)) {
        addFeedError(url, 'exists')
        done()
        continue
      }

      let loaded
      try {
        loaded = await loadPreferringHttps(task, url)
      } catch {
        addFeedError(url, 'unloadable')
        done()
        continue
      }

      let { feed: candidate, response } = loaded
      if (!candidate) {
        addFeedError(url, 'unknown')
      } else if (await feedExists(candidate.url)) {
        // Redirects move the feed to another URL, so the check before
        // the download can’t see the feed added by the previous import
        addFeedError(url, 'exists')
      } else {
        // The category is created only here to not leave empty categories
        // after an import where every feed was already added
        let categoryId = GENERAL_CATEGORY
        if (category) {
          if (!categories.has(category)) {
            categories.set(category, await addCategory({ title: category }))
          }
          categoryId = categories.get(category)!
        }
        await addCandidate(
          candidate,
          { categoryId, title: title || candidate.title },
          task,
          response,
          0
        )
        $lastAdded.set(candidate.url)
        added++
      }

      done()
    }
  }

  async function importState(
    json: StateExport,
    setProgress: (progress: number) => void
  ): Promise<void> {
    if (isDemo.get()) await deleteDemo()
    let { settings } = json
    if (settings.theme) theme.set(settings.theme)
    if (settings.textSize) textSize.set(settings.textSize)
    if (settings.postFont) postFont.set(settings.postFont)
    if (settings.postLineHeight) postLineHeight.set(settings.postLineHeight)
    if (settings.customPostFont) customPostFont.set(settings.customPostFont)
    if (settings.disableHaptics !== undefined) {
      disableHaptics.set(settings.disableHaptics)
    }
    if (settings.disableHotkeyHints !== undefined) {
      disableHotkeyHints.set(settings.disableHotkeyHints)
    }
    if (settings.fastPostsMaxAge !== undefined) {
      fastPostsMaxAge.set(settings.fastPostsMaxAge)
    }
    if (settings.floatingMenu !== undefined) {
      floatingMenu.set(settings.floatingMenu)
    }
    if (settings.generalReader) generalReader.set(settings.generalReader)
    if (settings.markReadOn) markReadOn.set(settings.markReadOn)
    if (settings.newFeedPosts !== undefined) {
      newFeedPosts.set(settings.newFeedPosts)
    }
    if (settings.nightLock) nightLock.set(settings.nightLock)
    if (settings.openWarnings !== undefined) {
      openWarnings.set(settings.openWarnings)
    }
    if (settings.remindUseful !== undefined) {
      remindUseful.set(settings.remindUseful)
    }
    if (settings.removeTrackers !== undefined) {
      removeTrackers.set(settings.removeTrackers)
    }
    if (settings.showReadFeeds !== undefined) {
      showReadFeeds.set(settings.showReadFeeds)
    }
    if (settings.showSensitiveMedia !== undefined) {
      showSensitiveMedia.set(settings.showSensitiveMedia)
    }
    if (settings.showUsageBalance !== undefined) {
      showUsageBalance.set(settings.showUsageBalance)
    }
    if (settings.trackUsage !== undefined) {
      trackUsage.set(settings.trackUsage)
    }
    if (settings.useQuietCursor !== undefined) {
      useQuietCursor.set(settings.useQuietCursor)
    }
    if (settings.useReducedMotion !== undefined) {
      useReducedMotion.set(settings.useReducedMotion)
    }

    let done = startProgress(
      setProgress,
      json.accounts.length +
        json.categories.length +
        json.feeds.length +
        json.filters.length +
        json.posts.length
    )

    let accountIds = new Map<string, string>()
    for (let account of json.accounts) {
      accountIds.set(account.id, await addAccount(account))
    }
    function toAccountId(id: null | string): null | string {
      return id && (accountIds.get(id) ?? id)
    }
    done(json.accounts.length)

    await addCategory(json.categories)
    done(json.categories.length)

    await importFilters(json.filters)
    done(json.filters.length)

    $total.set(json.feeds.length)
    let urls = new Set(await loadFeedUrls())
    let feeds = json.feeds.filter(feed => {
      if (urls.has(feed.url)) return false
      urls.add(feed.url)
      return true
    })
    await getTables().feeds.create(
      feeds.map(feed => ({ ...feed, accountId: toAccountId(feed.accountId) }))
    )
    added += feeds.length
    done(json.feeds.length)

    for (let i = 0; i < json.posts.length; i += ROWS_PER_ACTION) {
      let batch = json.posts.slice(i, i + ROWS_PER_ACTION)
      await addPost(
        batch.map(post => ({ ...post, accountId: toAccountId(post.accountId) }))
      )
      done(batch.length)
    }

    // Feed with the same URL was here before the import with another ID
    let feedIds = new Set((await loadFeeds()).map(feed => feed.id))
    let reactions = (json.reactions ?? []).filter(reaction => {
      return feedIds.has(reaction.feedId)
    })
    await addReaction(reactions)
    let reacted = new Set(reactions.map(reaction => reaction.id))
    let samples = (json.samples ?? []).filter(sample => reacted.has(sample.id))
    for (let i = 0; i < samples.length; i += ROWS_PER_ACTION) {
      await addSample(samples.slice(i, i + ROWS_PER_ACTION))
    }
    await addView((json.views ?? []).filter(view => feedIds.has(view.feedId)))
  }

  function importFile(file: File): Promise<void> {
    return busyDuring(
      textOf(importMessages, 'importing'),
      async setProgress => {
        $fileError.set(false)
        $feedErrors.set([])
        $done.set(false)
        added = 0

        let ext = file.name.split('.').pop()?.toLowerCase()
        let content = await readFile(file)
        /* node:coverage ignore next 4 */
        if (content === false) {
          $fileError.set('cannotRead')
          return
        }

        if (ext === 'opml' || ext === 'xml') {
          let doc = parseDocument(content, 'text/xml')
          // Browsers keep the part parsed before the error and put
          // `parsererror` in it, so a broken file must not be half-imported
          if (
            doc.documentElement.nodeName === 'opml' &&
            doc.getElementsByTagName('parsererror').length === 0
          ) {
            await importOpml(doc, setProgress)
          } else {
            $fileError.set('brokenFile')
          }
        } else if (ext === 'json') {
          let json
          try {
            json = JSON.parse(content) as unknown
          } catch {}
          if (!json || !isStateExportFile(json)) {
            $fileError.set('brokenFile')
          } else if (json.subprotocol !== SUBPROTOCOL) {
            $fileError.set(
              (json.subprotocol ?? 0) > SUBPROTOCOL ? 'newBackup' : 'oldBackup'
            )
          } else {
            await importState(json, setProgress)
          }
        } else {
          $fileError.set('unknownFormat')
        }

        if (!$fileError.get()) {
          $done.set(added)
        }
      },
      true
    )
  }

  return {
    done: $done,
    exit() {},
    feedErrors: $feedErrors,
    fileError: $fileError,
    importFile,
    lastAdded: $lastAdded,
    params: {},
    total: $total
  }
})

export type ImportPage = ReturnType<typeof importPage>
