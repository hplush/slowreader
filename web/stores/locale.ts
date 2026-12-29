import { browser, type ComponentsJSON } from '@nanostores/i18n'
import { LOCALES } from '@slowreader/api'
import { detectNetworkError } from '@slowreader/core'
import { atom } from 'nanostores'

let iosLocale = LOCALES.find(i => i === window.slowreaderLocale)

export const locale = iosLocale
  ? atom(iosLocale)
  : browser({ available: LOCALES })

let files = import.meta.glob<ComponentsJSON>([
  '../../core/messages/*.ts',
  '!../../core/messages/index.ts'
])

export async function translationLoader(name: string): Promise<ComponentsJSON> {
  let load = files[`../../core/messages/${name}.ts`]
  if (!load) throw new Error(`No ${name} translation`)
  return detectNetworkError(load)
}
