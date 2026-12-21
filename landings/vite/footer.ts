import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Plugin } from 'vite'

import { replaceTemplate } from './docs.ts'

const FOOTER = join(import.meta.dirname, '..', 'layout', 'footer.html')

export async function insertFooter(page: string): Promise<string> {
  return replaceTemplate(page, { footer: await readFile(FOOTER, 'utf8') })
}

export function footer(): Plugin {
  return {
    buildStart() {
      this.addWatchFile(FOOTER)
    },

    name: 'footer',

    transformIndexHtml: {
      handler: insertFooter,
      order: 'pre'
    }
  }
}
