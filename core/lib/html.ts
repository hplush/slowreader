import createDOMPurify from 'dompurify'

import { cacheImages, removeTrackers } from '../settings.ts'
import { canUseNetwork, isSaveData } from './network.ts'
import { PUNCTUATION_CHARS, truncateText } from './text.ts'

const ALLOWED_TAGS = [
  'a',
  'abbr',
  'address',
  'audio',
  'b',
  'bdi',
  'bdo',
  'blockquote',
  'br',
  'caption',
  'center',
  'cite',
  'code',
  'col',
  'colgroup',
  'data',
  'datalist',
  'dd',
  'del',
  'details',
  'dfn',
  'dir',
  'div',
  'dl',
  'dt',
  'em',
  'figcaption',
  'figure',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'image',
  'img',
  'ins',
  'kbd',
  'li',
  'mark',
  'ol',
  'p',
  'picture',
  'pre',
  'q',
  'rp',
  'rt',
  'ruby',
  's',
  'samp',
  'small',
  'source',
  'span',
  'strong',
  'sub',
  'summary',
  'sup',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'time',
  'tr',
  'track',
  'u',
  'ul',
  'video'
]

const BLOCK_TAGS = new Set([
  'blockquote',
  'dd',
  'div',
  'dt',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'li',
  'p',
  'pre'
])

const ELEMENT_NODE = 1
const TEXT_NODE = 3

const SENTENCE_END = new RegExp('[' + PUNCTUATION_CHARS + ']$')

const ID_TAGS = new Set([
  'a',
  'dd',
  'dl',
  'dt',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'li',
  'ol',
  'sup',
  'ul'
])

/**
 * DOMPurify’s `SANITIZE_NAMED_PROPS` prefix, which protects app’s IDs
 * from collisions and DOM clobbering.
 */
const ID_PREFIX = 'user-content-'

let DOMPurify: ReturnType<typeof createDOMPurify> | undefined

type TrustedPolicy = { createHTML(s: string): TrustedHTML }

type NoTrustedTypesFallback = { createHTML(s: string): string }

/* node:coverage ignore start */
export function createTrustedPolicy(
  name: string
): () => NoTrustedTypesFallback | TrustedPolicy {
  let policy: NoTrustedTypesFallback | TrustedPolicy | undefined
  return () => {
    if (!policy) {
      policy =
        typeof window !== 'undefined' && window.trustedTypes
          ? window.trustedTypes.createPolicy(name, { createHTML: s => s })
          : { createHTML: s => s }
    }
    return policy
  }
}
/* node:coverage ignore end */

let getRichPolicy = createTrustedPolicy('slowreader-rich')
let getParsePolicy = createTrustedPolicy('slowreader-parse')

// Chrome checks styles inside <template> even in DOMParser against app’s
// Content-Security-Policy and logs an error for each of them
function renameTemplates(html: string): string {
  return html.replace(/<(\/?)template(?=[\s/>])/gi, '<$1renamed-template')
}

export function parseDocument(
  content: string,
  type: DOMParserSupportedType = 'text/html'
): Document {
  let document = new DOMParser().parseFromString(
    getParsePolicy().createHTML(
      type === 'text/html' ? renameTemplates(content) : content
    ) as string,
    type
  )
  for (let template of document.querySelectorAll('renamed-template')) {
    template.remove()
  }
  return document
}

export function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

export function isAbsoluteUrl(value: string): boolean {
  return /^[a-z][a-z\d+.-]*:/i.test(value)
}

/**
 * Browser can not load this media by URL on its own, since the loader
 * has own URL schema for it, like `telegram:`.
 */
export function isLoaderMedia(url: string): boolean {
  return /^(?!https?:|data:|blob:)[a-z][\w+.-]*:/i.test(url)
}

/**
 * Only web pages, since feed could put `javascript:` to the link.
 */
export function onlyWebLink(
  link: null | string | undefined,
  base: string
): string | undefined {
  let trimmed = link?.trim()
  if (!trimmed) return undefined
  let url = URL.parse(trimmed, base)
  if (!url || !['http:', 'https:'].includes(url.protocol)) return undefined
  return url.href
}

