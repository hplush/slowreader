import type { FeedValue } from '../feed.ts'
import type { DownloadTask, TextResponse } from '../lib/download.ts'
import {
  getImageFile,
  isAbsoluteUrl,
  mapRelativeSrcset,
  parseDocument
} from '../lib/html.ts'
import type {
  LoadedAuthor,
  OriginPost,
  ParsedPost,
  PostMedia
} from '../post.ts'
import type {
  FirstPageResult,
  PostsList,
  PostsListResult
} from '../posts-list.ts'
import type { AccountCredentials, AccountValue, NewAccount } from '../schema.ts'
import type { LoaderName } from './index.ts'

export type FollowedAuthor = { lastPublishedAt?: number } & LoadedAuthor

export interface DetectedFeed {
  title: string
  url?: string
}

/**
 * Feed’s title and avatar from its source, like author’s profile
 * or RSS document.
 */
export interface FeedData {
  avatar?: string
  /**
   * Only social profiles have it.
   */
  handle?: string
  /**
   * Author moved to another account, which `getMovedTo()` returns.
   */
  moved?: true
  title: string
  url: string
}

export type MovedFeed = { loaderData?: string } & FeedData

/**
 * Account’s fields, which the loader got from the service after the sign in.
 */
export type SignedInAccount = { handle: string } & Omit<FeedData, 'handle'> &
  Pick<NewAccount, 'credentials' | 'reading' | 'server'>

/**
 * Field of the sign in form, which loader asks from the user.
 */
export type SignInField =
  | 'code'
  | 'emailCode'
  | 'handle'
  | 'password'
  | 'phone'
  | 'server'

export type SignInLabel =
  | 'codeFromApp'
  | 'codeFromCall'
  | 'codeFromFragment'
  | 'codeFromSms'

/**
 * Next step of the sign in. Loader could ask user for the form field
 * (like a code from SMS), open service’s page (like OAuth), show QR code
 * for the service’s app, or finish the sign in.
 */
export type SignInStep<Data> =
  | {
      account: SignedInAccount
      /**
       * Name of the session, which the service keeps only on this device
       * instead of synced `credentials`.
       */
      device?: string
      type: 'done'
    }
  | {
      data: Data
      field: SignInField
      /**
       * Loader knows more than the field’s name, like where the service
       * sent the code.
       */
      label?: SignInLabel
      type: 'ask'
    }
  | {
      data: Data
      /**
       * Random OAuth `state`: service returns it in the callback URL,
       * so core knows it is the return of the same sign in.
       */
      state: string
      type: 'open'
      url: string
    }
  | {
      data: Data
      link: string
      type: 'scan'
      wait(): Promise<SignInStep<Data>>
    }

/**
 * User’s answer to the previous step: form field value or URL fragment
 * of the return from the opened page.
 */
export type SignInAnswer =
  | { params: URLSearchParams; type: 'return' }
  | { type: 'input'; value: string }

/**
 * Link from post’s text or link preview. Loader, which is not sure
 * by URL alone, can check where the link is from.
 */
export interface TextLink {
  postLoader: LoaderName | undefined
  /**
   * Empty for link preview: its title is not a handle from a mention.
   */
  text: string
}

export interface AccountAuth {
  account: AccountValue

  /**
   * Name of the session on this device from the sign in. Missing, if user
   * signed in to the account only on other devices.
   */
  device: string | undefined

  /**
   * Mark that the service refused the credentials and nothing can renew them.
   */
  expire(): Promise<void>

  /**
   * Refresh token is single-use. Returns tokens, which another request
   * or device saved after this account was loaded.
   */
  reload(): Promise<AccountCredentials | undefined>

  /**
   * Save tokens after the refresh.
   */
  save(credentials: AccountCredentials): Promise<void>
}

/**
 * What the previous refresh saved to the feed or to the account.
 */
export type LastRefresh = Partial<
  Pick<FeedValue, 'lastOriginId' | 'lastPublishedAt' | 'refreshedAt'>
>

/**
 * Bytes of the file with the last one included, like in `Range` header.
 */
