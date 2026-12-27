import type { PostPoll, PostPreview, PostSignals } from '../schema.ts'
import { getTextWithBreaks, parseDocument } from './html.ts'

/**
 * `undefined` is “can’t answer”: a term of a newer app, a broken query,
 * or a sample without the needed data.
 */
export type FilterAnswer = boolean | undefined

export type QueryValue =
  | { compare: '<' | '>'; number: number; type: 'compare' }
  | { text: string; type: 'string' }
  | { type: 'word'; word: string }

/**
 * `name: null` is text, which is searched everywhere. Text of `string` value
 * keeps `\"`, `\\`, and `\*` escapes.
 */
export type QueryNode =
  | { name: null | string; type: 'term'; value: QueryValue }
  | { part: QueryNode; type: 'not' }
  | { parts: QueryNode[]; type: 'and' | 'or' }

export type QueryErrorCode =
  | 'depth'
  | 'empty'
  | 'emptyText'
  | 'expected'
  | 'extraParen'
  | 'long'
  | 'name'
  | 'number'
  | 'operator'
  | 'paren'
  | 'quote'
  | 'terms'
  | 'text'
  | 'value'

export type QueryError = {
  code: QueryErrorCode
  position: number
  values?: string[]
}

export type ParsedQuery =
  | { error: QueryError; valid: false }
  | { tree: QueryNode; valid: true }

type FilterAuthor = { title?: null | string; url?: null | string }

type FilterQuoted = {
  full?: null | string
  poll?: null | PostPoll
  preview?: null | PostPreview
  title?: null | string
  warning?: null | string
}

/**
 * Fields, which refresh, saved posts, and samples have in common.
 */
export type FilterSource = {
  author?: FilterAuthor | null
  full?: null | string
  intro?: null | string
  lang?: null | string
  media?: { alt?: null | string; type: string }[] | null
  paid?: boolean | null
  poll?: null | PostPoll
  preview?: null | PostPreview
  quoted?: FilterQuoted | null
  replied?: null | object
  repostedBy?: null | object
  selfReplyTo?: null | string
  signals?: null | PostSignals
  story?: boolean | null
  threadId?: null | string
  title?: null | string
  updatedAt?: null | number
  warning?: null | string
}

type HtmlText = { links: string[]; text: string }

export const FILTER_VIA = ['bluesky', 'mastodon', 'rss', 'telegram'] as const

export type FilterFeed = {
  category: string
  via: (typeof FILTER_VIA)[number]
}

export type FilterPost = {
  /**
   * Samples of deleted feeds have no feed.
   */
  feed: FilterFeed | undefined
  html: Map<string, HtmlText>
  /**
   * Samples keep no alt texts and no thread.
   */
  sample: boolean
  source: FilterSource
  texts: Map<string, string | undefined>
}

export function toFilterPost(
  source: FilterSource,
  feed: FilterFeed | undefined,
  sample = false
): FilterPost {
  return { feed, html: new Map(), sample, source, texts: new Map() }
}

export type FilterTest = (post: FilterPost) => FilterAnswer

function isSpace(char: string): boolean {
  return char.trim() === ''
}

function isAsciiWordChar(code: number): boolean {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122)
  )
}

/**
 * Chars of the scripts without spaces between words have no word edge.
 */
function isWordChar(char: string): boolean {
  let code = char.charCodeAt(0)
  if (code < 128) return isAsciiWordChar(code)
  return (
    /[\p{L}\p{N}]/u.test(char) &&
    !/[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}]/u.test(
      char
    )
  )
}

function isStarChar(char: string): boolean {
  let code = char.charCodeAt(0)
  if (code < 128) return isAsciiWordChar(code)
  return /[\p{L}\p{N}]/u.test(char)
}

function normalizeText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim()
}

/**
 * Star is any part of a word. A match must not have a letter or a digit
 * right before its first letter and right after its last one.
 *
 * It is a state machine over the pattern instead of a regular expression
 * to keep the work at text length × pattern length for any pattern.
 */
