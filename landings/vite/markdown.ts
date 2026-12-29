import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Plugin } from 'vite'

import { insertFooter } from './footer.ts'

const LANDINGS = {
  'index.md': join(import.meta.dirname, '..', 'root', 'root.html'),
  'rss.md': join(import.meta.dirname, '..', 'rss', 'rss.html')
}

// Header repeats the hero buttons and images have no Markdown URL yet
const SKIP = new Set(['header', 'picture', 'script', 'style', 'svg'])

export const VOID = new Set([
  'br',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source'
])

const INLINE = new Set(['b', 'em', 'i', 'span'])

const BLOCKS: Record<string, [string, string]> = {
  dt: ['**', '**'],
  h1: ['# ', ''],
  h2: ['## ', ''],
  h3: ['### ', '']
}

export const HTML_TOKENS =
  /<!--[\s\S]*?-->|<(\/?)([a-z][\w-]*)((?:[^>"]|"[^"]*")*)>|[^<]+/gi

const ENTITIES: Record<string, string> = {
  amp: '&',
  gt: '>',
  lt: '<',
  nbsp: '\xA0',
  quot: '"'
}

export function decode(text: string): string {
  return text.replace(
    /&(#x?)?(\w+);/g,
    (entity, code: string | undefined, name: string) => {
      if (code) {
        return String.fromCodePoint(parseInt(name, code === '#x' ? 16 : 10))
      }
      return ENTITIES[name] ?? entity
    }
  )
}

function attr(attributes: string, name: string): string | undefined {
  let value = new RegExp(`\\s${name}="([^"]*)"`).exec(attributes)?.[1]
  return value && decode(value)
}

export function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

export function htmlToMarkdown(html: string): string {
  let title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? ''
  let body = /<body>([\s\S]*)<\/body>/.exec(html)?.[1] ?? html
  let blocks = [{ list: false, text: `# ${decode(title)}` }]
  let line = ''
  let block: [string, string] = ['', '']
  let inline: { href?: string; label?: string; start: number }[] = []
  let lists: number[] = []
  let skip: { depth: number; tag: string } | undefined

  function flush(): void {
    let text = collapse(line)
    if (text) {
      blocks.push({
        list: /^(-|\d+\.) $/.test(block[0]),
        text: block[0] + text + block[1]
      })
    }
    line = ''
    block = ['', '']
  }

  for (let [token, closing, tag, attributes = ''] of body.matchAll(
    HTML_TOKENS
  )) {
    let name = tag?.toLowerCase()
    if (skip) {
      if (name === skip.tag && !attributes.endsWith('/')) {
        skip.depth += closing ? -1 : 1
      }
      if (skip.depth === 0) skip = undefined
    } else if (!name) {
      if (!token.startsWith('<!--') && !inline.some(i => i.label)) {
        line += decode(token)
      }
    } else if (name === 'a' || name === 'strong') {
      if (closing) {
        let { href, label, start } = inline.pop()!
        let text = label ?? collapse(line.slice(start))
        line = line.slice(0, start)
        if (text) line += href ? `[${text}](${href})` : `**${text}**`
      } else {
        inline.push({
          href: attr(attributes, 'href'),
          label: attr(attributes, 'aria-label'),
          start: line.length
        })
      }
    } else if (VOID.has(name) || attributes.endsWith('/') || INLINE.has(name)) {
      continue
    } else if (closing) {
      flush()
      if (name === 'ul' || name === 'ol') lists.pop()
    } else if (SKIP.has(name) || attr(attributes, 'aria-hidden') === 'true') {
      skip = { depth: 1, tag: name }
    } else {
      flush()
      if (name === 'ul' || name === 'ol') {
        lists.push(name === 'ol' ? 1 : 0)
      } else if (name === 'li') {
        let number = lists.at(-1)
        block = [number ? `${number}. ` : '- ', '']
        if (number) lists[lists.length - 1] = number + 1
      } else {
        block = BLOCKS[name] ?? ['', '']
      }
    }
  }
  flush()

  return (
    blocks
      .map((i, index) => {
        let prev = blocks[index - 1]
        if (!prev) return i.text
        return (prev.list && i.list ? '\n' : '\n\n') + i.text
      })
      .join('') + '\n'
  )
}

export function landingsMarkdown(): Plugin {
  return {
    async generateBundle() {
      for (let [fileName, page] of Object.entries(LANDINGS)) {
        let html = await insertFooter(await readFile(page, 'utf8'))
        this.emitFile({
          fileName,
          source: htmlToMarkdown(html),
          type: 'asset'
        })
      }
    },

    name: 'landings-markdown'
  }
}
