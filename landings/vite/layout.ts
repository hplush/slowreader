import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Plugin } from 'vite'

import { replaceTemplate } from './docs.ts'

const LAYOUT = join(import.meta.dirname, '..', 'layout')
const FOOTER = join(LAYOUT, 'footer.html')
const LANGUAGES = join(LAYOUT, 'languages.html')

export async function insertLayout(page: string): Promise<string> {
  let [footer, languages] = await Promise.all([
    readFile(FOOTER, 'utf8'),
    readFile(LANGUAGES, 'utf8')
  ])
  return replaceTemplate(page, { footer, languages })
}

export function layout(): Plugin {
  return {
    buildStart() {
      this.addWatchFile(FOOTER)
      this.addWatchFile(LANGUAGES)
    },

    name: 'layout',

    transformIndexHtml: {
      handler: insertLayout,
      order: 'pre'
    }
  }
}
