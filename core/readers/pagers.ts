import { atom, type ReadableAtom, type WritableAtom } from 'nanostores'

import { onPostsMoved } from '../later.ts'
import { currentTime } from '../lib/date.ts'
import {
  createPagination,
  moveToPage,
  type PaginationValue,
  setPagination
} from '../lib/pagination.ts'
import type { ReaderPost } from '../post.ts'
import {
  type FeedStores,
  loadPageCursors,
  loadPostsAbove,
  loadPostsPage,
  loadPostsRange,
  parseCursor,
  type PostCursor,
  type PostFilter,
  readAndMove,
  stringifyCursor,
  topCursor,
  trackChangedPosts,
  trackReadPosts
} from './common.ts'

/**
 * Post moved to Read later stays on the page with pressed Read later button
 * or a mark, and loses it on the return.
 */
function trackMoved(
  list: ReadableAtom<ReaderPost[]>,
  moved: WritableAtom<ReadonlySet<string>>
): () => void {
  return onPostsMoved((ids, later) => {
    let next = new Set(moved.get())
    for (let id of ids) {
      if (!later) {
        next.delete(id)
      } else if (list.get().some(post => post.id === id)) {
        next.add(id)
      }
    }
    moved.set(next)
  })
}

function withoutMoved(
  list: ReadableAtom<ReaderPost[]>,
  moved: ReadableAtom<ReadonlySet<string>>
): ReaderPost[] {
  return list.get().filter(post => !moved.get().has(post.id))
}

type Pager<Pagination> = {
  exit(): void
  list: ReadableAtom<ReaderPost[]>
  loading: WritableAtom<boolean>
  moved: ReadableAtom<ReadonlySet<string>>
  pagination: Pagination
  readingPage: ReadableAtom<boolean>
  readPage(): Promise<void>
}

export type NextPager = Pager<{
  hasNext: ReadableAtom<boolean>
  nextFrom: ReadableAtom<string | undefined>
  page: ReadableAtom<number>
  prevFrom: ReadableAtom<string | undefined>
  type: 'next'
}>

export type NumberPager = Pager<{
  pages: ReadableAtom<PaginationValue>
  type: 'number'
}>

/**
 * Fast reading has no total and moves by cursor, since the user should not
 * see how much is left.
 */
export function nextPager(
  filter: PostFilter,
  params: FeedStores,
  size: number
): NextPager {
  let exited = false
  let $loading = atom(true)
  let $readingPage = atom(false)
  let $list = atom<ReaderPost[]>([])
  let $moved = atom<ReadonlySet<string>>(new Set())
  let $hasNext = atom(false)
  let $nextFrom = atom<string | undefined>()
  let $prevFrom = atom<string | undefined>()
  let $page = atom(0)

  let openAt = currentTime()
  let request = 0

  /**
   * After `readPage()` unread posts above the next page are the same, so
   * the previous cursor is reused instead of a query, which would see the read
   * marks only after the background write.
   */
  let keepPrevFrom = false

  async function loadPage(from: string | undefined): Promise<void> {
    let current = ++request
    let keep = keepPrevFrom
    keepPrevFrom = false
    let movedNext = keep || (!!from && from === $nextFrom.get())
    let movedPrev = !!from && from === $prevFrom.get()
    let cursor = parseCursor(from) ?? topCursor(openAt)
    let [posts, above] = await Promise.all([
      loadPostsPage(filter, cursor, size + 1),
      from && !keep ? loadPostsAbove(filter, cursor, size + 1) : undefined
    ])
    if (exited || current !== request) return

    let list = posts.slice(0, size)
    let last = list[list.length - 1]
    $hasNext.set(posts.length > size)
    $nextFrom.set(last && stringifyCursor(last))
    if (!keep) {
      if (!above || above.length === 0) {
        $prevFrom.set(undefined)
      } else {
        let prevFrom = stringifyCursor(above[size] ?? topCursor(openAt))
        $prevFrom.set(prevFrom === from ? undefined : prevFrom)
      }
    }
    if (!from) {
      $page.set(0)
    } else if (movedNext) {
      $page.set($page.get() + 1)
    } else if (movedPrev) {
      $page.set($page.get() - 1)
    } else {
      $page.set(Math.ceil((above?.length ?? 0) / size))
    }
    $list.set(list)
    $loading.set(false)
  }

  let unbindFrom = params.from.subscribe(value => {
    $loading.set(true)
    void loadPage(value)
  })
  let unbindRead = trackReadPosts(filter, $list, $moved)
  let unbindMoved = trackMoved($list, $moved)
  let unbindChanged = trackChangedPosts($list)

  return {
    exit() {
      exited = true
      unbindFrom()
      unbindRead()
      unbindMoved()
      unbindChanged()
    },
    list: $list,
    loading: $loading,
    moved: $moved,
    pagination: {
      hasNext: $hasNext,
      nextFrom: $nextFrom,
      page: $page,
      prevFrom: $prevFrom,
      type: 'next'
    },
    readingPage: $readingPage,
    async readPage(): Promise<void> {
      let next = $hasNext.get() ? $nextFrom.get() : undefined
      keepPrevFrom = !!next
      // Fast reading moves to the next category, and new posts wait there
      await readAndMove(
        filter,
        params,
        withoutMoved($list, $moved),
        next,
        $readingPage
      )
    }
  }
}

/**
 * Slow reading shows page numbers, so the user could plan the reading.
 */
export function numberPager(
  filter: PostFilter,
  params: FeedStores,
  size: number
): NumberPager {
  let exited = false
  let $loading = atom(true)
  let $readingPage = atom(false)
  let $list = atom<ReaderPost[]>([])
  let $moved = atom<ReadonlySet<string>>(new Set())
  let $pages = createPagination(1)

  let cursors: PostCursor[] = []
  let request = 0

  async function loadPage(page: number): Promise<void> {
    let current = ++request
    let cursor = cursors[page]
    let posts = cursor
      ? await loadPostsRange(filter, cursor, cursors[page + 1])
      : []
    if (exited || current !== request) return
    moveToPage($pages, page)
    $list.set(posts)
    $loading.set(false)
  }

  let unbindFrom = (): void => {}
  let unbindRead = trackReadPosts(filter, $list, $moved)
  let unbindMoved = trackMoved($list, $moved)
  let unbindChanged = trackChangedPosts($list)
  async function start(): Promise<void> {
    cursors = await loadPageCursors(filter, size)
    if (exited) return
    setPagination($pages, cursors.length)
    unbindFrom = params.from.subscribe(value => {
      $loading.set(true)
      void loadPage(value ? parseInt(value) : 0)
    })
  }
  void start()

  return {
    exit() {
      exited = true
      unbindFrom()
      unbindRead()
      unbindMoved()
      unbindChanged()
    },
    list: $list,
    loading: $loading,
    moved: $moved,
    pagination: {
      pages: $pages,
      type: 'number'
    },
    readingPage: $readingPage,
    async readPage(): Promise<void> {
      let reopen = await readAndMove(
        filter,
        params,
        withoutMoved($list, $moved),
        $pages.get().hasNext ? `${$pages.get().page + 1}` : undefined,
        $readingPage
      )
      if (reopen) {
        unbindFrom()
        $moved.set(new Set())
        $loading.set(true)
        await start()
      }
    }
  }
}
