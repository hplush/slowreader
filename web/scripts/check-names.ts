// Check that all CSS classes in Svelte files follow the BEM name system:
// ui/foo/bar.svelte should have only classes like: .foo-bar, .foo-bar_element,
// .foo-bar_element.is-modifier. Also force using only colors from tokens.

import { globSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { styleText } from 'node:util'
import postcss, {
  type CssSyntaxError,
  type Document,
  Root,
  type Rule
} from 'postcss'
import postcssHtml from 'postcss-html'
import nesting from 'postcss-nesting'
import selectorParser, {
  type ClassName,
  type Node as SelectorNode
} from 'postcss-selector-parser'

let usedNames = new Set<string>()
let unwrapper = postcss([nesting])

const COLORS_IGNORE = new Set(['ui/loader.svelte'])

const SHARED_BLOCKS = new Set(['card', 'emoji', 'hashtag'])

const OUTSIDE_MODIFIERS = new Set([
  'is-dark-theme',
  'is-error-mode',
  'is-light-theme',
  'is-neutral',
  'is-quiet-cursor',
  'is-warm'
])

function isAllowed(node: ClassName): boolean {
  return SHARED_BLOCKS.has(node.value) || OUTSIDE_MODIFIERS.has(node.value)
}

function getCompound(node: SelectorNode): SelectorNode[] {
  let compound = [node]
  for (let i = node.prev(); i && i.type !== 'combinator'; i = i.prev()) {
    compound.unshift(i)
  }
  for (let i = node.next(); i && i.type !== 'combinator'; i = i.next()) {
    compound.push(i)
  }
  return compound
}

function isBlock(node: SelectorNode, prefix: string): boolean {
  return node.type === 'class' && node.value === prefix
}

function isElement(node: SelectorNode, prefix: string): boolean {
  return (
    node.type === 'class' &&
    node.value.startsWith(prefix) &&
    /^[a-z-]+_[a-z-]+$/.test(node.value)
  )
}

function hasOwnClass(compound: SelectorNode[], prefix: string): boolean {
  return compound.some(node => {
    if (node.type === 'pseudo' && node.value === ':is') {
      return node.nodes.every(i => hasOwnClass(getCompound(i.last), prefix))
    } else {
      return isBlock(node, prefix) || isElement(node, prefix)
    }
  })
}

function isOwnModifier(node: SelectorNode, prefix: string): boolean {
  let compound = getCompound(node)
  if (hasOwnClass(compound, prefix)) return true
  let pseudo = node.parent?.parent as SelectorNode | undefined
  return (
    pseudo?.type === 'pseudo' &&
    [':is', ':not', ':where'].includes(pseudo.value) &&
    compound.at(-1) === node.parent!.last &&
    isOwnModifier(pseudo, prefix)
  )
}

class FileError extends Error {
  file: string
  constructor(message: string, file: string) {
    super(message)
    this.file = file
  }
}

let errors: (CssSyntaxError | FileError)[] = []

function parseSvelteStyles(content: string, path: string): Document {
  return postcssHtml.parse!(content, { from: path }) as Document
}

const WEB = join(import.meta.dirname, '..')
await Promise.all(
  globSync(join(WEB, '{ui,pages}', '**', '*.svelte')).map(async path => {
    let name = path.slice(WEB.length + 1).replace(/^(ui|pages)\//, '')

    if (usedNames.has(name)) {
      errors.push(new FileError(`Duplicate name: ${name}`, path))
    }
    usedNames.add(name)

    let content = await readFile(path, 'utf-8')
    if (!content.includes('<style')) return

    if (path.includes('/pages/')) {
      errors.push(
        new FileError(
          'Pages should not have custom <style>, all CSS should be in ui/',
          path
        )
      )
      return
    }

    function addError(error: CssSyntaxError): void {
      // postcss-html set the source of the block, not the whole file
      error.source = content
      errors.push(error)
    }

    let origin = parseSvelteStyles(content, path)
    let global: Rule | undefined
    for (let root of origin.nodes) {
      let children = root.nodes.filter(i => i.type !== 'comment')
      let first = children[0]
      if (
        children.length > 1 ||
        (first && first.type !== 'rule') ||
        (first && first.selector !== ':global')
      ) {
        addError(
          root.error('All components styles should be wrapped in :global')
        )
      } else {
        global = first
      }
    }
    if (!global) return

    let unwrapped = unwrapper.process(new Root({ nodes: global.nodes }), {
      from: path
    }).root

    let prefix = name
      .replace(/^(ui|pages)\//, '')
      .replace(/(\/index)?\.svelte$/, '')
      .replaceAll('/', '-')
    unwrapped.walkRules(rule => {
      let classChecker = selectorParser(selector => {
        selector.walkClasses(node => {
          if (
            isAllowed(node) ||
            isBlock(node, prefix) ||
            isElement(node, prefix)
          ) {
            return
          }
          if (/^(has|is)-[a-z-]+$/.test(node.value)) {
            if (!isOwnModifier(node, prefix)) {
              addError(
                rule.error(
                  `Parent can’t restyle this component by \`${node.value}\`. ` +
                    'Add a variant and a story to the component instead',
                  { word: node.value }
                )
              )
            }
          } else {
            addError(
              rule.error(
                `Selector \`${node.value}\` does ` +
                  'not follow our BEM name system',
                { word: node.value }
              )
            )
          }
        })
      })
      classChecker.processSync(rule)
    })
    if (!COLORS_IGNORE.has(path.slice(WEB.length + 1))) {
      unwrapped.walkDecls(decl => {
        if (decl.value.includes('oklch(')) {
          addError(
            decl.error(
              'Use CSS variables from `main/colors.css` instead of `oklch()`',
              { word: 'oklch(' }
            )
          )
        }
      })
    }
    unwrapped.walkAtRules(atrule => {
      if (atrule.name === 'keyframes') {
        let keyframe = atrule.params
        if (!keyframe.startsWith(`--${prefix}-`)) {
          addError(
            atrule.error(
              `Keyframes \`${keyframe}\` should start with \`--${prefix}-\``,
              { word: keyframe }
            )
          )
        }
      }
    })
  })
)

function fileTitle(text: string): string {
  return '\n' + styleText('yellow', text)
}

function description(text: string): string {
  return styleText(
    'red',
    text.replaceAll(/`[^`]+`/g, match => {
      return styleText('bold', match.slice(1, -1))
    }) + '\n'
  )
}

function summary(text: string): string {
  return styleText('red', styleText('bold', text))
}

function print(msg: string): void {
  process.stdout.write(msg + '\n')
}

let count = errors.length
if (count > 0) {
  for (let error of errors) {
    if (error instanceof FileError) {
      print(fileTitle(error.file))
      print(description(error.message))
      continue
    } else {
      let where = error.file!
      if (error.line) where += `:${error.line}`
      print(fileTitle(where))
      print(description(error.reason))
      print(error.showSourceCode())
    }
  }
  print('')
  print(summary(`Found ${count} ${count === 1 ? 'error' : 'errors'}`))
  process.exit(1)
}
