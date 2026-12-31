import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { Plugin } from 'vite'

import { addNonBreaking, replaceTemplate } from './docs.ts'
import { insertLayout } from './layout.ts'
import {
  collapse,
  decode,
  HTML_TOKENS,
  htmlToMarkdown,
  VOID
} from './markdown.ts'
import {
  getLocalPath,
  getMarkdownPath,
  isTranslated,
  type Page,
  parsePage,
  TRANSLATIONS
} from './pages.ts'

const LANDINGS = join(import.meta.dirname, '..')
const ORIGIN = 'https://slowreader.app'

// Path to the font file from a page for languages, which have own
// `@font-face` in layout.css
const FONTS: Partial<Record<string, string>> = {
  ru: '../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-cyrillic-wght-normal.woff2'
}

export type Texts = Record<string, string>

interface HtmlElement {
  children: HtmlNode[]
  end: number
  name: string
  open: string
  start: number
}

type HtmlNode = { end: number; start: number; text: string } | HtmlElement

const WITHOUT_TEXT = new Set(['script', 'style', 'svg'])

const LETTER = /\p{L}/u

function hasWords(text: string): boolean {
  return LETTER.test(text.replaceAll(/\{\{\w+\}\}/g, ''))
}

function parseHtml(html: string): HtmlNode[] {
  let root: HtmlNode[] = []
  let opened: HtmlElement[] = []
  let doctype = html.startsWith('<!') ? html.indexOf('>') + 1 : 0
  for (let match of html.slice(doctype).matchAll(HTML_TOKENS)) {
    let [token, closing, tag, attributes = ''] = match
    let start = doctype + match.index
    let end = start + token.length
    let siblings = opened.at(-1)?.children ?? root
    if (closing) {
      opened.pop()!.end = end
    } else if (tag) {
      let name = tag.toLowerCase()
      let element = { children: [], end, name, open: token, start }
      siblings.push(element)
      if (!VOID.has(name) && !attributes.endsWith('/')) opened.push(element)
    } else if (!token.startsWith('<!--')) {
      siblings.push({ end, start, text: token })
    }
  }
  return root
}

function isBlank(node: HtmlNode): boolean {
  if ('text' in node) return node.text.trim() === ''
  return WITHOUT_TEXT.has(node.name) || node.children.every(isBlank)
}

function trimBlank(nodes: HtmlNode[]): HtmlNode[] {
  let first = nodes.findIndex(i => !isBlank(i))
  let last = nodes.findLastIndex(i => !isBlank(i))
  return nodes.slice(first, last + 1)
}

function findPhrases(nodes: HtmlNode[]): HtmlNode[][] {
  if (nodes.some(i => 'text' in i && hasWords(i.text))) {
    return [trimBlank(nodes)]
  }
  return nodes.flatMap(i => {
    if ('text' in i || WITHOUT_TEXT.has(i.name)) return []
    return findPhrases(i.children)
  })
}

function toKey(phrase: HtmlNode[]): { key: string; tags: Map<string, string> } {
  let elements: HtmlElement[] = []
  function findElements(nodes: HtmlNode[]): void {
    for (let node of nodes) {
      if ('text' in node) continue
      elements.push(node)
      findElements(node.children)
    }
  }
  findElements(phrase)

  let tags = new Map<string, string>()
  let names = new Map<HtmlElement, string>()
  for (let element of elements) {
    let same = elements.filter(i => i.name === element.name)
    let number = same.length > 1 ? same.indexOf(element) + 1 : ''
    names.set(element, `${element.name}${number}`)
    tags.set(`${element.name}${number}`, element.open)
  }

  function toText(nodes: HtmlNode[]): string {
    return nodes
      .map(node => {
        if ('text' in node) return decode(node.text)
        let name = names.get(node)!
        if (VOID.has(node.name)) return `<${name}>`
        return `<${name}>${toText(node.children)}</${name}>`
      })
      .join('')
  }
  return { key: collapse(toText(phrase)), tags }
}

function replaceTexts(
  html: string,
  translate: (key: string) => string | undefined
): string {
  let result = html.replace(/<[a-z](?:[^>"]|"[^"]*")*>/gi, tag => {
    let meta =
      /\s(?:name="description"|property="og:(?:description|title)")/.test(tag)
    return tag.replace(
      meta ? /(\scontent=")([^"]+)/g : /(\s(?:alt|aria-label|title)=")([^"]+)/g,
      (all, attribute: string, value: string) => {
        if (!LETTER.test(value)) return all
        let text = translate(collapse(decode(value)))
        if (text === undefined) return all
        return (
          attribute + text.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
        )
      }
    )
  })
  for (let phrase of findPhrases(parseHtml(result)).toReversed()) {
    let { key, tags } = toKey(phrase)
    let text = translate(key)
    if (text === undefined) continue
    let start = phrase[0]!.start
    let end = phrase.at(-1)!.end
    let source = result.slice(start, end)
    result =
      result.slice(0, start) +
      /^\s*/.exec(source)![0] +
      text
        .replaceAll('&', '&amp;')
        .replace(/<(\/?)([a-z]+)(\d*)>/g, (_, closing, name, number) => {
          return closing ? `</${name}>` : (tags.get(`${name}${number}`) ?? '')
        }) +
      /\s*$/.exec(source)![0] +
      result.slice(end)
  }
  return result
}

/**
 * Texts of the page for translators, without texts from the template.
 */
export function findTexts(html: string): string[] {
  let texts = new Set<string>()
  replaceTexts(html, key => {
    if (!key.includes('{{')) texts.add(key)
    return undefined
  })
  // Phrases are replaced from the end, but translators need the page order
  return [...texts].toReversed()
}

