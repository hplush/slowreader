import { atom, computed } from 'nanostores'

import { NotFoundError } from '../errors.ts'
import {
  checkSamples,
  type FilterAction,
  type FilterPostChanges,
  type FilterScope,
  type FilterValue,
  addFilter,
  changeFilter,
  deleteFilter,
  findFilterChanges,
  getFilterScope,
  getFilterScopeColumns,
  getScopeFilters,
  loadFilter,
  loadScopeFilters,
  moveFilterDown,
  moveFilterUp,
  type SampleGroup,
  type SampleOutcome,
  type SamplesCheck
} from '../filter.ts'
import { debounceTask } from '../lib/debounce.ts'
import {
  parseFilterQuery,
  printFilterQuery,
  type QueryError
} from '../lib/filter-query.ts'
import { filtersMessages, organizeMessages } from '../messages/index.ts'
import { getPostTitle, loadPostsById } from '../post.ts'
import { sampleToPost } from '../reactions.ts'
import { closeLastPopup } from '../router.ts'
import { type CreatedLoadedPopup, definePopup } from './common.ts'
import { getPostPopupParam } from './post.ts'

function parseNewParam(param: string): FilterScope | undefined {
  if (param === 'new:global') return { global: true }
  let feedId = /^new:feed:(.+)$/.exec(param)?.[1]
  return feedId ? { feedId } : undefined
}

type FiltersMessages = ReturnType<typeof filtersMessages.get>

function queryErrorToText(error: QueryError, t: FiltersMessages): string {
  let text = error.values
    ? t.errorValues({ values: error.values.join(', ') })
    : t[`${error.code}Error` as const]
  return t.errorAt({ error: text, position: error.position + 1 })
}

type CheckedOutcome = Exclude<SampleOutcome, 'none'>

const SAMPLE_MESSAGES = {
  dislike: {
    delete: 'dislikeDelete',
    fast: 'dislikeFast',
    slow: 'dislikeSlow',
    unknown: 'dislikeUnknown'
  },
  like: {
    delete: 'likeDelete',
    fast: 'likeFast',
    slow: 'likeSlow',
    unknown: 'likeUnknown'
  },
  open: {
    delete: 'openDelete',
    fast: 'openFast',
    slow: 'openSlow',
    unknown: 'openUnknown'
  }
} as const satisfies Record<
  SampleGroup,
  Record<CheckedOutcome, keyof FiltersMessages>
>

/**
 * Deleting or moving to Fun is good for disliked posts and bad for others,
 * moving to Useful is the opposite.
 */
function getSampleTone(
  group: SampleGroup,
  outcome: CheckedOutcome
): 'bad' | 'good' | 'unknown' {
  if (outcome === 'unknown') return 'unknown'
  let demoted = outcome !== 'slow'
  return demoted === (group === 'dislike') ? 'good' : 'bad'
}

export type FilterAffectedPost = {
  id: string
  param: string
  title: string
}

const TONES = ['bad', 'unknown', 'good']

const GROUP_LABELS = {
  dislike: 'dislikedPosts',
  like: 'likedPosts',
  open: 'openedPosts'
} as const

const ACTIONS = ['delete', 'slow', 'fast'] as const

const FIRST_LIMITS = { delete: 10, fast: 10, slow: 10 }

