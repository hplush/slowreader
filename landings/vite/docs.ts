import { Marked } from 'marked'
import { readdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import Typograf from 'typograf'
import type { Plugin } from 'vite'

const DOCS = join(import.meta.dirname, '..', '..', 'docs')
// Vite names the result file by the page path inside `landings/`
const PAGES = join(import.meta.dirname, '..', 'docs')

export const typograf = new Typograf({
  disableRule: '*',
  enableRule: 'common/nbsp/*',
  locale: ['en-US']
})

let sources = readdirSync(DOCS).filter(i => i.endsWith('.md'))

export const docPages = sources.map(i =>
  join(PAGES, i.replace(/\.md$/, '.html'))
)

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
      for (let name of sources) {
        this.emitFile({
          fileName: `docs/${name}`,
          source: await readFile(join(DOCS, name), 'utf8'),
          type: 'asset'
        })
      }
    },

    async load(id) {
      if (!docPages.includes(id)) return null
      let template = join(import.meta.dirname, '..', 'layout', 'layout.html')
      let source = join(DOCS, basename(id, '.html') + '.md')
      this.addWatchFile(template)
      this.addWatchFile(source)
      let [layout, markdown] = await Promise.all([
        readFile(template, 'utf8'),
        readFile(source, 'utf8')
      ])
      let title = markdown.match(/^# (.+)$/m)?.[1] ?? basename(id, '.html')
      return replaceTemplate(layout, {
        content: typograf.execute(parser.parse(markdown, { async: false })),
        markdown: `/docs/${basename(id, '.html')}.md`,
        title
      })
    },

    name: 'docs',

    resolveId(id) {
      return docPages.includes(id) ? id : null
    }
  }
}