async function readTexts(name: string, locale: string): Promise<Texts> {
  let file = join(LANDINGS, name, `${name}.${locale}.json`)
  if (!existsSync(file)) return {}
  return JSON.parse(await readFile(file, 'utf8')) as Texts
}

/**
 * Translates labels, which are not in HTML files. English text is the key.
 */
export async function loadLabels(
  locale: string
): Promise<(label: string) => string> {
  let texts = locale === 'en' ? {} : await readTexts('layout', locale)
  return label => texts[label] ?? label
}

function localizeLinks(html: string, locale: string): string {
  return html.replace(/<(?:a|link)\s(?:[^>"]|"[^"]*")*>/g, tag => {
    if (tag.includes('hreflang=')) return tag
    return tag.replace(
      /(\shref=")(\/[^"#?]*)/,
      (link: string, attribute: string, path: string) => {
        if (path === '/copy-demo-db') return `${link}?locale=${locale}`
        let page = {
          locale,
          path: path === '/index.md' ? '/' : path.replace(/\.(atom|md)$/, '')
        }
        if (!isTranslated(page)) return link
        if (path.endsWith('.md')) return attribute + getMarkdownPath(page)
        return attribute + `/${locale}${path === '/' ? '' : path}`
      }
    )
  })
}

function getLanguageName(locale: string): string {
  let name = new Intl.DisplayNames(locale, { type: 'language' }).of(locale)!
  return name[0]!.toLocaleUpperCase(locale) + name.slice(1)
}

function linkLanguages(html: string, { locale, path }: Page): string {
  let pages = ['en', ...TRANSLATIONS]
    .map(i => ({ locale: i, path }))
    .filter(isTranslated)
  if (pages.length === 1 || path === '/og') {
    return html.replaceAll(/<details class="languages">.*?<\/details>/gs, '')
  }
  let alternates = [
    ...pages.map(i => [i.locale, getLocalPath(i)] as const),
    ['x-default', path] as const
  ].map(([lang, href]) => {
    return `<link rel="alternate" hreflang="${lang}" href="${ORIGIN}${href}" />\n`
  })
  let links = pages.map(i => {
    let current = i.locale === locale ? ' aria-current="page"' : ''
    return (
      `<li><a class="languages_link" href="${getLocalPath(i)}"` +
      ` hreflang="${i.locale}" lang="${i.locale}"${current}>` +
      `${getLanguageName(i.locale)}</a></li>`
    )
  })
  return replaceTemplate(html, {
    language: getLanguageName(locale),
    links: links.join('')
  }).replace('</head>', `${alternates.join('')}</head>`)
}

async function localizePage(html: string, page: Page): Promise<string> {
  let { locale, path } = page
  if (locale === 'en') return linkLanguages(html, page)
  let texts: Texts = {
    ...(await readTexts('layout', locale)),
    ...(path === '/' ? await readTexts('root', locale) : {}),
    ...(path === '/rss' ? await readTexts('rss', locale) : {})
  }
  let result = replaceTexts(html, key => {
    return Object.hasOwn(texts, key)
      ? addNonBreaking(texts[key]!, locale)
      : undefined
  })
  result = localizeLinks(result, locale)
    .replace(/(<html[^>]*\slang=")en"/, `$1${locale}"`)
    .replace(`${ORIGIN}/og.jpg`, `${ORIGIN}/og.${locale}.jpg`)
    .replace(/(\.\.\/screenshots\/[\w-]+)\.webp/g, (file, name: string) => {
      let local = `${name}.${locale}.webp`
      return existsSync(join(LANDINGS, 'root', local)) ? local : file
    })
  if (FONTS[locale]) {
    result = result.replace(
      '</head>',
      '<link rel="preload" as="font" type="font/woff2" crossorigin ' +
        `href="${FONTS[locale]}" /></head>`
    )
  }
  return linkLanguages(result, page)
}

const ENGLISH_PAGES = ['root', 'rss'].map(name => {
  return join(LANDINGS, name, `${name}.html`)
})

export const localePages = TRANSLATIONS.flatMap(locale =>
  ['root', 'rss', 'og']
    .map(name => join(LANDINGS, name, `${name}.${locale}.html`))
    .filter(file => isTranslated(parsePage(file)))
)

function readEnglish(file: string): Promise<string> {
  let { locale } = parsePage(file)
  return readFile(file.replace(`.${locale}.html`, '.html'), 'utf8')
}

export function locales(): Plugin {
  return {
    buildStart() {
      for (let locale of TRANSLATIONS) {
        for (let name of ['layout', 'root', 'rss']) {
          let file = join(LANDINGS, name, `${name}.${locale}.json`)
          if (existsSync(file)) this.addWatchFile(file)
        }
      }
    },

    async generateBundle() {
      for (let file of [...ENGLISH_PAGES, ...localePages]) {
        if (basename(file).startsWith('og.')) continue
        let page = parsePage(file)
        let html = await insertLayout(await readEnglish(file))
        this.emitFile({
          fileName: getMarkdownPath(page).slice(1),
          source: htmlToMarkdown(await localizePage(html, page)),
          type: 'asset'
        })
      }
    },

    load(id) {
      return localePages.includes(id) ? readEnglish(id) : null
    },

    name: 'locales',

    resolveId(id) {
      return localePages.includes(id) ? id : null
    },

    transformIndexHtml: {
      handler(html, { filename }) {
        return localizePage(html, parsePage(filename))
      },
      order: 'pre'
    }
  }
}
