import { persistentAtom } from '@nanostores/persistent'
import {
  atom,
  computed,
  type ReadableAtom,
  type StoreValue,
  type WritableAtom
} from 'nanostores'

import { getEnvironment } from './environment.ts'
import { NotFoundError } from './errors.ts'
import { loadFeed } from './feed.ts'
import { getLayoutVariants } from './lib/keyboard-layout.ts'
import {
  FEED_ROUTES,
  type MenuFeed,
  type MenuPlace,
  menuPlaces,
  nextMenuRoute,
  pageNames,
  SETTINGS_ROUTES
} from './menu.ts'
import {
  commonMessages,
  feedsMessages,
  laterMessages,
  navbarMessages,
  paletteMessages
} from './messages/index.ts'
import { laterPage } from './pages/later.ts'
import { shownReader } from './reader.ts'
import type { Reader } from './readers/index.ts'
import { refreshOrOpenPopup } from './refresh.ts'
import {
  navigate,
  openPopup,
  type ParamlessRouteName,
  toRoute
} from './router.ts'

export interface PaletteRow {
  feed?: MenuFeed
  id: string
  /**
   * Focus should go to the page or popup opened by the row.
   */
  opens?: boolean
  reading?: 'fast' | 'slow'
  run: () => Promise<void> | void
  title: string
}

export interface Palette {
  actions: ReadableAtom<readonly PaletteRow[]>
  found: ReadableAtom<PaletteRow[]>
  query: WritableAtom<string>
  recent: ReadableAtom<PaletteRow[]>
  run(row: PaletteRow): Promise<void>
}

export const recentPlaces = persistentAtom<string[]>('slowreader:palette', [], {
  decode: value => JSON.parse(value) as string[],
  encode: value => JSON.stringify(value)
})

function openRow(route: ParamlessRouteName, title: string): PaletteRow {
  return {
    id: route,
    opens: true,
    run() {
      navigate(toRoute(route))
    },
    title
  }
}

function placeRow(place: MenuPlace, general: string): PaletteRow {
  let { id, reading, title, type } = place
  return {
    feed: type === 'feed' ? place : undefined,
    id: `${reading}:${id}`,
    opens: true,
    reading,
    async run() {
      if (type === 'category') {
        navigate({ params: { category: id }, popups: [], route: reading })
      } else if (reading === 'slow') {
        navigate({ params: { feed: id }, popups: [], route: 'slow' })
      } else {
        // Fun has no page for a single feed
        let feed = await loadFeed(id)
        if (!feed) throw new NotFoundError()
        openPopup('feed', feed.url)
      }
    },
    title: title || general
  }
}

function hasUnread(reader: Reader): boolean {
  if (!('readPage' in reader)) return false
  let moved = reader.moved.get()
  return (
    reader.pagination.type === 'next' ||
    reader.list.get().some(post => !post.read && !moved.has(post.id))
  )
}

function getActions(
  t: StoreValue<typeof paletteMessages>,
  navbar: StoreValue<typeof navbarMessages>,
  feeds: StoreValue<typeof feedsMessages>,
  common: StoreValue<typeof commonMessages>
): PaletteRow[] {
  let actions: PaletteRow[] = [
    {
      id: 'refresh',
      run: refreshOrOpenPopup,
      title: navbar.refresh
    }
  ]

  let reader = shownReader.get() as Reader | undefined
  if (reader && 'readPage' in reader && hasUnread(reader)) {
    actions.push({
      id: 'readPage',
      opens: true,
      run: () => reader.readPage(),
      title: feeds.readPageAndNext
    })
  }

  let next = nextMenuRoute.get()
  if (next) {
    actions.push({
      id: 'nextFeed',
      opens: true,
      run() {
        navigate({ ...next, popups: [] })
      },
      title: t.nextFeed
    })
  }

  actions.push(
    openRow('slow', t.open({ name: common.slow })),
    openRow('fast', t.open({ name: common.fast })),
    openRow('add', navbar.add)
  )

  if (getEnvironment().clipboard.readable.get()) {
    actions.push({
      id: 'paste',
      opens: true,
      run() {
        navigate(toRoute('later'))
        return laterPage().addFromClipboard()
      },
      title: t.paste
    })
  }
  return actions
}

