import { createI18n, eachMessage } from '@nanostores/i18n'
import { persistentAtom } from '@nanostores/persistent'
import type { Locale } from '@slowreader/api'
import { atom, computed } from 'nanostores'

import {
  type Environment,
  getEnvironment,
  onEnvironment
} from './environment.ts'

/**
 * User’s choice on Interface page. It is empty until user picks something.
 */
export const localeSetting = persistentAtom<Locale | undefined>(
  'slowreader:locale'
)

/**
 * Language on the screen. It is changed only after its translation was loaded.
 */
export const locale = atom('en')

/**
 * Interface page shows this language with a loader, until `locale` is changed.
 */
export const localeLoading = atom<string | undefined>()

/**
 * Interface page shows it under the language field.
 */
export const localeError = atom<unknown>()

let load: Environment['translationLoader']

export const i18n = createI18n(locale, {
  get: code => load(code),
  preprocessors: [
    eachMessage(str => {
      // Use non-breaking hyphen and non-breaking space after prepositions
      return str.replace(/-/g, '‑').replace(/(\s)(\p{Ll}{1,3})\s/gu, '$1$2 ')
    })
  ]
})

/**
 * Client waits for it before `setupEnvironment()`, since opening the database
 * already shows a label. After that, core calls it on the language change.
 */
export async function loadLocale(
  code: string,
  loader: Environment['translationLoader']
): Promise<void> {
  // User can change the language again during the loading
  let isLast = (): boolean => localeLoading.get() === code
  load = loader
  localeLoading.set(code)
  localeError.set(undefined)
  try {
    await i18n.load(code)
    if (isLast()) locale.set(code)
  } catch (e) {
    if (isLast()) localeError.set(e)
    throw e
  } finally {
    if (isLast()) localeLoading.set(undefined)
  }
}

/**
 * Interface page calls it on user’s choice. The choice is saved only after
 * the loading, so there is nothing to revert on an error.
 */
export async function changeLocale(code: Locale): Promise<void> {
  let env = getEnvironment()
  try {
    await loadLocale(code, env.translationLoader)
    if (locale.get() === code) localeSetting.set(code)
  } catch (e) {
    env.warn(e)
  }
}

onEnvironment(env => {
  return computed(
    [localeSetting, env.locale],
    (setting, system) => setting ?? system
  ).listen(code => {
    loadLocale(code, env.translationLoader).catch(env.warn)
  })
})

/**
 * Interface page shows languages by their own names, so user can find
 * the language even if the current one is unknown to them.
 */
export function getLanguageName(code: string): string {
  let name = new Intl.DisplayNames(code, { type: 'language' }).of(code)!
  return name[0]!.toLocaleUpperCase(code) + name.slice(1)
}

/**
 * Links from the app to docs and releases and the releases loader use it
 * to open the page or feed in the language of the app.
 */
export function getLocalePath(code: string, path: string): string {
  if (code === 'en') return path
  return path === '/' ? `/${code}` : `/${code}${path}`
}