function compilePattern(raw: string): (text: string) => boolean {
  let pattern: (null | string)[] = []
  let literal = ''
  let longest = ''
  for (let i = 0; i < raw.length; i++) {
    let char = raw[i]!
    if (char === '*') {
      pattern.push(null)
      if (literal.length > longest.length) longest = literal
      literal = ''
      continue
    }
    if (char === '\\') {
      i += 1
      char = raw[i]!
    }
    for (let lower of normalizeText(char) || ' ') {
      pattern.push(lower)
      literal += lower
    }
  }
  if (literal.length > longest.length) longest = literal
  let size = pattern.length
  let first = pattern[0]
  let last = pattern[size - 1]
  let leftEdge = typeof first === 'string' && isWordChar(first)
  let rightEdge = typeof last === 'string' && isWordChar(last)

  return text => {
    if (!text.includes(longest)) return false
    let seen = new Int32Array(size + 1).fill(-1)
    let active: number[] = []
    let previous: string | undefined
    let position = 0

    function add(list: number[], state: number, step: number): void {
      let current = state
      while (seen[current] !== step) {
        seen[current] = step
        list.push(current)
        if (pattern[current] !== null) return
        current += 1
      }
    }

    function matchesBefore(next: string | undefined): boolean {
      if (!leftEdge || !previous || !isWordChar(previous)) {
        add(active, 0, position)
      }
      return active.includes(size) && (!rightEdge || !next || !isWordChar(next))
    }

    for (let char of text) {
      if (matchesBefore(char)) return true
      position += 1
      let next: number[] = []
      for (let state of active) {
        let expected = pattern[state]
        if (expected === null) {
          if (isStarChar(char)) add(next, state, position)
        } else if (expected === char) {
          add(next, state + 1, position)
        }
      }
      active = next
      previous = char
    }
    return matchesBefore(undefined)
  }
}

function readHtml(post: FilterPost, html: string): HtmlText {
  let cached = post.html.get(html)
  if (cached) return cached
  let result: HtmlText
  if (!html.includes('<') && !html.includes('&')) {
    result = { links: [], text: html }
  } else {
    let root = parseDocument(html).documentElement
    for (let hidden of root.querySelectorAll('script, style')) hidden.remove()
    let links = [...root.querySelectorAll('a[href]')]
      .filter(link => !link.matches('.mention, .hashtag'))
      .map(link => link.getAttribute('href')!)
    result = { links, text: getTextWithBreaks(root) }
  }
  post.html.set(html, result)
  return result
}

type TextField =
  | 'alt'
  | 'author'
  | 'category'
  | 'poll'
  | 'preview'
  | 'quote'
  | 'text'
  | 'title'
  | 'warning'

function pollTexts(poll: null | PostPoll | undefined): string[] {
  return poll?.options.map(option => option.title) ?? []
}

function previewTexts(preview: null | PostPreview | undefined): string[] {
  return [preview?.title ?? '', preview?.description ?? '']
}

function readField(post: FilterPost, field: TextField): string[] | undefined {
  let { source } = post
  if (field === 'title') {
    return [source.title ?? '']
  } else if (field === 'text') {
    return [source.intro ?? '', source.full ?? '']
  } else if (field === 'quote') {
    let quoted = source.quoted
    return [
      quoted?.title ?? '',
      quoted?.full ?? '',
      quoted?.warning ?? '',
      ...pollTexts(quoted?.poll),
      ...previewTexts(quoted?.preview)
    ]
  } else if (field === 'preview') {
    return previewTexts(source.preview)
  } else if (field === 'alt') {
    if (post.sample) return undefined
    return source.media?.map(media => media.alt ?? '') ?? []
  } else if (field === 'poll') {
    return pollTexts(source.poll)
  } else if (field === 'warning') {
    return [source.warning ?? '']
  } else if (field === 'category') {
    return post.feed && [post.feed.category]
  } else {
    return [source.author?.title ?? '', source.author?.url ?? '']
  }
}

