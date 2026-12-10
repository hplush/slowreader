// Check that Svelte files have no hardcoded text in the UI, which must be
// in core/messages to be translated.

import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { styleText } from 'node:util'
import { parse } from 'svelte/compiler'

const ROOT = join(import.meta.dirname, '..')
const ATTRIBUTES = new Set(['alt', 'aria-label', 'placeholder', 'title'])
const LETTERS = /\p{L}/u
const PROP_TEXT = /^\p{Lu}| /u
const NOT_TEXT_PROPS = new Set(['autocomplete', 'class'])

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

type Node = { [key: string]: unknown; start: number; type: string }

function isNode(value: unknown): value is Node {
  return typeof value === 'object' && value !== null && 'type' in value
}

function checkAttribute(
  attribute: Node,
  component: boolean,
  file: string,
  source: string
): void {
  let name = String(attribute.name)
  let parts = Array.isArray(attribute.value)
    ? attribute.value
    : [attribute.value]
  for (let part of parts) {
    if (!isNode(part)) continue
    if (part.type === 'Text') {
      let text = String(part.data)
      if (
        ATTRIBUTES.has(name)
          ? LETTERS.test(text)
          : component && !NOT_TEXT_PROPS.has(name) && PROP_TEXT.test(text)
      ) {
        report(file, source, part.start, text)
      }
    } else {
      // Strings in attribute expressions are often IDs or query examples
      walk(part.expression ?? part, file, source)
    }
  }
}

function walk(
  node: unknown,
  file: string,
  source: string,
  strings = false
): void {
  if (Array.isArray(node)) {
    for (let child of node) walk(child, file, source, strings)
    return
  }
  if (!isNode(node) || node.type === 'StyleDirective') return
  if (node.type === 'Text' && LETTERS.test(String(node.data))) {
    report(file, source, node.start, String(node.data))
  } else if (
    strings &&
    node.type === 'Literal' &&
    typeof node.value === 'string' &&
    node.value.includes(' ') &&
    LETTERS.test(node.value)
  ) {
    report(file, source, node.start, node.value)
  }
  let component = node.type === 'Component'
  for (let [key, value] of Object.entries(node)) {
    if (key === 'attributes' && Array.isArray(value)) {
      for (let attribute of value) {
        if (isNode(attribute) && attribute.type === 'Attribute') {
          checkAttribute(attribute, component, file, source)
        } else {
          walk(attribute, file, source)
        }
      }
    } else {
      walk(value, file, source, strings || node.type === 'ExpressionTag')
    }
  }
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