function normalize(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
}

function hasInOrder(text: string, letters: string): boolean {
  let index = -1
  for (let letter of letters) {
    index = text.indexOf(letter, index + 1)
    if (index === -1) return false
  }
  return true
}

interface Indexed {
  initials: string
  row: PaletteRow
  text: string
  title: string
}

// Every key press checks all feeds, so slow RegExp is here and not in search
function toIndex(row: PaletteRow): Indexed {
  let title = normalize(row.title)
  let text = ` ${title.replace(/[^\p{L}\p{N}]+/gu, ' ')}`
  let initials = text
    .split(' ')
    .map(word => word[0])
    .join('')
  return { initials, row, text, title }
}

/**
 * Less is better. `undefined` if the title does not fit the query.
 */
function rank(
  { initials, text, title }: Indexed,
  query: string
): number | undefined {
  if (title.startsWith(query)) return 0
  let words = query.split(/\s+/)
  if (words.every(word => title.includes(word))) {
    return words.every(word => text.includes(` ${word}`)) ? 1 : 2
  }

  let letters = words.join('')
  if (initials.includes(letters)) return 3
  // Without it short query finds almost every feed
  let start = text.indexOf(` ${letters[0]}`)
  return start !== -1 && hasInOrder(text.slice(start), letters) ? 4 : undefined
}

function search(index: readonly Indexed[], query: string): PaletteRow[] {
  let queries = getLayoutVariants(query.trim().toLowerCase()).map(normalize)
  let found: [number, PaletteRow][] = []
  for (let item of index) {
    let ranks = queries
      .map(i => rank(item, i))
      .filter(i => typeof i !== 'undefined')
    if (ranks.length > 0) found.push([Math.min(...ranks), item.row])
  }
  return found
    .toSorted((a, b) => a[0] - b[0])
    .slice(0, 20)
    .map(i => i[1])
}

/**
 * Fast way to any feed, category, page, or action. Client adds own actions,
 * which core does not know.
 */
export function createPalette(
  $clientActions: ReadableAtom<readonly PaletteRow[]>
): Palette {
  let $query = atom('')
  let $actions = computed(
    [
      $clientActions,
      paletteMessages,
      navbarMessages,
      feedsMessages,
      commonMessages
    ],
    (clientActions, ...messages) => [
      ...getActions(...messages),
      ...clientActions
    ]
  )

  let $places = computed(
    [menuPlaces, pageNames, laterMessages, commonMessages],
    (places, names, later, common): PaletteRow[] => [
      ...places.map(place => placeRow(place, common.generalCategory)),
      openRow('later', later.title),
      ...[...FEED_ROUTES, ...SETTINGS_ROUTES]
        .filter(route => route !== 'add')
        .map(route => openRow(route, names[route]))
    ]
  )

  let $index = computed([$places, $actions], (places, actions) =>
    [...places, ...actions].map(toIndex)
  )

  return {
    actions: $actions,
    found: computed([$index, $query], (index, query) =>
      query.trim() === '' ? [] : search(index, query)
    ),
    query: $query,
    recent: computed([$places, recentPlaces], (places, ids) =>
      ids
        .map(id => places.find(row => row.id === id))
        .filter(row => typeof row !== 'undefined')
    ),
    async run(row) {
      if (!$actions.get().some(action => action.id === row.id)) {
        recentPlaces.set(
          [row.id, ...recentPlaces.get().filter(id => id !== row.id)].slice(
            0,
            5
          )
        )
      }
      await row.run()
    }
  }
}