/**
 * Visible text of the field, lower case, with single spaces. Every part
 * is on own line to not match a phrase across two of them.
 */
function getText(post: FilterPost, field: TextField): string | undefined {
  if (post.texts.has(field)) return post.texts.get(field)
  let parts = readField(post, field)
  let text = parts
    ?.filter(part => part !== '')
    .map(part => normalizeText(readHtml(post, part).text))
    .join('\n')
  post.texts.set(field, text)
  return text
}

const EVERYWHERE: TextField[] = [
  'title',
  'text',
  'quote',
  'preview',
  'alt',
  'poll',
  'warning'
]

function searchEverywhere(
  post: FilterPost,
  matcher: (text: string) => boolean
): boolean {
  return EVERYWHERE.some(field => {
    let text = getText(post, field)
    return text !== undefined && matcher(text)
  })
}

function getLinks(post: FilterPost): URL[] {
  let { source } = post
  let hrefs = [source.intro, source.full]
    .filter(html => !!html)
    .flatMap(html => readHtml(post, html!).links)
  if (source.preview?.url) hrefs.push(source.preview.url)
  return hrefs.flatMap(href => {
    let url = URL.parse(href)
    return url ? [url] : []
  })
}

function testLink(post: FilterPost, value: string): boolean {
  let normalized = value
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/+$/, '')
  let slash = normalized.indexOf('/')
  let host = slash === -1 ? normalized : normalized.slice(0, slash)
  let path = slash === -1 ? '' : normalized.slice(slash)
  return getLinks(post).some(url => {
    let linkHost = url.hostname.toLowerCase().replace(/^www\./, '')
    return (
      (linkHost === host || linkHost.endsWith(`.${host}`)) &&
      url.pathname.toLowerCase().startsWith(path)
    )
  })
}

function testLang(post: FilterPost, value: string): boolean {
  let lang = post.source.lang?.toLowerCase()
  let expected = value.toLowerCase()
  return !!lang && (lang === expected || lang.startsWith(`${expected}-`))
}

function getMedia(post: FilterPost): { type: string }[] {
  return post.source.media ?? []
}

function isGif(type: string): boolean {
  return type.endsWith(';mode=gif') || type === 'image/gif'
}

function hasMedia(post: FilterPost, test: (type: string) => boolean): boolean {
  return getMedia(post).some(media => test(media.type))
}

function getLength(post: FilterPost): number {
  let { full, intro } = post.source
  let html = full || intro
  if (!html) return 0
  return Array.from(normalizeText(readHtml(post, html).text)).length
}

type TermDefinition =
  | { field: TextField; type: 'text' }
  | { read: (post: FilterPost) => number; type: 'number' }
  | { test: (post: FilterPost, value: string) => boolean; type: 'word' }
  | { type: 'flag'; values: Map<string, FilterTest> }

