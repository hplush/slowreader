import { nanoid } from 'nanoid/non-secure'
import { atom, computed, type ReadableAtom } from 'nanostores'

import {
  errorToMessage,
  HTTPStatusError,
  isNotFoundError,
  NotFoundError,
  UserFacingError,
  warn
} from '../errors.ts'
import { type FeedValue, getFeed, loadFeed } from '../feed.ts'
import { type Loadable, subscribeUntil } from '../lib/stores.ts'
import { navigate, type PopupName } from '../router.ts'

type Extra = {
  destroy: () => void
}

export type BasePopup<
  Name extends PopupName = PopupName,
  Loading extends boolean = boolean,
  NotFound extends boolean = boolean,
  ErrorMessage extends string | undefined = string | undefined
> = {
  destroy(): void
  readonly error: ErrorMessage
  readonly loading: ReadableAtom<Loading>
  readonly name: Name
  readonly notFound: NotFound
  readonly param: string
  readonly uniqueId: string
}

export interface PopupCreator<
  Name extends PopupName,
  Rest extends Extra = Extra
> {
  (
    param: string
  ):
    | (BasePopup<Name, false, false, undefined> & Rest)
    | BasePopup<Name, false, false, string>
    | BasePopup<Name, false, true, undefined>
    | BasePopup<Name, true, false, undefined>
}

export type LoadedPopup<Popup extends BasePopup> = Extract<
  Popup,
  { error: undefined; loading: ReadableAtom<false>; notFound: false }
>

export type CreatedLoadedPopup<Creator extends PopupCreator<PopupName>> =
  LoadedPopup<ReturnType<Creator>>

export function getPopupId(name: PopupName, param: string): string {
  return `${name}-${param.replace(/[^\w]/g, '_')}-popup`
}

/**
 * Page to open in browser, when the popup could not show it.
 */
export function getPopupUrl(popup: BasePopup): string | undefined {
  let url = popup.param.replace(/^read:/, '')
  return /^https?:\/\//.test(url) ? url : undefined
}

export function definePopup<Name extends PopupName, Rest extends Extra>(
  name: Name,
  builder: (param: string, setParam: (next: string) => void) => Promise<Rest>
): PopupCreator<Name, Rest> {
  let creator: PopupCreator<Name, Rest> = param => {
    let destroyed = false
    let rest: Rest | undefined
    let loading = atom(true)
    let popup = {
      destroy() {
        destroyed = true
        rest?.destroy()
      },
      error: undefined as string | undefined,
      loading,
      name,
      notFound: false,
      param,
      uniqueId: nanoid()
    }

    function setParam(next: string): void {
      let prev = popup.param
      popup.param = next
      navigate(route => {
        return {
          ...route,
          popups: route.popups.map(i => {
            return i.popup === name && i.param === prev
              ? { param: next, popup: name }
              : i
          })
        }
      }, true)
    }

    loading.set(true)
    builder(param, setParam)
      .then(extra => {
        rest = extra
        if (destroyed) extra.destroy()
        for (let i in rest) {
          // @ts-expect-error Too complex case for TypeScript
          popup[i] = extra[i]
        }
        loading.set(false)
      })
      .catch((e: unknown) => {
        if (isNotFoundError(e) || HTTPStatusError.is(e, [404, 410])) {
          popup.notFound = true
        } else {
          if (!(e instanceof UserFacingError)) warn(e)
          popup.error = errorToMessage(e)
        }
        popup.destroy()
        loading.set(false)
      })
    return popup as ReturnType<PopupCreator<Name, Rest>>
  }
  return creator
}

/**
 * Keeps the list loaded while the popup is open.
 */
export async function loadListItem<Item extends { id: string }>(
  $list: ReadableAtom<Loadable<Item[]>>,
  id: string
): Promise<{ $item: ReadableAtom<Item | undefined>; unbind: () => void }> {
  let unbind = $list.listen(() => {})
  let items = await new Promise<Item[]>(resolve => {
    subscribeUntil($list, list => {
      if (list.status === 'loading') return false
      resolve(list.value)
      return true
    })
  })
  if (!items.some(i => i.id === id)) {
    unbind()
    throw new NotFoundError()
  }
  let $item = computed($list, list => {
    return list.status === 'ready'
      ? list.value.find(i => i.id === id)
      : undefined
  })
  return { $item, unbind }
}

export async function loadPopupFeed(
  feedId: string
): Promise<{ $feed: ReadableAtom<FeedValue>; unbindFeed: () => void }> {
  let found = await loadFeed(feedId)
  if (!found) throw new NotFoundError()
  let $feed = atom(found)
  let unbindFeed = getFeed(feedId).subscribe(row => {
    if (row.status === 'ready' && row.value) $feed.set(row.value)
  })
  return { $feed, unbindFeed }
}