export interface MediaRange {
  end: number
  start: number
}

/**
 * When the answer is needed: `now` for what user waits for on the screen,
 * `soon` for what user will likely ask next, like the rest of the opened
 * page, `later` for work without a waiting user, like refresh.
 */
export type Urgency = 'later' | 'soon' | 'now'

/**
 * User’s account on the service to read the home timeline and follow authors.
 */
export interface AccountLoader<Data = unknown> {
  /**
   * User left the sign in form after `ask` step.
   */
  cancelSignIn?(data: Data): Promise<void>

  /**
   * Continue the sign in with user’s answer to the previous step.
   * Throw `UserFacingError` on wrong answer to ask the same field again.
   */
  continueSignIn(data: Data, answer: SignInAnswer): Promise<SignInStep<Data>>

  /**
   * End the session, which the service keeps on this device,
   * like after the account was deleted.
   */
  endDeviceSession?(device: string): Promise<void>

  firstField: SignInField

  follow(auth: AccountAuth, url: string): Promise<void>

  getFollows(auth: AccountAuth): Promise<FollowedAuthor[]>

  /**
   * Time of the newest post of the followed author, when `getFollows()`
   * does not have it. Dead feeds page needs it, because the home timeline
   * could have no author’s posts since the follow.
   */
  getLastPublishedAt?(
    task: DownloadTask,
    feed: Pick<FeedValue, 'loaderData' | 'url'>
  ): Promise<number | undefined>

  /**
   * Followed authors with news after the date, which are not in account’s
   * feeds. Refresh creates feeds for them.
   */
  getRecentFollows?(
    auth: AccountAuth,
    since: number,
    feeds: Pick<FeedValue, 'loaderData'>[]
  ): Promise<FollowedAuthor[]>

  /**
   * Home timeline from the newest post. Every post has `author`.
   * Replies to other authors are skipped like in profile feeds.
   * Posts of followed hashtags have `followedTag`.
   *
   * Service without a home timeline does not have this method. Refresh
   * loads every feed of its account on its own by `getPosts()` with `auth`.
   */
  getTimeline?(
    task: DownloadTask,
    auth: AccountAuth,
    last?: LastRefresh
  ): PostsList

  /**
   * New stories by feed ID. They are outside of the feed’s order, so refresh
   * does not move feed’s marker by them and the loader keeps own marker
   * in `loaderData`, which is saved together with posts.
   */
  getStories?(
    auth: AccountAuth,
    feeds: Pick<FeedValue, 'id' | 'loaderData' | 'protected' | 'url'>[]
  ): Promise<Map<string, { loaderData: string; posts: ParsedPost[] }>>

  /**
   * Call the listener with `loaderData` of the feed, when the service told
   * about its new post by itself. The app loads new posts of this feed
   * at once instead of waiting for the next refresh.
   */
  onNews?(listener: (loaderData: string) => void): () => void

  /**
   * Which of these unread posts of the feed user already read in the app
   * of the service. Refresh deletes them here, so user will not get
   * the same post twice.
   */
  getReadPosts?(
    auth: AccountAuth,
    feed: Pick<FeedValue, 'loaderData' | 'refreshedAt' | 'url'>,
    postOriginIds: string[]
  ): Promise<string[]>

  /**
   * Move read position of the feed on the service to this post. The app calls
   * it a few seconds after user read posts here, with the newest read post,
   * which has no unread posts under it.
   */
  setReadPosition?(
    auth: AccountAuth,
    feed: Pick<FeedValue, 'loaderData' | 'url'>,
    postOriginId: string
  ): Promise<void>

  /**
   * Service gives posts only to its users. Feed always belongs to an account:
   * feed popup follows by an account on subscribing and has no “Anonymous”.
   */
  noAnonymous?: true

  /**
   * Post’s URL on user’s server, where user can vote or reply.
   */
  getUserPostUrl?(server: string, url: string): string

  isFollowing(auth: AccountAuth, url: string): Promise<boolean>

  /**
   * Start the sign in by QR code. Wide screens start from it,
   * since user needs another device with the service’s app to scan it.
   */
  scanSignIn?(): Promise<SignInStep<Data>>

