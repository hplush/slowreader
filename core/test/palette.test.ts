import { atom, keepMount } from 'nanostores'
import { deepEqual, equal, rejects } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'

import {
  addCategory,
  addFeed,
  addPost,
  createPalette,
  deleteFeed,
  laterMessages,
  loadPost,
  pages,
  type Palette,
  type PaletteRow,
  recentPlaces,
  router,
  testFeed,
  testPost
} from '../index.ts'
import {
  cleanClient,
  getErrorText,
  openRoute,
  setTestClipboard,
  setTestTranslation,
  startClient,
  waitUntil
} from './utils.ts'

function open(clientActions: PaletteRow[] = []): Palette {
  let palette = createPalette(atom(clientActions))
  keepMount(palette.found)
  keepMount(palette.recent)
  return palette
}

function find(palette: Palette, query: string): string[] {
  palette.query.set(query)
  return palette.found.get().map(i => i.title)
}

function get(rows: readonly PaletteRow[], id: string): PaletteRow {
  let row = rows.find(i => i.id === id)
  if (!row) throw new Error(`No ${id}`)
  return row
}

describe('palette', () => {
  beforeEach(() => {
    startClient()
    recentPlaces.set([])
  })

  afterEach(async () => {
    await cleanClient()
  })

  test('finds feeds, categories, pages, and actions', async () => {
    let category = await addCategory({ title: 'Culture' })
    let slow = await addFeed(
      testFeed({
        categoryId: category,
        reading: 'slow',
        title: 'Film School Rejects'
      })
    )
    let fast = await addFeed(
      testFeed({
        categoryId: category,
        reading: 'fast',
        title: 'Café films',
        url: 'https://cafe.example.com/'
      })
    )
    await addFeed(testFeed({ reading: 'fast', title: 'xkcd' }))
    let palette = open([{ id: 'update', run() {}, title: 'Update app' }])
    await waitUntil(() => find(palette, 'xkcd').length > 0)

    deepEqual(find(palette, ' '), [])
    deepEqual(find(palette, 'fil'), [
      'Film School Rejects',
      'Filters',
      'Café films'
    ])
    deepEqual(find(palette, 'cafe'), ['Café films'])
    deepEqual(find(palette, 'rej school'), ['Film School Rejects'])
    deepEqual(find(palette, 'ilm'), ['Café films', 'Film School Rejects'])
    deepEqual(find(palette, 'general'), ['General'])
    deepEqual(find(palette, 'nothing like this'), [])
    deepEqual(find(palette, 'update'), ['Update app'])
    deepEqual(find(palette, 'add f'), ['Add feed'])

    find(palette, 'culture')
    deepEqual(
      palette.found.get().map(i => i.reading),
      ['fast', 'slow']
    )
    await palette.run(palette.found.get()[1]!)
    deepEqual(router.get(), {
      params: { category },
      popups: [],
      route: 'slow'
    })

    find(palette, 'film')
    await palette.run(get(palette.found.get(), `slow:${slow}`))
    deepEqual(router.get(), {
      params: { feed: slow },
      popups: [],
      route: 'slow'
    })

    await palette.run(get(palette.found.get(), `fast:${fast}`))
    deepEqual(router.get().popups, [
      { param: 'https://cafe.example.com/', popup: 'feed' }
    ])

    let row = get(palette.found.get(), `fast:${fast}`)
    await deleteFeed(fast)
    await rejects(palette.run(row), { name: 'NotFoundError' })

    find(palette, 'filters')
    await palette.run(get(palette.found.get(), 'filters'))
    equal(router.get().route, 'filters')
  })

  test('finds by first letters and with missed letters', async () => {
    await addFeed(testFeed({ title: 'Habr Engineering' }))
    await addFeed(testFeed({ title: 'Hacker News' }))
    await addFeed(testFeed({ title: 'Dezeen' }))
    let palette = open()
    await waitUntil(() => find(palette, 'dezeen').length > 0)

    deepEqual(find(palette, 'hn'), ['Hacker News', 'Habr Engineering'])
    deepEqual(find(palette, 'рт'), ['Hacker News', 'Habr Engineering'])
    deepEqual(find(palette, 'dzn'), ['Dezeen'])
    deepEqual(find(palette, 'dezen'), ['Dezeen'])
    deepEqual(find(palette, 'zn'), [])
    deepEqual(find(palette, 'dezene'), [])
  })

  test('fixes wrong keyboard layout', async () => {
    let titles = ['Хабр 24', 'Світ', 'Навіны', 'Ειδήσεις', 'חדשות', 'AC/DC']
    for (let title of titles) await addFeed(testFeed({ title }))
    let palette = open()
    await waitUntil(() => find(palette, 'ac/dc').length > 0)

    for (let query of ['ашдеукы', 'ашдеукі', 'φιλτερσ', 'כןךאקרד']) {
      deepEqual(find(palette, query), ['Filters'])
    }
    equal(find(palette, 'зўыеы')[0], 'Posts')
    let queries = ['[f,h 24', 'cdsn', 'yfdbys', 'eid;hseiw', 'jsau,', 'ac/dc']
    deepEqual(
      queries.map(query => find(palette, query)),
      titles.map(title => [title])
    )
    // `/` is on Q in Hebrew
    deepEqual(find(palette, 'q'), [])
  })

  test('remembers last opened places', async () => {
    let palette = open()
    deepEqual(palette.recent.get(), [])

    for (let title of [
      'About the app',
      'Filters',
      'Coach',
      'Import',
      'Export',
      'Filters',
      'Categories'
    ]) {
      find(palette, title)
      await palette.run(palette.found.get()[0]!)
    }
    await palette.run(get(palette.actions.get(), 'add'))
    deepEqual(
      palette.recent.get().map(i => i.title),
      ['Categories', 'Filters', 'Export', 'Import', 'Coach']
    )

    deepEqual(
      open()
        .recent.get()
        .map(i => i.id),
      ['categories', 'filters', 'export', 'import', 'coach']
    )
  })

  test('shows only actions which are possible now', () => {
    openRoute({ params: {}, route: 'about' })
    deepEqual(
      open()
        .actions.get()
        .map(i => i.id),
      ['refresh', 'slow', 'fast', 'add', 'paste']
    )
  })

  test('reads the page and opens the next feed', async () => {
    let feed1 = await addFeed(testFeed({ reading: 'slow', title: '1' }))
    let feed2 = await addFeed(testFeed({ reading: 'slow', title: '2' }))
    let post = await addPost(testPost({ feedId: feed1, reading: 'slow' }))
    await addPost(testPost({ feedId: feed2, reading: 'slow' }))
    openRoute({ params: { feed: feed1 }, route: 'slow' })
    await waitUntil(() =>
      open()
        .actions.get()
        .some(i => i.id === 'readPage')
    )

    let palette = open()
    deepEqual(
      palette.actions.get().map(i => i.id),
      ['refresh', 'readPage', 'nextFeed', 'slow', 'fast', 'add', 'paste']
    )
    await palette.run(get(palette.actions.get(), 'nextFeed'))
    deepEqual(router.get().params, { feed: feed2 })

    openRoute({ params: { feed: feed1 }, route: 'slow' })
    await waitUntil(() =>
      open()
        .actions.get()
        .some(i => i.id === 'readPage')
    )
    await palette.run(get(open().actions.get(), 'readPage'))
    equal((await loadPost(post))!.read, 1)
  })

  test('opens Useful and Fun from any page', async () => {
    openRoute({ params: {}, route: 'about' })
    let palette = open()
    equal(get(palette.actions.get(), 'fast').title, 'Open Fun')
    await palette.run(get(palette.actions.get(), 'fast'))
    equal(router.get().route, 'fast')
    await palette.run(get(palette.actions.get(), 'slow'))
    equal(router.get().route, 'slow')
  })

  test('adds link from the clipboard to Read later', async t => {
    setTestClipboard('not a link')
    let palette = open()
    keepMount(palette.actions)
    await palette.run(get(palette.actions.get(), 'paste'))
    equal(router.get().route, 'later')
    equal(getErrorText(pages.later().failure), laterMessages.get().notUrl)

    await setTestTranslation(t, {
      later: { notUrl: 'Не ссылка' },
      navbar: { refresh: 'Обновить' }
    })
    equal(getErrorText(pages.later().failure), 'Не ссылка')
    equal(get(palette.actions.get(), 'refresh').title, 'Обновить')
    deepEqual(find(palette, 'обновить'), ['Обновить'])
  })
})
