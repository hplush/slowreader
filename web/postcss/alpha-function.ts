// PostCSS plugin to replace alpha() for browsers without it:
// Chrome < 151, Firefox < 155, and Safari < 27.

import type { Plugin } from 'postcss'

export const alphaFunction = {
  Declaration(decl) {
    if (decl.value.includes('alpha(')) {
      decl.value = decl.value.replaceAll(
        /\balpha\(\s*from\s+(var\([^()]+\)|[^\s()/]+)\s*\/\s*([^()]+?)\s*\)/g,
        (match, base, alpha) => `oklch(from ${base} l c h / ${alpha})`
      )
    }
  },
  postcssPlugin: 'alpha-function'
} satisfies Plugin
