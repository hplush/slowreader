import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

import { LOCALES } from '../../api/index.ts'

const LANDINGS = join(import.meta.dirname, '..')
const ROOT = join(LANDINGS, '..')

export const TRANSLATIONS: readonly string[] = LOCALES.filter(i => i !== 'en')

export interface Page {
  locale: string
  path: string
}

export function parsePage(file: string): Page {
  let folder = basename(dirname(file))
  let name = basename(file, '.html')
  let locale = TRANSLATIONS.find(i => name.endsWith(`.${i}`)) ?? 'en'
  if (locale !== 'en') name = basename(name, `.${locale}`)
  if (folder === 'root') return { locale, path: '/' }
  if (folder === name || name === 'index') return { locale, path: `/${folder}` }
  return { locale, path: `/${folder}/${name}` }
}

export function getLocalPath({ locale, path }: Page): string {
  if (locale === 'en') return path
  return path === '/' ? `/${locale}` : `/${locale}${path}`
}

export function getMarkdownPath(page: Page): string {
  let path = getLocalPath(page)
  return path === '/' ? '/index.md' : `${path}.md`
}

export function isTranslated({ locale, path }: Page): boolean {
  if (locale === 'en') return true
  if (path === '/og') {
    return existsSync(join(LANDINGS, 'layout', `layout.${locale}.json`))
  } else if (path.startsWith('/docs/')) {
    return existsSync(join(ROOT, `${path}.${locale}.md`))
  } else if (path.startsWith('/releases')) {
    let changelog = join(ROOT, `CHANGELOG.${locale}.md`)
    if (!existsSync(changelog)) return false
    let version = path.slice('/releases/'.length)
    return (
      !version || readFileSync(changelog, 'utf8').includes(`\n## ${version}\n`)
    )
  }
  let name = path === '/' ? 'root' : path.slice(1)
  return existsSync(join(LANDINGS, name, `${name}.${locale}.json`))
}