/**
 * /a.jpg?w=500,q=80 500w, /a.jpg?w=1200,q=80 1200w
 * /a.jpg 1x,/b.jpg 2x
 * /a.jpg, /b.jpg 2x
 */
const SRCSET_CANDIDATE = /([^\s,]\S*[^\s,]|[^\s,])(\s+[^,]+)?/g

export function mapRelativeSrcset(
  value: string,
  resolve: (link: string) => string
): string {
  return value.replace(
    SRCSET_CANDIDATE,
    (candidate: string, link: string, descriptor: string = '') => {
      if (isAbsoluteUrl(link)) return candidate
      return resolve(link) + descriptor
    }
  )
}

function readSrcset(
  value: null | string
): { descriptor: string; url: string }[] {
  if (!value) return []
  return [...value.matchAll(SRCSET_CANDIDATE)].map(match => {
    return { descriptor: match[2]?.trim() ?? '', url: match[1]! }
  })
}

function findSrcsets(image: Element): (null | string)[] {
  let sets = [image.getAttribute('srcset') ?? image.getAttribute('data-srcset')]
  let picture = image.parentElement
  if (picture?.localName === 'picture') {
    for (let source of picture.children) {
      if (source.localName === 'source' && !source.hasAttribute('media')) {
        sets.push(
          source.getAttribute('srcset') ?? source.getAttribute('data-srcset')
        )
      }
    }
  }
  return sets
}

function findSrc(image: Element): null | string {
  return image.getAttribute('src') ?? image.getAttribute('data-src')
}

/**
 * Every file of the image, which the text can show on some screen.
 */
export function getImageUrls(image: Element): string[] {
  let candidates = findSrcsets(image).flatMap(readSrcset)
  return [...new Set([findSrc(image), ...candidates.map(i => i.url)])].filter(
    i => i !== null
  )
}

/**
 * The widest file of the image with smaller files as copies, when `srcset`
 * tells their widths, or the screen width of the image for `x` density.
 */
export function getImageFile(
  image: Element
): undefined | { copies?: { url: string; width: number }[]; url: string } {
  let src = findSrc(image)
  let attribute = image.getAttribute('width') ?? ''
  let shown = /^\d+$/.test(attribute) ? Number(attribute) : 0
  let widths = new Map<string, number>()
  let densest: undefined | { density: number; url: string }
  let candidates = findSrcsets(image).flatMap(readSrcset)
  for (let { descriptor, url } of candidates) {
    let value = parseFloat(descriptor)
    if (descriptor.endsWith('w') && value > 0) {
      widths.set(url, Math.max(widths.get(url) ?? 0, value))
    } else {
      let density = descriptor.endsWith('x') && value > 0 ? value : 1
      if (shown > 0) {
        widths.set(url, Math.max(widths.get(url) ?? 0, density * shown))
      } else if (!densest || density > densest.density) {
        densest = { density, url }
      }
    }
  }
  let noWidths = !candidates.some(i => i.descriptor.endsWith('w'))
  if (src && shown > 0 && noWidths && !widths.has(src)) widths.set(src, shown)
  let sorted = [...widths].toSorted((a, b) => b[1] - a[1])
  if (sorted.length > 0) {
    let copies = sorted
      .slice(1)
      .map(([url, width]) => ({ url, width }))
      .toReversed()
    return { url: sorted[0]![0], ...(copies.length > 0 && { copies }) }
  }
  let url = densest && densest.density > 1 ? densest.url : (src ?? densest?.url)
  return url ? { url } : undefined
}

function isHidden(element: Element): boolean {
  if (element.hasAttribute('hidden')) return true
  let style = element.getAttribute('style')
  return !!style && /display\s*:\s*none|visibility\s*:\s*hidden/i.test(style)
}

function isTracker(element: Element): boolean {
  return (
    element.localName === 'img' &&
    /^[01](px)?$/.test(element.getAttribute('width') ?? '') &&
    /^[01](px)?$/.test(element.getAttribute('height') ?? '')
  )
}

