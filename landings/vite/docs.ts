import { Marked } from 'marked'
import { readdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import Typograf from 'typograf'
import type { Plugin } from 'vite'

import { getMarkdownPath, parsePage } from './pages.ts'

const DOCS = join(import.meta.dirname, '..', '..', 'docs')
// Vite names the result file by the page path inside `landings/`
const PAGES = join(import.meta.dirname, '..', 'docs')

let typografs = new Map<string, Typograf>()

export function addNonBreaking(html: string, locale: string): string {
  let typograf = typografs.get(locale)
  if (!typograf) {
    let known = Typograf.hasLocale(locale)
    typograf = new Typograf({
      disableRule: '*',
      enableRule: ['common/nbsp/*', ...(known ? [`${locale}/nbsp/*`] : [])],
      locale: [...(known ? [locale] : []), 'en-US']
    })
    typografs.set(locale, typograf)
  }
  return typograf.execute(html)
}

export const docPages = readdirSync(DOCS)
  .filter(i => i.endsWith('.md'))
  .map(i => join(PAGES, i.replace(/\.md$/, '.html')))

async function readSource(page: string): Promise<string> {
  let source = join(DOCS, basename(page, '.html') + '.md')
  let markdown = await readFile(source, 'utf8')
  // Translation keeps there the hash of its English file
  return markdown.replace(/^<!-- en: \w+ -->\n+/, '')
}

export function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function highlightFilter(query: string): string {
  let html = ''
  let last = 0
  for (let match of query.matchAll(
    /(?<comment>#.*)|(?<string>"(?:\\.|[^"\\])*"?)|(?<prefix>[\w-]+:)|(?<operator>\b(?:and|or|not)\b)/gi
  )) {
    let [type] = Object.entries(match.groups!).find(([, text]) => text)!
    html += escapeXml(query.slice(last, match.index))
    html += `<span class="doc_${type}">${escapeXml(match[0])}</span>`
    last = match.index + match[0].length
  }
  return html + escapeXml(query.slice(last))
}

let parser = new Marked({
  renderer: {
    code({ lang, text }) {
      if (lang !== 'filter') return false
      return `<pre><code>${highlightFilter(text)}</code></pre>\n`
    }
  }
})

export function replaceTemplate(
  template: string,
  values: Record<string, string>
): string {
  let result = template
  for (let [key, value] of Object.entries(values)) {
    result = result.replaceAll(`{{${key}}}`, () => value)
  }
  return result
}

export function docs(): Plugin {
  return {
    enforce: 'pre',

    async generateBundle() {
      for (let page of docPages) {
        this.emitFile({
          fileName: getMarkdownPath(parsePage(page)).slice(1),
          source: await readSource(page),
          type: 'asset'
        })
      }
    },

    async load(id) {
      if (!docPages.includes(id)) return null
      let template = join(import.meta.dirname, '..', 'layout', 'layout.html')
      this.addWatchFile(template)
      this.addWatchFile(join(DOCS, basename(id, '.html') + '.md'))
      let [layout, markdown] = await Promise.all([
        readFile(template, 'utf8'),
        readSource(id)
      ])
      let page = parsePage(id)
      let title = markdown.match(/^# (.+)$/m)?.[1] ?? basename(id, '.html')
      return replaceTemplate(layout, {
        content: addNonBreaking(
          parser.parse(markdown, { async: false }),
          page.locale
        ),
        markdown: getMarkdownPath(page),
        title
      })
    },

    name: 'docs',

    resolveId(id) {
      return docPages.includes(id) ? id : null
    }
  }
}
