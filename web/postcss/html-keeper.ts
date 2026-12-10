// PostCSS plugin to avoid any CSS changes by Vite in index.html inline styles,
// which show the loading state. It saves CSS document before any other
// PostCSS plugin, restores it after them, and removes all whitespaces.

import type { Plugin, Root } from 'postcss'

export const htmlKeeper = {
  postcssPlugin: 'html-keeper',
  prepare(result) {
    if (result.opts.from?.includes('.html')) {
      let before: Root
      return {
        Once(root) {
          before = root.clone()
          before.walkDecls(decl => {
            decl.raws = { before: '', between: ':' }
            decl.value = decl.value.replace(/,\s+/g, ',').replace(/0\./g, '.')
          })
          before.walkRules(rule => {
            rule.raws = { after: '', before: '', between: '' }
          })
          before.walkAtRules(atrule => {
            atrule.params = atrule.params
              .replace(/:\s+/g, ':')
              .replace(/\s\s+/g, ' ')
            atrule.raws = { after: '', afterName: ' ', before: '' }
          })
          before.walkComments(comment => {
            comment.remove()
          })
        },
        OnceExit(root) {
          root.raws = {}
          root.nodes = []
          root.append(before.nodes)
        }
      }
    } else {
      return {}
    }
  }
} satisfies Plugin
