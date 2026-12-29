import { loguxSubscribe, loguxUnsubscribe } from '@logux/actions'
import { type CrossTabClient, loadValue } from '@logux/client'
import type { SqlStore } from '@nanostores/sql'
import {
  atom,
  computed,
  effect,
  onMount,
  type ReadableAtom,
  type WritableAtom
} from 'nanostores'

import { client } from '../client.ts'
import { hasCloud } from '../settings.ts'

interface NumberMapStore<Key extends string> {
  get(): Record<Key, number>
  setKey(key: Key, value: number): void
}

export function increaseKey<Key extends string>(
  store: NumberMapStore<NoInfer<Key>>,
  key: Key,
  by = 1
): void {
  store.setKey(key, store.get()[key] + by)
}

/**
 * Wait until the store has `false`. Useful in tests for stores
 * like `page.loading` to avoid flaky `setTimeout`.
 */
export function waitLoading(store: ReadableAtom): Promise<void> {
  return new Promise<void>(resolve => {
    /* node:coverage ignore next 4 */
    if (store.get() === false) {
      resolve()
      return
    }
    let unbind = store.subscribe(state => {
      if (state === false) {
        unbind()
        resolve()
      }
    })
  })
}

export function nextValue(store: ReadableAtom): Promise<void> {
  return new Promise<void>(resolve => {
    let unbind = store.listen(() => {
      unbind()
      resolve()
    })
  })
}

/**
 * SQL store after the first query result.
 */
export type LoadedSqlStore<Value> = ReadableAtom<{
  status: 'ready'
  value: Value
}>

/**
 * Wait for the first query result. The store keeps the value, so it could
 * be used as loaded store.
 */
export async function waitSql<Value>(
  store: SqlStore<Value>
): Promise<LoadedSqlStore<Value>> {
  await loadValue(store)
  return store as LoadedSqlStore<Value>
}

/**
 * Subscribe to store and run callback on every store’s change until callback
 * return `true`.
 */
export function subscribeUntil<Value>(
  store: ReadableAtom<Value>,
  cb: (value: Value) => boolean | undefined
): void {
  if (!cb(store.get())) {
    let unbind = store.listen(value => {
      if (cb(value)) {
        unbind()
      }
    })
  }
}

/**
 * Value of async store, like `SqlStoreValue` from Nano Stores SQL.
 */
export type Loadable<Value> =
  | { status: 'loading' }
  | { status: 'ready'; value: Value }

export interface ListChanges<Item> {
  set(items: Item[]): void
  update(change: (items: Item[]) => Item[]): void
}

/**
 * List from the server’s `users/:id/:name` channel, which follows
 * the current client. It stays loading for users without cloud.
 */
export function channelList<Item>(
  name: string,
  listen: (logux: CrossTabClient, list: ListChanges<Item>) => (() => void)[]
): ReadableAtom<Loadable<Item[]>> {
  let $list = atom<Loadable<Item[]>>({ status: 'loading' })
  let changes: ListChanges<Item> = {
    set(items) {
      $list.set({ status: 'ready', value: items })
    },
    update(change) {
      let list = $list.get()
      if (list.status === 'ready') {
        $list.set({ status: 'ready', value: change(list.value) })
      }
    }
  }
  onMount($list, () => {
    return effect([client, hasCloud], (logux, cloud) => {
      $list.set({ status: 'loading' })
      if (!logux || !cloud) return undefined
      let channel = `users/${logux.options.userId}/${name}`
      let unbinds = listen(logux, changes)
      void logux.sync(loguxSubscribe({ channel }))
      return () => {
        for (let unbind of unbinds) unbind()
        void logux.sync(loguxUnsubscribe({ channel }))
      }
    })
  })
  return $list
}

/**
 * Store with the last loaded result of the query. It follows the query
 * only while it has listeners, so there is nothing to unbind on exit.
 *
 * Result is kept when `map` returns `undefined`, for instance, for a deleted
 * row.
 */
export function storeFromQuery<Value, Result>(
  $query: ReadableAtom<Loadable<Value>>,
  initial: Result,
  map: (value: Value) => Result | undefined
): ReadableAtom<Result> {
  let $result = atom(initial)
  onMount($result, () => {
    return $query.subscribe(query => {
      if (query.status !== 'ready') return
      let result = map(query.value)
      if (result !== undefined) $result.set(result)
    })
  })
  return $result
}

/**
 * Writable store of the row’s column for form controls like `Switch`.
 * It follows the row and saves user’s changes by `change`.
 */
export function storeFromColumn<Row extends object, Column extends keyof Row>(
  $row: ReadableAtom<{ value: Row | undefined }>,
  column: Column,
  fallback: Row[Column],
  change: (value: Row[Column]) => Promise<void>
): WritableAtom<Row[Column]> {
  let $value = atom(fallback)
  onMount($value, () => {
    let unbindRow = $row.subscribe(({ value: row }) => {
      if (row) $value.set(row[column])
    })
    let unbindValue = $value.listen(value => {
      let row = $row.get().value
      if (row && row[column] !== value) void change(value as Row[Column])
    })
    return () => {
      unbindRow()
      unbindValue()
    }
  })
  return $value
}

/**
 * Writable store for form controls like `<Switch>`. It shows `read()`
 * of the source and gives user’s changes to `write()` instead of keeping them.
 */
export function viewOf<Source, Value>(
  source: ReadableAtom<Source>,
  read: (value: Source) => Value,
  write: (value: Value) => void
): WritableAtom<Value> {
  let result = atom(read(source.get()))
  let setResult = result.set
  onMount(result, () => {
    return source.subscribe(value => {
      setResult(read(value))
    })
  })
  result.set = write
  return result
}

/**
 * `busyDuring()` takes it instead of `messages.get().key`, since user can change
 * the language, while the loader is on the screen.
 */
export function textOf<Key extends string>(
  messages: ReadableAtom<Record<NoInfer<Key>, string>>,
  key: Key
): ReadableAtom<string> {
  return computed(messages, values => values[key])
}

/**
 * Boolean view of two values of the setting for `<Switch>`.
 */
export function switchOf<Value extends string>(
  store: WritableAtom<Value>,
  on: Value,
  off: Value
): WritableAtom<boolean> {
  return viewOf(
    store,
    value => value === on,
    value => {
      if (value !== (store.get() === on)) store.set(value ? on : off)
    }
  )
}