const TERMS = new Map<string, TermDefinition>([
  ['alt', { field: 'alt', type: 'text' }],
  ['author', { field: 'author', type: 'text' }],
  ['category', { field: 'category', type: 'text' }],
  [
    'has',
    {
      type: 'flag',
      values: new Map<string, FilterTest>([
        ['audio', post => hasMedia(post, type => type.startsWith('audio'))],
        ['gif', post => hasMedia(post, isGif)],
        ['link', post => !!post.source.preview || getLinks(post).length > 0],
        ['media', post => getMedia(post).length > 0],
        [
          'photo',
          post =>
            hasMedia(post, type => {
              return (
                type.startsWith('image') &&
                !isGif(type) &&
                !type.endsWith(';mode=sticker')
              )
            })
        ],
        [
          'video',
          post =>
            hasMedia(post, type => type.startsWith('video') && !isGif(type))
        ],
        ['warning', post => !!post.source.warning]
      ])
    }
  ],
  [
    'is',
    {
      type: 'flag',
      values: new Map<string, FilterTest>([
        ['edited', post => typeof post.source.updatedAt === 'number'],
        ['paid', post => !!post.source.paid],
        ['poll', post => !!post.source.poll],
        ['quote', post => !!post.source.quoted],
        ['reply', post => !!post.source.replied],
        ['repost', post => !!post.source.repostedBy],
        ['story', post => !!post.source.story],
        [
          'thread',
          post => {
            if (post.sample) return undefined
            let { selfReplyTo, signals, threadId } = post.source
            return !!threadId || !!selfReplyTo || (signals?.threadSize ?? 0) > 1
          }
        ]
      ])
    }
  ],
  ['lang', { test: testLang, type: 'word' }],
  ['length', { read: getLength, type: 'number' }],
  ['link', { test: testLink, type: 'word' }],
  ['media', { read: post => getMedia(post).length, type: 'number' }],
  ['poll', { field: 'poll', type: 'text' }],
  ['preview', { field: 'preview', type: 'text' }],
  ['quote', { field: 'quote', type: 'text' }],
  ['text', { field: 'text', type: 'text' }],
  ['title', { field: 'title', type: 'text' }],
  [
    'via',
    {
      type: 'flag',
      values: new Map<string, FilterTest>(
        FILTER_VIA.map(via => [via, post => post.feed && post.feed.via === via])
      )
    }
  ]
])

class QueryParseError extends Error {
  error: QueryError

  constructor(error: QueryError) {
    super(error.code)
    this.error = error
  }
}

function fail(
  code: QueryErrorCode,
  position: number,
  values?: string[]
): never {
  throw new QueryParseError(
    values ? { code, position, values } : { code, position }
  )
}

type Token =
  | {
      name: null | string
      position: number
      type: 'term'
      value: QueryValue
      valuePosition: number
    }
  | { position: number; type: '(' | ')' | 'and' | 'not' | 'or' }

/**
 * Text between quotes with only `\"`, `\\`, and `\*` escapes. Other
 * backslashes are the chars themselves, so they are escaped too.
 */
function readString(
  query: string,
  start: number
): { end: number; text: string } {
  let text = ''
  let content = false
  let i = start + 1
  while (true) {
    if (i >= query.length) fail('quote', start)
    let char = query[i]!
    if (char === '"') break
    if (char === '\\') {
      let next = query[i + 1]
      if (next === '"' || next === '\\' || next === '*') {
        text += `\\${next}`
        content = true
        i += 2
        continue
      }
      text += '\\\\'
      content = true
    } else {
      text += char
      if (char !== '*' && !isSpace(char)) content = true
    }
    i += 1
  }
  if (!content) fail('emptyText', start)
  return { end: i + 1, text: text.trim().replace(/\s+/g, ' ') }
}

function isBreak(char: string): boolean {
  return isSpace(char) || char === '"' || char === '(' || char === ')'
}

