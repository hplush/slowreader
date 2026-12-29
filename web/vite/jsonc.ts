import type { Plugin } from 'vite'

export function parseJsonc(code: string): unknown {
  return JSON.parse(code.replaceAll(/^\s*\/\/.*$/gm, ''))
}

/**
 * Translations keep the English text in comments, which must not get
 * to the bundle.
 */
export function jsonc(): Plugin {
  return {
    enforce: 'pre',
    name: 'jsonc',
    transform(code, id) {
      if (!id.endsWith('.jsonc')) return undefined
      let json = JSON.stringify(JSON.stringify(parseJsonc(code)))
      return { code: `export default JSON.parse(${json})`, map: null }
    }
  }
}
