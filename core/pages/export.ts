import { SUBPROTOCOL } from '@slowreader/api'
import { atom } from 'nanostores'

import type { AccountValue } from '../account.ts'
import { type CategoryValue, loadCategories } from '../category.ts'
import { getEnvironment } from '../environment.ts'
import { type FeedValue, loadFeeds, loadFeedsByCategory } from '../feed.ts'
import { type FilterValue, loadFilters } from '../filter.ts'
import { formatCurrentTime } from '../format.ts'
import { currentTime } from '../lib/date.ts'
import { escapeXml } from '../lib/html.ts'
import { loaders } from '../loader/index.ts'
import { loadPostsForExport, type PostValue } from '../post.ts'
import {
  loadReactions,
  loadSamplesForExport,
  type ReactionValue,
  type SampleValue
} from '../reactions.ts'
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
  type Settings,
  showSensitiveMedia,
  showUsageBalance,
  textSize,
  theme,
  trackUsage,
  useQuietCursor,
  useReducedMotion
} from '../settings.ts'
import { flushSeen, loadViews, type ViewValue } from '../views.ts'
import { createPage } from './common.ts'

export interface StateExport {
  accounts: AccountValue[]
  categories: CategoryValue[]
  feeds: FeedValue[]
  filters: FilterValue[]
  posts: PostValue[]
  // Older backups have no statistics of feeds
  reactions?: ReactionValue[]
  samples?: SampleValue[]
  // Older backups do not have newer settings
  settings: Partial<Settings>
  subprotocol: number
  views?: ViewValue[]
}

export function isStateExportFile(state: unknown): state is StateExport {
  return (
    typeof state === 'object' &&
    state !== null &&
    'accounts' in state &&
    Array.isArray(state.accounts) &&
    'feeds' in state &&
    Array.isArray(state.feeds) &&
    'categories' in state &&
    Array.isArray(state.categories) &&
    'posts' in state &&
    Array.isArray(state.posts) &&
    'filters' in state &&
    Array.isArray(state.filters) &&
    'settings' in state &&
    typeof state.settings === 'object'
  )
}

const ROWS_PER_PAGE = 100

interface FileWriter {
  save(filename: string): void
  write(text: string): void
}

function createFileWriter(type: string): FileWriter {
  let parts: (Blob | string)[] = []
  let buffer: string[] = []
  let size = 0
  return {
    save(filename) {
      parts.push(new Blob(buffer))
      getEnvironment().saveFile(filename, new Blob(parts, { type }))
    },
    write(text) {
      buffer.push(text)
      size += text.length
      // Wrap chunks to `Blob` storage to avoid out of JS memory error.
      if (size > 65536) {
        parts.push(new Blob(buffer))
        buffer = []
        size = 0
      }
    }
  }
}

function feedOutline(feed: FeedValue, indent: string): string {
  let loader = loaders[feed.loader]
  let url = loader.getOpmlUrl ? loader.getOpmlUrl(feed.url) : feed.url
  if (!url) return ''
  return (
    `${indent}<outline text="${escapeXml(feed.title)}" ` +
    `type="rss" xmlUrl="${escapeXml(url)}" />\n`
  )
}

function jsonRows(name: string, rows: object[]): string {
  let json = rows.map(row => `    ${JSON.stringify(row)}`).join(',\n')
  return `  "${name}": [\n${json}\n  ],\n`
}

async function writeJsonPages(
  file: FileWriter,
  name: string,
  load: (limit: number, offset: number) => Promise<object[]>,
  isStopped: () => boolean
): Promise<void> {
  file.write(`  "${name}": [`)
  let total = 0
  while (true) {
    let page = await load(ROWS_PER_PAGE, total)
    if (isStopped()) break
    for (let row of page) {
      file.write(`${total === 0 ? '\n' : ',\n'}    ${JSON.stringify(row)}`)
      total += 1
    }
    if (page.length < ROWS_PER_PAGE) break
  }
  file.write(total === 0 ? '],\n' : '\n  ],\n')
}