function getPurify(): ReturnType<typeof createDOMPurify> {
  if (!DOMPurify) {
    DOMPurify = createDOMPurify(window)
    DOMPurify.addHook('uponSanitizeElement', node => {
      let element = node as Element
      if (
        node.nodeType === ELEMENT_NODE &&
        (element.localName === 'renamed-template' ||
          isHidden(element) ||
          (removeTrackers.get() && isTracker(element)))
      ) {
        element.remove()
      }
    })
    DOMPurify.addHook('uponSanitizeAttribute', (node, data) => {
      if (data.attrName === 'id' && !ID_TAGS.has(node.localName)) {
        data.keepAttr = false
      } else if (data.attrName === 'class') {
        // Emoji should stay inside the text line, unlike other images
        let known = {
          a: ['hashtag'],
          img: ['emoji'],
          span: ['hashtag', 'spoiler']
        }[node.localName]
        let classes = data.attrValue
          .split(' ')
          .filter(name => known?.includes(name))
        data.keepAttr = classes.length > 0
        data.attrValue = classes.join(' ')
      } else if (
        data.attrName === 'src' &&
        node.localName === 'img' &&
        isLoaderMedia(data.attrValue)
      ) {
        // DOMPurify removes URLs with unknown schema
        data.forceKeepAttr = true
      }
    })
  }
  return DOMPurify
}

/**
 * Loader resolves URLs on refresh. Relative URL, which left after it,
 * would load from the app’s domain.
 */
function removeRelativeUrls(node: Element): void {
  let ids = new Set(
    Array.from(node.querySelectorAll('[id]'), element => element.id)
  )
  for (let element of node.querySelectorAll('[href], [src]')) {
    for (let attr of ['href', 'src']) {
      let value = element.getAttribute(attr)
      if (value === null || isAbsoluteUrl(value)) continue
      if (
        attr === 'href' &&
        value.startsWith('#') &&
        ids.has(ID_PREFIX + value.slice(1))
      ) {
        element.setAttribute('href', '#' + ID_PREFIX + value.slice(1))
        continue
      }
      element.remove()
      break
    }
  }
  for (let element of node.querySelectorAll('[srcset]')) {
    let relative = false
    mapRelativeSrcset(element.getAttribute('srcset')!, link => {
      relative = true
      return link
    })
    if (relative) element.removeAttribute('srcset')
  }
}

function moveToData(element: Element, attr: string): void {
  let value = element.getAttribute(attr)
  if (value === null) return
  element.setAttribute(`data-${attr}`, value)
  element.removeAttribute(attr)
}

function delayMediaLoading(node: Element): void {
  for (let image of node.querySelectorAll('img')) {
    if (image.classList.contains('emoji')) {
      image.replaceWith(image.getAttribute('alt') ?? '')
    } else {
      moveToData(image, 'src')
      moveToData(image, 'srcset')
    }
  }
  for (let source of node.querySelectorAll('picture source')) {
    moveToData(source, 'srcset')
  }
  for (let video of node.querySelectorAll('video')) {
    video.removeAttribute('poster')
  }
}

export function sanitizeDOM(html: string): Element {
  let node = getPurify().sanitize(renameTemplates(html), {
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
    ALLOWED_ATTR: [
      'abbr',
      'align',
      'alt',
      'cite',
      'class',
      'colspan',
      'datetime',
      'default',
      'dir',
      'headers',
      'height',
      'href',
      'id',
      'kind',
      'label',
      'lang',
      'loop',
      'media',
      'muted',
      'open',
      'playsinline',
      'poster',
      'reversed',
      'rowspan',
      'scope',
      'sizes',
      'span',
      'src',
      'srclang',
      'srcset',
      'start',
      'title',
      'translate',
      'type',
      'value',
      'width'
    ],
    ALLOWED_TAGS,
    RETURN_DOM: true,
    SANITIZE_NAMED_PROPS: true
  })
  removeRelativeUrls(node)
  for (let media of node.querySelectorAll('video, audio')) {
    media.setAttribute('controls', '')
    media.setAttribute('preload', 'none')
  }
  let loading = canUseNetwork(cacheImages.get()) ? 'eager' : 'lazy'
  for (let image of node.querySelectorAll('img')) {
    image.setAttribute('loading', loading)
    image.setAttribute('decoding', 'async')
  }
  if (isSaveData()) delayMediaLoading(node)
  return node
}