function tokenize(query: string): Token[] {
  let tokens: Token[] = []
  let terms = 0
  let i = 0
  while (i < query.length) {
    let char = query[i]!
    if (isSpace(char)) {
      i += 1
      continue
    }
    if (char === '#') {
      let end = query.indexOf('\n', i)
      i = end === -1 ? query.length : end
      continue
    }
    if (char === '(' || char === ')') {
      tokens.push({ position: i, type: char })
      i += 1
      continue
    }
    let start = i
    let token: Token
    if (char === '"') {
      let { end, text } = readString(query, i)
      i = end
      token = {
        name: null,
        position: start,
        type: 'term',
        value: { text, type: 'string' },
        valuePosition: start
      }
    } else {
      while (i < query.length && !isBreak(query[i]!)) i += 1
      let word = query.slice(start, i)
      let colon = word.indexOf(':')
      if (colon === -1) {
        let keyword = word.toLowerCase()
        if (keyword !== 'and' && keyword !== 'or' && keyword !== 'not') {
          fail('text', start)
        }
        tokens.push({ position: start, type: keyword })
        continue
      }
      let name = word.slice(0, colon)
      if (!/^[\w-]+$/.test(name)) fail('name', start)
      let rest = word.slice(colon + 1)
      let valuePosition = start + colon + 1
      let value: QueryValue
      if (rest === '' && query[i] === '"') {
        let string = readString(query, i)
        i = string.end
        value = { text: string.text, type: 'string' }
      } else if (rest === '') {
        fail('value', valuePosition)
      } else if (rest.startsWith('<') || rest.startsWith('>')) {
        let number = rest.slice(1)
        if (!/^\d{1,9}$/.test(number)) fail('number', valuePosition + 1)
        value = {
          compare: rest[0] as '<' | '>',
          number: Number(number),
          type: 'compare'
        }
      } else {
        value = { type: 'word', word: rest }
      }
      token = {
        name: name.toLowerCase(),
        position: start,
        type: 'term',
        value,
        valuePosition
      }
    }
    terms += 1
    if (terms > 100) fail('terms', start)
    tokens.push(token)
  }
  return tokens
}

function escapeWord(word: string): string {
  let text = ''
  for (let i = 0; i < word.length; i++) {
    let char = word[i]!
    let next = word[i + 1]
    if (char === '\\' && (next === '\\' || next === '*')) {
      text += `\\${next}`
      i += 1
    } else if (char === '\\') {
      text += '\\\\'
    } else {
      text += char
    }
  }
  return text
}

