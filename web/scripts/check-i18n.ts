// Check that Svelte files have no hardcoded text in the UI, which must be
// in core/messages to be translated.

import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { styleText } from 'node:util'
import { parse } from 'svelte/compiler'

const ROOT = join(import.meta.dirname, '..')
const ATTRIBUTES = new Set(['alt', 'aria-label', 'placeholder', 'title'])
const LETTERS = /\p{L}/u

let errors: string[] = []

function report(
  file: string,
  source: string,
  start: number,
  text: string
): void {
  let line = source.slice(0, start).split('\n').length
  errors.push(
    styleText('yellow', `${file}:${line}`) +
      ' ' +
      styleText('red', `Move “${text.trim()}” to core/messages`)
  )
}

function walk(node: unknown, file: string, source: string): void {
  if (Array.isArray(node)) {
    for (let child of node) walk(child, file, source)
    return
  }
  if (typeof node !== 'object' || node === null) return
  if ('type' in node && node.type === 'StyleDirective') return
  if ('type' in node && node.type === 'Attribute') {
    if (
      'name' in node &&
      ATTRIBUTES.has(String(node.name)) &&
      'value' in node &&
      Array.isArray(node.value)
    ) {
      for (let part of node.value as { data?: string; start: number }[]) {
        if (part.data && LETTERS.test(part.data)) {
          report(file, source, part.start, part.data)
        }
      }
    }
    return
  }
  if (
    'type' in node &&
    node.type === 'Text' &&
    'data' in node &&
    'start' in node &&
    LETTERS.test(String(node.data))
  ) {
    report(file, source, Number(node.start), String(node.data))
  }
  for (let value of Object.values(node)) walk(value, file, source)
}

for (let file of globSync('**/*.svelte', {
  cwd: ROOT,
  exclude: ['node_modules/**', 'stories/**']
})) {
  let source = readFileSync(join(ROOT, file), 'utf8')
  walk(parse(source, { modern: true }).fragment, file, source)
}

if (errors.length > 0) {
  process.stderr.write(errors.join('\n') + '\n')
  process.exit(1)
}