export function parseRichTranslation(
  text: string,
  link?: string
): string | TrustedHTML {
  let html = getPurify()
    .sanitize(text, { ALLOWED_TAGS: [] })
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/^[*-][ .](.*)/gm, '<ul><li>$1</li></ul>')
    .replace(/<\/ul>\n<ul>/g, '\n')
  if (html.includes('\n\n')) {
    html = html
      .split('\n\n')
      .map(s => (s.startsWith('<ul>') ? s : `<p>${s}</p>`))
      .join('')
  }
  if (link) {
    html = html.replace(/\[(.*?)\]/gm, `<a href="${link}">$1</a>`)
  }
  return getRichPolicy().createHTML(html)
}

/**
 * Remove tags and decode HTML entities to show the text in the interface.
 *
 * The parser is used instead of a regexp on purpose: `<[^>]*>` on a text
 * with many `<` and no `>` takes quadratic time, and feeds are not trusted.
 */
export function stripHTML(html: string): string {
  let root = parseDocument(html).documentElement
  for (let spoiler of root.querySelectorAll('span.spoiler')) {
    spoiler.textContent = '…'
  }
  return getTextWithBreaks(root)
}

/**
 * Text of the element with line breaks after blocks, so words of two
 * paragraphs are not glued together. It changes the element.
 */
export function getTextWithBreaks(root: Element): string {
  for (let block of root.querySelectorAll(
    'blockquote, br, div, h1, h2, h3, h4, h5, h6, li, p, pre, tr'
  )) {
    block.after('\n')
  }
  return (root.textContent || '').trim()
}

function createMarker(document: Document, text: string): Element {
  let marker = document.createElement('post-marker')
  marker.append(text)
  return marker
}

function findTextEnd(root: Element): Element {
  let end = root
  while (
    end.lastElementChild &&
    /^(p|div|blockquote|ul|ol|li|h[1-6])$/.test(
      end.lastElementChild.localName
    ) &&
    !end.lastElementChild.nextSibling?.textContent?.trim()
  ) {
    end = end.lastElementChild
  }
  return end
}

/**
 * Puts the marker after the `…` of the cut or in the end of the last text.
 */
export function appendMoreMarker(root: Element): void {
  let paragraph = root.ownerDocument.createElement('p')
  paragraph.append(createMarker(root.ownerDocument, '…'))
  root.append(paragraph)
}

export function addMarker(root: Element, text: string): void {
  let marker = createMarker(root.ownerDocument, text)
  let cut = root.querySelector('post-marker')
  if (cut) {
    cut.after(' ', marker)
  } else {
    findTextEnd(root).append(' ', marker)
  }
}

function isTag(node: Node | null | undefined, name: string): boolean {
  return node?.nodeType === ELEMENT_NODE && (node as Element).localName === name
}

function skipSpaces(node: Node | null): Node | null {
  while (node?.nodeType === TEXT_NODE && !node.nodeValue!.trim()) {
    node = node.previousSibling
  }
  return node
}

/**
 * Cut the sanitized article to `max` chars of text, but not shorter than
 * `min`. Returns `true` when something was cut.
 *
 * The best place to cut is a border of a block, so the last closed block,
 * the last double `<br>` and the last finished sentence are remembered
 * as a checkpoint. If the limit is reached inside a block which started
 * after the checkpoint, everything after it is replaced by `…`.
 *
 * Code is not cut in the middle: `<pre>` or `<code>` with a text before it
 * is replaced by `…` as a whole.
 *
 * `…` is wrapped into `<post-marker>`, so `addMarker()` can find the cut.
 * Sanitizer removes this tag, so the article can’t fake it.
 *
 * The DOM is cut in place, since it goes to the card as is: counting
 * the chars of the HTML string instead would cut an article with heavy
 * markup long before the reader had 500 chars to read.
 */
