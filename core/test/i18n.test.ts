import type { ComponentsJSON } from '@nanostores/i18n'
import type { Locale } from '@slowreader/api'
import { atom } from 'nanostores'
import { equal } from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { setTimeout } from 'node:timers/promises'

import {
  changeLocale,
  commonMessages,
  getLanguageName,
  getLocalePath,
  i18n,
  interfaceMessages,
  loadLocale,
  locale,
  localeError,
  localeLoading,
  localeSetting,
  navbarMessages,
  setupEnvironment
} from '../index.ts'
import { createPromise, expectWarning, getTestEnvironment } from './utils.ts'

describe('i18n', () => {
  let system = atom('en')
  let requests: string[] = []
  let answers: Record<string, ComponentsJSON> = {}

  beforeEach(() => {
    system.set('en')
    requests = []
    answers = {
      es: { interface: { language: 'Idioma' } },
      ru: { interface: { language: 'Язык' } }
    }
    setupEnvironment({
      ...getTestEnvironment(),
      locale: system,
      translationLoader(name) {
        requests.push(name)
        let answer = answers[name]
        if (!answer) return Promise.reject(new Error(`No ${name}`))
        return Promise.resolve(answer)
      }
    })
  })

  afterEach(async () => {
    localeSetting.set(undefined)
    await loadLocale('en', () => Promise.resolve({}))
    delete i18n.cache.es
    delete i18n.cache.ru
  })

  test('loads translation on language change', async t => {
    t.after(interfaceMessages.listen(() => {}))
    t.after(navbarMessages.listen(() => {}))
    let { theme } = interfaceMessages.get()
    let { refresh } = navbarMessages.get()

    system.set('ru')
    equal(locale.get(), 'en')
    await setTimeout(10)
    equal(locale.get(), 'ru')
    equal(interfaceMessages.get().language, 'Язык')
    equal(interfaceMessages.get().theme, theme)
    equal(navbarMessages.get().refresh, refresh)

    system.set('en')
    await setTimeout(10)
    equal(interfaceMessages.get().language, 'Language')
    system.set('ru')
    await setTimeout(10)
    equal(interfaceMessages.get().language, 'Язык')

    await changeLocale('en')
    equal(locale.get(), 'en')
    equal(localeSetting.get(), 'en')
    equal(getLanguageName(locale.get()), 'English')
    localeSetting.set(undefined)
    await setTimeout(10)
    equal(locale.get(), 'ru')
    equal(requests.join(), 'ru')
  })

  test('ignores translation if user changed the language again', async () => {
    let slow = createPromise<ComponentsJSON>()
    let first = loadLocale('ru', () => slow.promise())
    let second = loadLocale('es', () => Promise.resolve(answers.es!))
    equal(localeLoading.get(), 'es')
    await second
    equal(localeLoading.get(), undefined)
    slow.resolve(answers.ru!)
    await first
    equal(locale.get(), 'es')
    equal(interfaceMessages.get().language, 'Idioma')
  })

  test('keeps the language if loading failed', async () => {
    answers = {}
    await expectWarning(async () => {
      system.set('ru')
      await setTimeout(10)
      equal(String(localeError.get()), 'Error: No ru')
      await changeLocale('ru' as string as Locale)
    }, [new Error('No ru'), new Error('No ru')])
    equal(locale.get(), 'en')
    equal(localeLoading.get(), undefined)
    equal(localeSetting.get(), undefined)

    answers.ru = {}
    await changeLocale('ru' as string as Locale)
    equal(locale.get(), 'ru')
    equal(localeError.get(), undefined)
    equal(localeSetting.get(), 'ru')
    equal(getLanguageName(locale.get()), 'Русский')
  })

  test('adds non-breaking spaces to translations', async () => {
    await loadLocale('ru', () =>
      Promise.resolve({ common: { loading: 'Что-то на экране' } })
    )
    equal(commonMessages.get().loading, 'Что‑то на\xA0экране')
  })

  test('returns path of translated page', () => {
    equal(getLocalePath('en', '/'), '/')
    equal(getLocalePath('en', '/docs/privacy'), '/docs/privacy')
    equal(getLocalePath('ru', '/'), '/ru')
    equal(getLocalePath('ru', '/docs/privacy'), '/ru/docs/privacy')
  })
})
