// PostCSS plugin to disable all :hover and :active styles
// on html.is-quiet-cursor and :hover on html.is-only-touch.

import type { Plugin } from 'postcss'

export const quietCursor = {
  postcssPlugin: 'quietCursor',
  Rule(rule) {
    if (!rule.selector.includes(':')) return

    let fixed = []
    let changed = false
    for (let selector of rule.selectors) {
      if (!selector.includes('.is-quiet-cursor')) {
        if (selector.includes(':hover')) {
          fixed.push(
            ':where(html:not(.is-quiet-cursor, .is-only-touch)) ' + selector
          )
          changed = true
          continue
        } else if (selector.includes(':active')) {
          fixed.push(':where(html:not(.is-quiet-cursor)) ' + selector)
          changed = true
          continue
        }
      }
      fixed.push(selector)
    }
    if (changed) rule.selector = fixed.join(',')
  }
} satisfies Plugin
