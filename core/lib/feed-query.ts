import { FILTER_VIA } from './filter-query.ts'

export const FEED_FORMATS = ['rss', 'atom', 'rss1', 'jsonfeed'] as const

export const FEED_SORTS = [
  'title',
  'liked',
  'disliked',
  'seen',
  'frequency',
  'last'
] as const

export type FeedSortName = (typeof FEED_SORTS)[number]

const NUMBER_NAMES = ['liked', 'disliked', 'seen', 'last'] as const

type NumberKey = `${(typeof NUMBER_NAMES)[number]}${'<' | '>'}`

/**
 * Number filters have own key for every sign, since `seen:<10 seen:>2`
 * are two filters.
 */
export type FeedQueryValues = {
  account: string
  category: string
  format: (typeof FEED_FORMATS)[number]
  reading: 'fun' | 'useful'
  via: (typeof FILTER_VIA)[number]
} & Record<NumberKey, number>

export type FeedQueryKey = keyof FeedQueryValues

export type FeedQuery = {
  filters: Partial<FeedQueryValues>
  text: string[]
}

type Word =
  | { key: FeedQueryKey; raw: string; value: number | string }
  | { key: undefined; raw: string; text: string }

function isSpace(char: string): boolean {
  return char.trim() === ''
}

function toFilter(word: string): undefined | Word {
  let number = /^(liked|disliked|seen|last):([<>])(\d+)$/i.exec(word)
  if (number) {
    return {
      key: `${number[1]!.toLowerCase()}${number[2]!}` as NumberKey,
      raw: word,
      value: Number(number[3])
    }
  }
  let match = /^(\w+):(.+)$/.exec(word)
  if (!match) return undefined
  let name = match[1]!.toLowerCase()
  let value = match[2]!
  let lower = value.toLowerCase()
  if ((name === 'account' || name === 'category') && /^[\w-]+$/.test(value)) {
    return { key: name, raw: word, value }
  } else if (name === 'via' && FILTER_VIA.some(i => i === lower)) {
    return { key: name, raw: word, value: lower }
  } else if (name === 'format' && FEED_FORMATS.some(i => i === lower)) {
    return { key: name, raw: word, value: lower }
  } else if (name === 'reading' && (lower === 'useful' || lower === 'fun')) {
    return { key: name, raw: word, value: lower }
  }
  return undefined
}

function splitWords(query: string): Word[] {
  let words: Word[] = []
  let index = 0
  while (index < query.length) {
    if (isSpace(query[index]!)) {
      index += 1
      continue
    }
    let start = index
    let text = ''
    let quoted = false
    let inQuotes = false
    while (index < query.length && (inQuotes || !isSpace(query[index]!))) {
      let char = query[index]!
      if (char === '"') {
        quoted = true
        inQuotes = !inQuotes
      } else if (inQuotes && char === '\\' && index + 1 < query.length) {
        index += 1
        text += query[index]!
      } else {
        text += char
      }
      index += 1
    }
    let raw = query.slice(start, index)
    words.push((!quoted && toFilter(raw)) || { key: undefined, raw, text })
  }
  return words
}

export function parseFeedQuery(query: string): FeedQuery {
  let parsed: FeedQuery = { filters: {}, text: [] }
  for (let word of splitWords(query)) {
    if (word.key) {
      // @ts-expect-error Value type is checked by `toFilter()`
      parsed.filters[word.key] = word.value
    } else if (word.text !== '') {
      parsed.text.push(word.text)
    }
  }
  return parsed
}

export function getFeedQueryValue<Key extends FeedQueryKey>(
  query: string,
  key: Key
): FeedQueryValues[Key] | undefined {
  return parseFeedQuery(query).filters[key]
}

/**
 * Replaces all words of the key by one word at the end.
 * `undefined` only removes them. Other words stay as user typed them.
 */
export function setFeedQueryValue<Key extends FeedQueryKey>(
  query: string,
  key: Key,
  value: FeedQueryValues[Key] | undefined
): string {
  let words = splitWords(query)
    .filter(word => word.key !== key)
    .map(word => word.raw)
  if (value !== undefined) {
    let [name, sign] = key.split(/(?=[<>])/)
    words.push(`${name}:${sign ?? ''}${value}`)
  }
  return words.join(' ')
}

export function removeFeedQueryFilters(query: string): string {
  return splitWords(query)
    .filter(word => !word.key)
    .map(word => word.raw)
    .join(' ')
}

/**
 * `sort` param of URL. Unknown value is the default sort by title.
 */
export function parseFeedSort(sort: string | undefined): {
  by: FeedSortName
  reversed: boolean
} {
  let reversed = !!sort?.startsWith('-')
  let by = FEED_SORTS.find(i => i === sort?.replace(/^-/, ''))
  return by ? { by, reversed } : { by: 'title', reversed: false }
}

/**
 * Filters in the query and the sort, which user changed. Text words
 * are not a change.
 */
export function countFeedQueryChanges(
  query: string | undefined,
  sort: string | undefined
): number {
  let { by, reversed } = parseFeedSort(sort)
  let filters = Object.keys(parseFeedQuery(query ?? '').filters).length
  return filters + (by === 'title' && !reversed ? 0 : 1)
}