  /**
   * Start the sign in by the first field value. For instance, find user’s
   * server and return its OAuth page.
   */
  startSignIn(input: string): Promise<SignInStep<Data>>

  unfollow(auth: AccountAuth, url: string): Promise<void>
}

export type Loader = {
  account?: AccountLoader

  /**
   * Find feeds URLs from HTML or HTTP headers.
   */
  getMineLinksFromText(response: TextResponse): string[]

  /**
   * Data to save in the feed and to pass to `getPosts()` on refresh.
   */
  getLoaderData?(task: DownloadTask, url: string): Promise<string | undefined>

  /**
   * File of the post’s media, which only the loader can load, like media
   * with `telegram:` URL. `undefined` if it is not such URL.
   *
   * Video player asks only for `range` of the file, which it needs right now,
   * and gets it as `206` response.
   *
   * `signal` is aborted, when nobody waits for the file anymore. The loader
   * can still give the file, if it is cheaper to finish the download.
   */
  getMedia?(
    url: string,
    signal?: AbortSignal,
    range?: MediaRange,
    urgency?: Urgency
  ): Promise<Response> | undefined

  /**
   * New account of the author, who moved to another server.
   * `undefined` if the author did not move.
   */
  getMovedTo?(url: string): Promise<MovedFeed | undefined>

  /**
   * Author’s ID at the source, which does not change with feed’s URL.
   */
  getOriginId?(loaderData: string): string | undefined

  /**
   * Posts, which the service shows with the feed only at the moment
   * of reading, like ad. They have `dynamic`, are not saved,
   * and not counted as unread. Readers ask for them on opening the feed
   * and show them under its posts. `auth` is passed for a feed of account.
   */
  getDynamicPosts?(
    url: string,
    loaderData?: null | string,
    auth?: AccountAuth
  ): Promise<ParsedPost[]>

  /**
   * Pass `text`, if the URL’s document was already downloaded during
   * the feed’s search.
   */
  getPosts(
    task: DownloadTask,
    url: string,
    text?: TextResponse,
    last?: LastRefresh,
    loaderData?: null | string,
    auth?: AccountAuth
  ): PostsList

  /**
   * Load a single post to open it in the app without adding its feed.
   */
  getPostByUrl?(task: DownloadTask, url: string): Promise<OriginPost>

  /**
   * Get source data of post from loader's API for debug purposes.
   */
  getPostSource(feed: FeedValue, postOriginId: string): Promise<unknown>

  /**
   * Convert this loader’s profile URL to `@handle`.
   */
  getHandleFromUrl?(url: URL): string | undefined

  /**
   * Profile URLs of the `@handle` to find followed feeds by it.
   * Search calls it on every typed letter, so no network.
   */
  getUrlsFromHandle?(handle: string): string[]

  /**
   * Profile URLs for the `@handle` from the Add page. Empty, if it is
   * a handle of another loader.
   */
  getProfilesByHandle?(task: DownloadTask, handle: string): Promise<string[]>

  /**
   * Earlier posts of the author’s thread from the oldest one, when refresh
   * has none of them. Empty if the thread starts with a reply to others.
   */
  getThreadAncestors?(
    task: DownloadTask,
    feedUrl: string,
    postOriginId: string
  ): Promise<ParsedPost[]>

  /**
   * Next posts of the author’s thread after the given one from the oldest
   * one. Feed could miss them, like new parts of the reposted thread.
   */
  getThreadDescendants?(
    task: DownloadTask,
    feedUrl: string,
    postOriginId: string
  ): Promise<ParsedPost[]>

  /**
   * Feed for other readers in OPML export. `undefined` skips the feed,
   * if the service has no RSS. Without the method feed’s URL is RSS.
   */
  getOpmlUrl?(url: string): string | undefined

  /**
   * Try to suggest feed for given URL/document.
   *
   * For instance, by parsing <meta> or guessing URLs like `/rss` for RSS.
   */
  getSuggestedLinksFromText(response: TextResponse): string[]

  /**
   * Website of the feed from its document, like `<link>` of RSS.
   */
  getSiteUrl?(response: TextResponse): string | undefined

  /**
   * Other feeds with the same posts, but less data, like RSS of social profile.
   */
  getWorseLinksFromText?(response: TextResponse): string[]

  /**
   * Detects that document is a loader’s feed.
   *
   * The `url` is the requested URL, since the `response` could come
   * from a redirect. Loader can return canonical `url` of the feed.
   */
  detectFeedInPage(
    task: DownloadTask,
    response: TextResponse,
    url: string
  ): false | DetectedFeed | Promise<false | DetectedFeed>

  /**
   * Load feed’s title and avatar from its source. Social loaders return
   * author’s profile, and with user’s account they load own profile, which
   * some servers hide from guests. Pass `response` if the feed was already
   * downloaded. `undefined` if the source has no title and avatar, like
   * hashtag, to keep the saved ones.
   */
  loadFeedData(
    task: DownloadTask,
    url: string,
    opts?: { account?: AccountValue; response?: TextResponse }
  ): Promise<FeedData | undefined>

  /**
   * Only for loaders of services with exact URLs, like `bsky.app/profile/name`
   * for Bluesky. Other loaders, like RSS, always return `undefined`.
   *
   * If the URL is 100% loader’s feed, it asks the service’s API and returns
   * a promise of the feed, or of `false` for unknown author. Nobody downloads
   * such URL as a page. It returns `false`, if the URL is 100% not loader’s
   * feed. It returns `undefined`, if only the page can tell.
   *
   * Promise rejects with `UserFacingError` to tell the user, why the service
   * has this URL, but it can not be a feed.
   */
  isMineUrl(
    task: DownloadTask,
    url: URL
  ): false | Promise<false | DetectedFeed> | undefined

  /**
   * User can not follow this feed again by own wish, like a private channel
   * without an invite. Feed popup warns about it before unfollowing.
   */
  isFinalUnfollow?(url: string): boolean

  /**
   * Can `getPostByUrl()` load this URL. `link` is passed, when the URL
   * is a link from the post, to decide to open it in the app.
   */
  isPostUrl?(url: URL, link?: TextLink): boolean

  /**
   * Can feed popup open this URL as author’s profile. `link` is passed,
   * when the URL is a link from the post, to decide to open it in the app.
   */
  isProfileUrl?(url: URL, link?: TextLink): boolean

  /**
   * Click on the link opens it instead of the site, if user turned it on
   * in Posts settings. `undefined` keeps the site.
   */
  toAppLink?(url: string): string | undefined
}