export const filter = definePopup('filter', async param => {
  let scope = parseNewParam(param)
  let existing: FilterValue | undefined
  if (!scope) {
    existing = await loadFilter(param)
    if (!existing) throw new NotFoundError()
    scope = getFilterScope(existing)
  }
  let filterScope = scope

  let $query = atom(existing?.query ?? '')
  let $action = atom<FilterAction>(existing?.action ?? 'delete')
  let $focused = atom(false)
  let $samples = atom<SamplesCheck | undefined>()
  let $reactedLimit = atom(10)
  let $changes = atom<FilterPostChanges | undefined>()
  let $limits = atom<Record<FilterAction, number>>(FIRST_LIMITS)
  let $loaded = atom<Map<string, FilterAffectedPost>>(new Map())
  let $saving = atom(false)

  let $parsed = computed($query, query => parseFilterQuery(query))

  let check = debounceTask(async () => {
    let parsed = $parsed.get()
    if (!parsed.valid) {
      $samples.set(undefined)
      $changes.set(undefined)
      return
    }
    let saved = await loadScopeFilters(filterScope)
    let id = existing?.id ?? ''
    let candidate: FilterValue = {
      ...getFilterScopeColumns(filterScope),
      action: $action.get(),
      changedAt: null,
      id,
      priority:
        saved.find(i => i.id === id)?.priority ?? Number.MAX_SAFE_INTEGER,
      query: printFilterQuery(parsed.tree)
    }
    let list = [...saved.filter(i => i.id !== id), candidate]
    let [samples, changes] = await Promise.all([
      checkSamples(filterScope, $focused.get() ? [candidate] : list),
      findFilterChanges(filterScope, list)
    ])
    if (parsed !== $parsed.get()) return
    $samples.set(samples)
    $reactedLimit.set(10)
    $limits.set(FIRST_LIMITS)
    $changes.set(changes)
  }, 300)

  let loadPosts = debounceTask(async () => {
    let changes = $changes.get()
    let limits = $limits.get()
    let shown = changes
      ? ACTIONS.flatMap(action => changes[action].slice(0, limits[action]))
      : []
    let posts = await loadPostsById(shown)
    $loaded.set(
      new Map(
        posts.map(post => [
          post.id,
          {
            id: post.id,
            param: getPostPopupParam(post),
            title: getPostTitle(post)
          }
        ])
      )
    )
  }, 0)

  let unbinds = [
    ...[$query, $action, $focused].map(store => {
      return store.listen(() => {
        check.call()
      })
    }),
    ...[$changes, $limits].map(store => {
      return store.listen(() => {
        loadPosts.call()
      })
    })
  ]
  check.call()

  return {
    action: $action,
    canSave: computed($parsed, parsed => parsed.valid),
    changes: computed(
      [$changes, $limits, $loaded, filtersMessages],
      (changes, limits, loaded, t) => {
        if (!changes) return []
        let titles = {
          delete: t.unreadDelete,
          fast: t.unreadFast,
          slow: t.unreadSlow
        }
        return ACTIONS.flatMap(action => {
          let ids = changes[action]
          if (ids.length === 0) return []
          return [
            {
              action,
              hasMore: ids.length > limits[action],
              posts: ids
                .slice(0, limits[action])
                .flatMap(id => loaded.get(id) ?? []),
              text: titles[action](ids.length)
            }
          ]
        })
      }
    ),
    check: computed([$samples, filtersMessages], (samples, t) => {
      if (!samples) return []
      return (['like', 'open', 'dislike'] as const).flatMap(group => {
        return (['delete', 'fast', 'slow', 'unknown'] as const).flatMap(
          outcome => {
            let count = samples.counts[group][outcome]
            if (count === 0) return []
            return [
              {
                text: t[SAMPLE_MESSAGES[group][outcome]](count),
                tone: getSampleTone(group, outcome)
              }
            ]
          }
        )
      })
    }),
    reacted: computed(
      [$samples, $reactedLimit, organizeMessages],
      (samples, limit, organize) => {
        let affected = (samples?.affected ?? [])
          .map(sample => {
            let post = sampleToPost(sample, sample.url)
            return {
              hint: organize[GROUP_LABELS[sample.group]],
              id: sample.id,
              param: getPostPopupParam(sample),
              title: getPostTitle(post),
              tone: getSampleTone(sample.group, sample.outcome)
            }
          })
          .toSorted((a, b) => TONES.indexOf(a.tone) - TONES.indexOf(b.tone))
        return {
          hasMore: affected.length > limit,
          posts: affected.slice(0, limit)
        }
      }
    ),
    destroy() {
      check.cancel()
      loadPosts.cancel()
      for (let unbind of unbinds) unbind()
    },
    queryError: computed(
      [$query, $parsed, filtersMessages],
      (query, parsed, t) => {
        if (parsed.valid || query.trim() === '') return undefined
        return queryErrorToText(parsed.error, t)
      }
    ),
    exists: !!existing,
    focused: $focused,
    async moveDown(): Promise<void> {
      await moveFilterDown(existing!.id)
      check.call()
    },
    async moveUp(): Promise<void> {
      await moveFilterUp(existing!.id)
      check.call()
    },
    place: computed(getScopeFilters(filterScope), filters => {
      if (filters.status === 'loading' || !existing) return undefined
      let index = filters.value.findIndex(i => i.id === existing.id)
      if (index === -1) return undefined
      return { count: filters.value.length, number: index + 1 }
    }),
    query: $query,
    async remove(): Promise<void> {
      closeLastPopup()
      await deleteFilter(existing!.id)
    },
    async save(): Promise<void> {
      if (!$parsed.get().valid) return
      let query = $query.get().trim()
      $saving.set(true)
      try {
        if (existing) {
          await changeFilter(existing.id, { action: $action.get(), query })
        } else {
          await addFilter({
            ...getFilterScopeColumns(filterScope),
            action: $action.get(),
            query
          })
        }
      } finally {
        $saving.set(false)
      }
      closeLastPopup()
    },
    saving: $saving,
    scope: filterScope,
    showMoreReacted(): void {
      $reactedLimit.set($reactedLimit.get() + 10)
    },
    showMore(action: FilterAction): void {
      let limits = $limits.get()
      $limits.set({ ...limits, [action]: limits[action] + 10 })
    }
  }
})

export type FilterPopup = CreatedLoadedPopup<typeof filter>