export const exportPage = createPage('export', () => {
  let stopped = false

  let $exportingOpml = atom(false)

  async function exportOpml(): Promise<void> {
    $exportingOpml.set(true)
    let file = createFileWriter('application/xml')
    file.write(
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<opml version="2.0">\n' +
        '  <head>\n' +
        '    <title>SlowReader Feeds</title>\n' +
        `    <dateCreated>${new Date(currentTime()).toISOString()}</dateCreated>\n` +
        '  </head>\n' +
        '  <body>\n'
    )

    let categories = await loadCategories()
    for (let feed of await loadFeedsByCategory(GENERAL_CATEGORY)) {
      file.write(feedOutline(feed, '    '))
    }
    for (let category of categories) {
      if (stopped) break
      file.write(`    <outline text="${escapeXml(category.title)}">\n`)
      for (let feed of await loadFeedsByCategory(category.id)) {
        file.write(feedOutline(feed, '      '))
      }
      file.write(`    </outline>\n`)
    }
    file.write('  </body>\n</opml>\n')

    if (stopped) {
      $exportingOpml.set(false)
      return
    }
    file.save(`slowreader-rss-feeds-${formatCurrentTime()}.opml`)
    $exportingOpml.set(false)
  }

  let $exportingBackup = atom(false)

  async function exportBackup(): Promise<void> {
    $exportingBackup.set(true)
    let file = createFileWriter('application/json')
    file.write('{\n')
    // `loadAccounts()` could add tokens, which must not leave this device
    let accounts = await getTables().accounts.load`ORDER BY "title"`
    file.write(jsonRows('accounts', accounts))
    file.write(jsonRows('categories', await loadCategories()))
    file.write(jsonRows('feeds', await loadFeeds()))
    file.write(jsonRows('filters', await loadFilters()))

    await writeJsonPages(file, 'posts', loadPostsForExport, () => stopped)
    file.write(jsonRows('reactions', await loadReactions()))
    await writeJsonPages(file, 'samples', loadSamplesForExport, () => stopped)

    let settings = {
      customPostFont: customPostFont.get(),
      disableHaptics: disableHaptics.get(),
      disableHotkeyHints: disableHotkeyHints.get(),
      fastPostsMaxAge: fastPostsMaxAge.get(),
      floatingMenu: floatingMenu.get(),
      generalReader: generalReader.get(),
      markReadOn: markReadOn.get(),
      newFeedPosts: newFeedPosts.get(),
      nightLock: nightLock.get(),
      openWarnings: openWarnings.get(),
      postFont: postFont.get(),
      postLineHeight: postLineHeight.get(),
      remindUseful: remindUseful.get(),
      removeTrackers: removeTrackers.get(),
      showReadFeeds: showReadFeeds.get(),
      showSensitiveMedia: showSensitiveMedia.get(),
      showUsageBalance: showUsageBalance.get(),
      textSize: textSize.get(),
      theme: theme.get(),
      trackUsage: trackUsage.get(),
      useQuietCursor: useQuietCursor.get(),
      useReducedMotion: useReducedMotion.get()
    } satisfies Settings
    file.write(`  "settings": ${JSON.stringify(settings)},\n`)
    // Counters of the last minute are not in the database yet
    await flushSeen()
    file.write(jsonRows('views', await loadViews()))
    file.write(`  "subprotocol": ${SUBPROTOCOL}\n}\n`)

    if (stopped) {
      $exportingBackup.set(false)
      return
    }
    file.save(`slowreader-${formatCurrentTime()}.json`)
    $exportingBackup.set(false)
  }

  return {
    exit() {
      stopped = true
    },
    exportBackup,
    exportingBackup: $exportingBackup,
    exportingOpml: $exportingOpml,
    exportOpml,
    params: {}
  }
})

export type ExportPage = ReturnType<typeof exportPage>