export function getCredentials(account: AccountValue): AccountCredentials {
  if (!account.credentials) {
    throw new Error(`${account.service} has no credentials`)
  }
  return account.credentials
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function readLoaderData(
  data: null | string | undefined,
  key: string
): string | undefined {
  if (!data) return undefined
  try {
    let parsed: unknown = JSON.parse(data)
    if (isObject(parsed) && typeof parsed[key] === 'string') return parsed[key]
  } catch {}
  return undefined
}

export function isString(attr: null | string): attr is string {
  return typeof attr === 'string' && attr.length > 0
}

export function findXmlLang(element: Element | null): string | undefined {
  while (element) {
    let lang = element.getAttribute('xml:lang')
    if (lang) return toLang(lang)
    element = element.parentElement
  }
  return undefined
}

export function findXmlBase(
  element: Element | null,
  url: string
): string | undefined {
  let bases: string[] = []
  while (element) {
    let base = element.getAttribute('xml:base')
    if (base) {
      bases.push(base)
      if (base.startsWith('/') || base.startsWith('http')) break
    }
    element = element.parentElement
  }
  if (bases.length === 0) return undefined
  return bases.reduceRight((parent, base) => new URL(base, parent).href, url)
}

/**
 * Returns full URL for link HTML element, which includes not only
 * the explicitly provided base URL, but also the base URL specified
 * in the document.
 */
export function buildFullURL(
  link: HTMLAnchorElement | HTMLLinkElement,
  baseUrl: string
): string {
  return new URL(
    link.getAttribute('href')!,
    findXmlBase(link.parentElement, baseUrl) ?? baseUrl
  ).href
}

async function isBroken(task: DownloadTask, url: string): Promise<boolean> {
  try {
    let response = await task.request(url)
    void response.body?.cancel()
    return false
  } catch {
    return true
  }
}

/**
 * WordPress and Medium put the real image to `data-*` and a placeholder
 * to `src`.
 */
function restoreLazyImage(image: Element): boolean {
  let restored = false
  for (let [lazy, attr] of [
    ['data-original', 'src'],
    ['data-lazy-src', 'src'],
    ['data-src', 'src'],
    ['data-lazy-srcset', 'srcset'],
    ['data-srcset', 'srcset']
  ] as const) {
    let value = image.getAttribute(lazy)
    if (value === null) continue
    if (value) image.setAttribute(attr, value)
    image.removeAttribute(lazy)
    restored = true
  }
  return restored
}

/**
 * Feed has no `<base>` of the site page, so relative URL could be relative
 * to the post or to the site root. Sites use the same layout for all posts,
 * so one HTTP check of an image is enough for the whole feed.
 */
export function createUrlsResolver(
  task: DownloadTask
): (
  html: string | undefined,
  xmlBase: string | undefined,
  url: string
) => Promise<string | undefined> {
  let rootBased: Promise<boolean> | undefined
  return async (html, xmlBase, url) => {
    if (!html) return html
    let document = parseDocument(html)
    let changed = false
    // Trusted Types block setting script URL from other origin even here
    for (let script of document.querySelectorAll('script')) {
      script.remove()
      changed = true
    }
    let images: string[] = []
    for (let image of document.querySelectorAll('img, picture source')) {
      if (restoreLazyImage(image)) changed = true
      let src = image.getAttribute('src')
      if (src && !isAbsoluteUrl(src)) images.push(src)
      let srcset = image.getAttribute('srcset')
      if (srcset) {
        mapRelativeSrcset(srcset, link => {
          images.push(link)
          return link
        })
      }
    }

    let base = xmlBase
    if (!base) {
      let root = new URL('/', url).href
      let relative = images.find(
        link => new URL(link, url).href !== new URL(link, root).href
      )
      if (relative) {
        rootBased ??= isBroken(task, new URL(relative, url).href)
        if (await rootBased) base = root
      }
    }
    let resolve = (link: string): string => new URL(link, base ?? url).href
    let ids = new Set(
      Array.from(document.querySelectorAll('[id]'), element => element.id)
    )
    for (let element of document.querySelectorAll('[href], [src]')) {
      for (let attr of ['href', 'src']) {
        let value = element.getAttribute(attr)
        if (value === null || isAbsoluteUrl(value)) continue
        if (
          attr === 'href' &&
          value.startsWith('#') &&
          ids.has(value.slice(1))
        ) {
          continue
        }
        element.setAttribute(attr, resolve(value))
        changed = true
      }
    }
    for (let element of document.querySelectorAll('[srcset]')) {
      let srcset = element.getAttribute('srcset')!
      let resolved = mapRelativeSrcset(srcset, resolve)
      if (resolved !== srcset) {
        element.setAttribute('srcset', resolved)
        changed = true
      }
    }
    return changed ? document.body.innerHTML : html
  }
}

/**
 * Returns full URLs found in the document’s `<link>` elements.
 */
export function findDocumentLinks(text: TextResponse, type: string): string[] {
  let document = text.tryParseHTML()
  if (!document) return []
  return [...document.querySelectorAll('link')]
    .filter(
      link =>
        link.getAttribute('type') === type &&
        isString(link.getAttribute('href'))
    )
    .map(link => buildFullURL(link, text.url))
}

export function findMetaProperty(
  response: TextResponse,
  property: string
): string | undefined {
  let document = response.tryParseHTML()
  if (!document) return undefined
  return (
    document
      .querySelector(`meta[property="${property}"]`)
      ?.getAttribute('content') ?? undefined
  )
}

/**
 * Returns full URLs found in the document’s `<a>` elements.
 */
export function findAnchorHrefs(
  text: TextResponse,
  hrefPattern: RegExp,
  textPattern?: RegExp
): string[] {
  let document = text.tryParseHTML()
  if (!document) return []
  return [...document.querySelectorAll('a')]
    .filter(a => {
      let href = a.getAttribute('href')
      if (!href) return false
      if (textPattern && a.textContent && textPattern.test(a.textContent)) {
        return true
      }
      return hrefPattern.test(href)
    })
    .map(a => buildFullURL(a, text.url))
}

/**
 * Returns an array of full URL found in the `Link` HTTP header like:
 *
 * ```
 * <http://blog.com/?feed=rss2>; rel="alternate"; type="application/rss+xml"
 * ```
 *
 * URLs in this header can also be multiple, comma-separated.
 * And possibly relative (the method will convert them to absolute).
 */
export function findHeaderLinks(
  response: TextResponse,
  type: string
): string[] {
  let linkHeader = response.headers.get('Link')
  if (!linkHeader) {
    return []
  }
  return linkHeader.split(/,\s?/).reduce<string[]>((urls, link) => {
    let [, url] = link.match(/<(.*)>/) || []
    let attributes = link.split(/;\s?/)
    let matchesType = attributes.includes(`type="${type}"`)
    let isAlternate = attributes.includes('rel="alternate"')
    if (url && matchesType && isAlternate) {
      let fullUrl = /^https?/.test(url) ? url : new URL(url, response.url).href
      urls.push(fullUrl)
    }
    return urls
  }, [])
}

/**
 * Sources use BCP 47 in different cases (`en-us`) and some RSS feeds put
 * a language name (`English`) instead of the code.
 */
export function toLang(lang: null | string | undefined): string | undefined {
  let tag = lang?.trim().replaceAll('_', '-')
  if (!tag || !/^[a-z]{2,3}(-[a-z0-9]{1,8})*$/i.test(tag)) return undefined
  try {
    return Intl.getCanonicalLocales(tag)[0]
  } catch {
    return undefined
  }
}

/**
 * Returns the UNIX timestamp of a date.
 */
export function toTime(date: null | string | undefined): number | undefined {
  if (!date) return undefined
  let time = Math.floor(new Date(date).getTime() / 1000)
  if (isNaN(time)) {
    return undefined
  } else {
    return time
  }
}

/**
 * Unlike `querySelector()`, ignores tags from other namespaces,
 * like `media:description` for RSS `description`.
 */
export function findOwnChild(
  parent: Element | null | undefined,
  name: string,
  namespace = parent?.namespaceURI
): Element | null {
  if (!parent) return null
  return (
    [...parent.children].find(i => {
      return i.localName === name && i.namespaceURI === namespace
    }) ?? null
  )
}

/**
 * Feeds often repeat the publish time in the update time. Negative time
 * is ignored, since -1 means an edit at unknown time.
 */
export function getUpdatedAt(
  publishedAt: number | undefined,
  updatedAt: number | undefined
): number | undefined {
  if (publishedAt && updatedAt && updatedAt > publishedAt && updatedAt > 0) {
    return updatedAt
  } else {
    return undefined
  }
}

/**
 * Find all images in HTML.
 */
export function findMediaInText(html: string | undefined): PostMedia[] {
  if (!html) return []
  let images = parseDocument(html).querySelectorAll('img:not(.emoji)')
  return [...images].flatMap(img => {
    let file = getImageFile(img)
    if (!file) return []
    let media: PostMedia = { fromText: true, type: 'image', ...file }
    let alt = img.getAttribute('alt')?.trim()
    if (alt) media.alt = alt
    return [media]
  })
}

/**
 * Prevent heavy loading/parsing by `If-Modified-Since` header.
 */
export async function fetchIfModified(
  task: DownloadTask,
  url: string,
  last: LastRefresh | undefined,
  parseCb: (
    response: TextResponse
  ) => Promise<PostsListResult> | PostsListResult
): Promise<FirstPageResult> {
  let headers = last?.refreshedAt
    ? { 'If-Modified-Since': new Date(last.refreshedAt * 1000).toUTCString() }
    : undefined
  let response = await task.text(url, { headers })
  if (response.status === 304) return 'unchanged'
  return parseCb(response)
}

/**
 * Feeds and sites put relative and broken URLs to their icons and media.
 */
export function toAbsoluteUrl(
  link: null | string | undefined,
  base: string
): string | undefined {
  let trimmed = link?.trim()
  if (!trimmed || !URL.canParse(trimmed, base)) return undefined
  return new URL(trimmed, base).href
}

const APPLE_ICONS = ['apple-touch-icon', 'apple-touch-icon-precomposed']

/**
 * 52×52 icon of the feed popup on 2x screen.
 */
export const MIN_ICON_SIZE = 104

/**
 * `Infinity` for vector icons and 0 for unknown size. Apple’s icons
 * without `sizes` are 180×180 by Apple’s guidelines.
 */
function getIconSize(link: Element, rels: string[]): number {
  let sizes = link.getAttribute('sizes')?.toLowerCase().split(/\s+/) ?? []
  if (
    sizes.includes('any') ||
    link.getAttribute('type') === 'image/svg+xml' ||
    /\.svg($|\?)/i.test(link.getAttribute('href')!)
  ) {
    return Infinity
  }
  let largest = Math.max(0, ...sizes.map(size => parseInt(size) || 0))
  if (largest === 0 && rels.some(rel => APPLE_ICONS.includes(rel))) return 180
  return largest
}

/**
 * SVG is the best for any screen. Then the smallest sharp one
 * to not load 512×512 image.
 */
function sortIcons(icons: [Element, number][]): Element[] {
  let vector = icons.filter(([, size]) => size === Infinity)
  let sized = icons
    .filter(([, size]) => size > 0 && size !== Infinity)
    .toSorted((a, b) => a[1] - b[1])
  let sharp = sized.filter(([, size]) => size >= MIN_ICON_SIZE)
  let blurry = sized.filter(([, size]) => size < MIN_ICON_SIZE).toReversed()
  let unknown = icons.filter(([, size]) => size === 0)
  return [...vector, ...sharp, ...blurry, ...unknown].map(([link]) => link)
}

/**
 * Sites keep links to deleted icons in HTML.
 */
export async function isLoadableIcon(
  task: DownloadTask,
  url: string
): Promise<boolean> {
  try {
    let response = await task.request(url)
    void response.body?.cancel()
    // Single-page apps answer with HTML on any path
    return !response.headers.get('content-type')?.startsWith('text/')
  } catch {
    return false
  }
}

/**
 * Icon from the site’s HTML. Without it, `/favicon.ico`, which browsers
 * look for by default.
 */
export async function findSiteIcon(
  task: DownloadTask,
  url: string
): Promise<string | undefined> {
  let root = new URL('/', url).href
  let candidates: string[] = []
  try {
    let response = await task.text(root)
    let document = response.tryParseHTML()
    if (document) {
      let icons: [Element, number][] = []
      for (let link of document.querySelectorAll('link[href]')) {
        let rels = link.getAttribute('rel')?.toLowerCase().split(/\s+/) ?? []
        if (
          rels.includes('icon') ||
          rels.some(rel => APPLE_ICONS.includes(rel))
        ) {
          icons.push([link, getIconSize(link, rels)])
        }
      }
      for (let link of sortIcons(icons)) {
        let icon = toAbsoluteUrl(link.getAttribute('href'), response.url)
        if (icon) candidates.push(icon)
      }
    }
  } catch {}
  candidates.push(new URL('/favicon.ico', root).href)
  for (let icon of new Set(candidates)) {
    if (await isLoadableIcon(task, icon)) return icon
  }
  return undefined
}

/**
 * Feed’s own icon if it loads, or the icon of the feed’s site.
 */
export async function findFeedIcon(
  task: DownloadTask,
  url: string,
  fromFeed: string | undefined
): Promise<string | undefined> {
  if (fromFeed && (await isLoadableIcon(task, fromFeed))) return fromFeed
  return findSiteIcon(task, url)
}