export function truncateDOM(root: Element, min: number, max: number): boolean {
  if (root.textContent.length <= max) return false

  let document = root.ownerDocument
  let chars = 0
  let checkpoint: Node | undefined
  let checkpointChars = 0
  let cut = false

  function setCheckpoint(node: Node): void {
    checkpoint = node
    checkpointChars = chars
  }

  function removeAfter(node: Node): void {
    let current: Node | null = node
    while (current !== null && current !== root) {
      let parent: Node | null = current.parentNode
      while (current.nextSibling) current.nextSibling.remove()
      current = parent
    }
  }

  function inNewBlock(node: Node, from: Node): boolean {
    let parent: Node | null = node.parentNode
    while (parent !== null && parent !== root) {
      let name = (parent as Element).localName
      if (BLOCK_TAGS.has(name) && !parent.contains(from)) return true
      parent = parent.parentNode
    }
    return false
  }

  function cutToCheckpoint(block: boolean): void {
    removeAfter(checkpoint!)
    if (block) {
      let paragraph = document.createElement('p')
      paragraph.append(createMarker(document, '…'))
      checkpoint!.parentNode!.append(paragraph)
    } else {
      checkpoint!.parentNode!.append(' ', createMarker(document, '…'))
    }
  }

  function cutText(text: Text): void {
    let remaining = max - chars
    let previous = skipSpaces(text.previousSibling)
    let doubleBr =
      isTag(previous, 'br') &&
      isTag(skipSpaces(previous!.previousSibling), 'br')
    let block = !!checkpoint && inNewBlock(text, checkpoint)
    let code =
      text.parentElement!.closest('pre') ?? text.parentElement!.closest('code')
    if (checkpoint && checkpointChars >= min / 2 && (doubleBr || block)) {
      cutToCheckpoint(block)
    } else if (code && chars > 0) {
      removeAfter(code)
      code.replaceWith(createMarker(document, '…'))
    } else {
      text.nodeValue = truncateText(
        text.nodeValue!,
        Math.max(0, min - chars),
        remaining
      ).replace(/…$/, '')
      removeAfter(text)
      text.after(createMarker(document, '…'))
    }
  }

  function walk(parent: Node): void {
    for (let child of Array.from(parent.childNodes)) {
      if (child.nodeType === TEXT_NODE) {
        let text = child.nodeValue!
        let remaining = max - chars
        if (remaining <= 0) {
          removeAfter(child)
          child.remove()
          cut = true
        } else if (text.length <= remaining) {
          chars += text.length
          if (SENTENCE_END.test(text.trim())) setCheckpoint(child)
        } else {
          cutText(child as Text)
          cut = true
        }
      } else if (child.nodeType === ELEMENT_NODE) {
        let element = child as Element
        if (
          isTag(element, 'br') &&
          isTag(skipSpaces(element.previousSibling), 'br')
        ) {
          setCheckpoint(element)
        }
        walk(element)
        if (!cut && BLOCK_TAGS.has(element.localName)) setCheckpoint(element)
      }
      if (cut) return
    }
  }

  walk(root)
  cleanTail(root, document)
  return cut
}

/**
 * `<br><br>…` in the end is a paragraph break, and a tag which separated
 * something from the cut part has nothing to separate anymore.
 */
function cleanTail(root: Element, document: Document): void {
  let last = root.lastChild
  if (isTag(last, 'post-marker')) {
    let breaks = 0
    let previous = skipSpaces(last!.previousSibling)
    while (isTag(previous, 'br')) {
      breaks += 1
      previous = skipSpaces(previous!.previousSibling)
    }
    if (breaks >= 2) {
      while (root.lastChild && root.lastChild !== previous) {
        root.lastChild.remove()
      }
      let paragraph = document.createElement('p')
      paragraph.append(createMarker(document, '…'))
      root.append(paragraph)
    }
  }
  while (isTag(root.lastChild, 'br') || isTag(root.lastChild, 'hr')) {
    root.lastChild!.remove()
  }
}