function isPlainWord(text: string): boolean {
  return !/[\s"()\\]/.test(text)
}

function checkTerm(token: Extract<Token, { type: 'term' }>): QueryNode {
  let { name, value, valuePosition } = token
  if (name === null) return { name, type: 'term', value }
  let definition = TERMS.get(name)
  if (!definition) return { name, type: 'term', value }
  if (definition.type === 'text') {
    if (value.type === 'compare') fail('value', valuePosition)
    if (value.type === 'word') {
      if (!/[^*]/.test(value.word)) fail('emptyText', valuePosition)
      return {
        name,
        type: 'term',
        value: { text: escapeWord(value.word), type: 'string' }
      }
    }
    return { name, type: 'term', value }
  } else if (definition.type === 'number') {
    if (value.type !== 'compare') fail('number', valuePosition)
    return { name, type: 'term', value }
  } else {
    if (value.type === 'compare') fail('value', valuePosition)
    let word = value.type === 'word' ? value.word : value.text
    if (!isPlainWord(word)) fail('value', valuePosition)
    if (definition.type === 'flag') {
      word = word.toLowerCase()
      if (!definition.values.has(word)) {
        fail('value', valuePosition, [...definition.values.keys()])
      }
    }
    return { name, type: 'term', value: { type: 'word', word } }
  }
}

function flatten(type: 'and' | 'or', parts: QueryNode[]): QueryNode {
  if (parts.length === 1) return parts[0]!
  return {
    parts: parts.flatMap(part => (part.type === type ? part.parts : [part])),
    type
  }
}

/**
 * Parse filter query without any `eval()`: only own parser to the tree
 * of four node kinds.
 */
export function parseFilterQuery(query: string): ParsedQuery {
  try {
    if (query.length > 2000) fail('long', 2000)
    let tokens = tokenize(query)
    if (tokens.length === 0) fail('empty', 0)
    let index = 0

    function parseOr(depth: number): QueryNode {
      let parts = [parseAnd(depth)]
      while (tokens[index]?.type === 'or') {
        index += 1
        parts.push(parseAnd(depth))
      }
      return flatten('or', parts)
    }

    function parseAnd(depth: number): QueryNode {
      let parts = [parseUnary(depth)]
      while (tokens[index]?.type === 'and') {
        index += 1
        parts.push(parseUnary(depth))
      }
      let next = tokens[index]
      if (next && next.type !== 'or' && next.type !== ')') {
        fail('operator', next.position)
      }
      return flatten('and', parts)
    }

    function parseUnary(depth: number): QueryNode {
      let token = tokens[index]
      if (!token) fail('expected', query.trimEnd().length)
      index += 1
      if (token.type === 'not') {
        return { part: parseUnary(depth), type: 'not' }
      } else if (token.type === '(') {
        if (depth >= 20) fail('depth', token.position)
        let node = parseOr(depth + 1)
        if (tokens[index]?.type !== ')') fail('paren', token.position)
        index += 1
        return node
      } else if (token.type === 'term') {
        return checkTerm(token)
      } else {
        fail('expected', token.position)
      }
    }

    let tree = parseOr(0)
    let rest = tokens[index]
    if (rest) fail('extraParen', rest.position)
    return { tree, valid: true }
  } catch (e) {
    /* node:coverage ignore next */
    if (!(e instanceof QueryParseError)) throw e
    return { error: e.error, valid: false }
  }
}

function printValue(value: QueryValue): string {
  if (value.type === 'string') {
    return `"${value.text}"`
  } else if (value.type === 'word') {
    return value.word
  } else {
    return `${value.compare}${value.number}`
  }
}

/**
 * Query in one form: lower case operators, single spaces,
 * and parentheses when `and` and `or` are mixed.
 */
export function printFilterQuery(node: QueryNode): string {
  if (node.type === 'term') {
    let value = printValue(node.value)
    return node.name === null ? value : `${node.name}:${value}`
  } else if (node.type === 'not') {
    let part = printFilterQuery(node.part)
    return node.part.type === 'term' || node.part.type === 'not'
      ? `not ${part}`
      : `not (${part})`
  } else {
    return node.parts
      .map(part => {
        let printed = printFilterQuery(part)
        return part.type === 'and' || part.type === 'or'
          ? `(${printed})`
          : printed
      })
      .join(` ${node.type} `)
  }
}

function compileTerm(node: Extract<QueryNode, { type: 'term' }>): FilterTest {
  let { name, value } = node
  if (name === null) {
    let matcher = compilePattern((value as { text: string }).text)
    return post => searchEverywhere(post, matcher)
  }
  let definition = TERMS.get(name)
  if (!definition) return () => undefined
  if (definition.type === 'text') {
    let matcher = compilePattern((value as { text: string }).text)
    return post => {
      let text = getText(post, definition.field)
      return text === undefined ? undefined : matcher(text)
    }
  } else if (definition.type === 'number') {
    let { compare, number } = value as Extract<QueryValue, { type: 'compare' }>
    return post => {
      let current = definition.read(post)
      return compare === '<' ? current < number : current > number
    }
  } else {
    let word = (value as { word: string }).word
    if (definition.type === 'flag') return definition.values.get(word)!
    return post => definition.test(post, word)
  }
}

/**
 * Known parts decide when they can: no `and` unknown is no,
 * yes `or` unknown is yes.
 */
export function compileFilterQuery(node: QueryNode): FilterTest {
  if (node.type === 'term') {
    return compileTerm(node)
  } else if (node.type === 'not') {
    let part = compileFilterQuery(node.part)
    return post => {
      let answer = part(post)
      return answer === undefined ? undefined : !answer
    }
  } else {
    let parts = node.parts.map(compileFilterQuery)
    let decisive = node.type === 'or'
    return post => {
      let unknown = false
      for (let part of parts) {
        let answer = part(post)
        if (answer === decisive) return decisive
        if (answer === undefined) unknown = true
      }
      return unknown ? undefined : !decisive
    }
  }
}

/**
 * Function from a post to the answer. A query, which can’t be parsed,
 * can’t answer.
 */
export function prepareFilterQuery(query: string): FilterTest {
  let parsed = parseFilterQuery(query)
  return parsed.valid ? compileFilterQuery(parsed.tree) : () => undefined
}
