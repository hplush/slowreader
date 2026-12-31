#!/usr/bin/env node
// Script to block a release with missing, outdated, or broken translations.
// It checks nothing until the release is being prepared (the version
// in api/index.ts has no git tag). Run it with `--strict` to check them now.
// Texts of Android, iOS, and the extension are only printed.

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, globSync, readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { styleText } from 'node:util'

import { VERSION } from '../api/index.ts'
import { findTexts, type Texts } from '../landings/vite/locales.ts'
import { TRANSLATIONS } from '../landings/vite/pages.ts'
import { LABELS, parseChangelog } from '../landings/vite/releases.ts'
import { parseJsonc } from '../web/vite/jsonc.ts'

const ROOT = join(import.meta.dirname, '..')

export type Area = 'app' | 'clients' | 'docs' | 'landings' | 'releases'

export type Problem = {
  area: Area
  file: string
  key: string
} & (
  | { changes: string; current: string; type: 'changed' }
  | { current: string; english: string; old: string; type: 'outdated' }
  | { current: string; english: string; reason: string; type: 'broken' }
  | { english: string; type: 'missing' }
  | { type: 'extra' }
)

interface Translated {
  current: string
  forms?: Record<string, string>
  old: string
}

function read(file: string): string {
  let path = join(ROOT, file)
  return existsSync(path) ? readFileSync(path, 'utf8') : ''
}

function git(...args: string[]): string | undefined {
  try {
    return execFileSync('git', args, {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    })
  } catch {
    return undefined
  }
}

export function isReleasePreparing(): boolean {
  return !git('rev-parse', '--verify', `refs/tags/${VERSION}`)
}

function hash(text: string): string {
  // The same as `git hash-object`, so `git diff` can find the old text
  return createHash('sha1')
    .update(`blob ${Buffer.byteLength(text)}\0${text}`)
    .digest('hex')
    .slice(0, 8)
}

function findAll(text: string, pattern: RegExp): string {
  return Array.from(text.matchAll(pattern), i => i[1] ?? i[0])
    .toSorted()
    .join(' ')
}

const SAME: [string, RegExp][] = [
  ['params', /\{\w+\}|%s/g],
  ['tags', /<\/?[a-z]+\d*(?=[\s>])/g],
  ['links', /\]\(([^)#]+)/g],
  ['code', /```[\s\S]*?```|`[^`\n]+`/g]
]

function findBroken(english: string, current: string): string | undefined {
  let broken = SAME.find(
    ([, pattern]) => findAll(english, pattern) !== findAll(current, pattern)
  )
  return broken && `different ${broken[0]}`
}

function compare(
  place: Pick<Problem, 'area' | 'file'>,
  english: Map<string, string>,
  translated: Map<string, Translated>,
  findError: (english: string, value: Translated) => string | undefined = (
    text,
    value
  ) => findBroken(text, value.current)
): Problem[] {
  let problems: Problem[] = []
  for (let [key, text] of english) {
    let value = translated.get(key)
    if (!value?.current) {
      problems.push({ ...place, english: text, key, type: 'missing' })
      continue
    }
    let { current, old } = value
    let reason = findError(text, value)
    if (old !== text) {
      let type = 'outdated' as const
      problems.push({ ...place, current, english: text, key, old, type })
    } else if (reason) {
      let type = 'broken' as const
      problems.push({ ...place, current, english: text, key, reason, type })
    }
  }
  for (let key of translated.keys()) {
    if (!english.has(key)) problems.push({ ...place, key, type: 'extra' })
  }
  return problems
}

type Base = Record<string, string> | string

// Agents write a regular space instead of a non-breaking one
function normalizeSpaces(text: string): string {
  return text.replaceAll('\u00A0', ' ')
}

function joinForms(base: Base): string {
  let text = typeof base === 'string' ? base : Object.values(base).join(' | ')
  return normalizeSpaces(text).replaceAll('\n', '\\n')
}

export function toBlock(folder: string): string {
  return folder.replace(/-([a-z])/g, (_, i: string) => i.toUpperCase())
}

/**
 * English messages of the app by the folder in core/messages/.
 */
export async function loadEnglish(): Promise<Map<string, Map<string, Base>>> {
  let files = globSync('core/messages/*/en.ts', { cwd: ROOT }).toSorted()
  return new Map(
    await Promise.all(
      files.map(async (file): Promise<[string, Map<string, Base>]> => {
        let folder = basename(dirname(file))
        let module = (await import(join(ROOT, file))) as Record<
          string,
          { base: Record<string, { input: Base } | string> }
        >
        let { base } = module[`${toBlock(folder)}Messages`]!
        return [
          folder,
          new Map(
            Object.entries(base).map(([key, value]) => [
              key,
              typeof value === 'string' ? value : value.input
            ])
          )
        ]
      })
    )
  )
}

/**
 * Translation of the messages block with the English text from comments.
 */
export function parseMessages(jsonc: string): Map<string, Translated> {
  if (!jsonc) return new Map()
  let data = parseJsonc(jsonc) as Record<string, Base>
  let comments = new Map(
    Array.from(jsonc.matchAll(/^ {2}\/\/ (.*)\n {2}"(\w+)":/gm), i => [
      i[2]!,
      normalizeSpaces(i[1]!)
    ])
  )
  return new Map(
    Object.entries(data).map(([key, value]) => [
      key,
      {
        current: joinForms(value),
        forms: typeof value === 'string' ? undefined : value,
        old: comments.get(key) ?? ''
      }
    ])
  )
}

function getForms(locale: string): string[] {
  let rules = new Intl.PluralRules(locale)
  let numbers = [...Array(1001).keys(), 1_000_000]
  return [...new Set(numbers.map(i => rules.select(i)))]
}

async function checkApp(locale: string): Promise<Problem[]> {
  let problems: Problem[] = []
  let list = read(`core/messages/${locale}.ts`)
  let forms = getForms(locale)
  for (let [folder, base] of await loadEnglish()) {
    let file = `core/messages/${folder}/${locale}.jsonc`
    let translated = parseMessages(read(file))
    problems.push(
      ...compare(
        { area: 'app', file },
        new Map([...base].map(([key, text]) => [key, joinForms(text)])),
        translated
      ).filter(i => i.type !== 'broken')
    )
    for (let [key, value] of translated) {
      let text = base.get(key)
      if (text === undefined || value.old !== joinForms(text)) continue
      let reason: string | undefined
      if (typeof text === 'string') {
        reason = value.forms
          ? 'no plural forms'
          : findBroken(text, value.current)
      } else {
        let missing = forms.filter(i => !value.forms?.[i])
        let params = new Set(joinForms(text).match(/\{\w+\}/g))
        let used = new Set(value.current.match(/\{\w+\}/g))
        if (missing.length > 0) {
          reason = `no ${missing.join(', ')} plural forms`
        } else if (params.symmetricDifference(used).size > 0) {
          reason = 'different params'
        }
      }
      if (reason) {
        problems.push({
          area: 'app',
          current: value.current,
          english: joinForms(text),
          file,
          key,
          reason,
          type: 'broken'
        })
      }
    }
    if (
      translated.size > 0 &&
      !list.includes(`'./${folder}/${locale}.jsonc'`)
    ) {
      problems.push({
        area: 'app',
        english: `export { default as ${toBlock(folder)} } from './${folder}/${locale}.jsonc'`,
        file: `core/messages/${locale}.ts`,
        key: toBlock(folder),
        type: 'missing'
      })
    }
  }
  return problems
}

/**
 * English texts of landings by the name of the translation file.
 */
export function loadLandings(): Map<string, Set<string>> {
  let pages = ['root', 'rss'].map((name): [string, string[]] => [
    name,
    findTexts(read(`landings/${name}/${name}.html`))
  ])
  let common = new Set([
    ...findTexts(read('landings/layout/layout.html')),
    ...findTexts(read('landings/layout/footer.html')),
    ...findTexts(read('landings/layout/languages.html')),
    ...findTexts(read('landings/og/og.html').replace(/<title>.*<\/title>/, '')),
    ...Object.values(LABELS)
  ])
  let [root, rss] = pages.map(i => new Set(i[1]))
  for (let text of root!.intersection(rss!)) common.add(text)
  return new Map([
    ['layout', common],
    ['root', root!.difference(common)],
    ['rss', rss!.difference(common)]
  ])
}

function checkLandings(locale: string): Problem[] {
  return [...loadLandings()].flatMap(([name, texts]) => {
    let file = `landings/${name}/${name}.${locale}.json`
    let json = JSON.parse(read(file) || '{}') as Texts
    return compare(
      { area: 'landings', file },
      new Map([...texts].map(i => [i, i])),
      new Map(
        Object.entries(json).map(([key, current]) => [
          key,
          { current, old: key }
        ])
      )
    )
  })
}

function checkDocs(locale: string): Problem[] {
  return readdirSync(join(ROOT, 'docs'))
    .filter(i => /^[\w-]+\.md$/.test(i))
    .flatMap((name): Problem[] => {
      let source = `docs/${name}`
      let file = source.replace(/\.md$/, `.${locale}.md`)
      let english = read(source)
      let current = read(file)
      let key = `<!-- en: ${hash(english)} -->`
      let place = { area: 'docs' as const, file, key }
      if (!current) return [{ ...place, english, type: 'missing' as const }]
      let [first] = current.split('\n', 1)
      if (first !== key) {
        let old = /^<!-- en: (\w+) -->/.exec(first!)?.[1]
        let changes = old && git('diff', '--no-ext-diff', old, source)
        return [
          changes
            ? { ...place, changes, current, type: 'changed' as const }
            : { ...place, current, english, old: '', type: 'outdated' as const }
        ]
      }
      let withoutOriginalLink = current.replace(
        /<a [^>]*hreflang="en"[^>]*>.*?<\/a>/,
        ''
      )
      let reason = findBroken(english, withoutOriginalLink.replace(first, ''))
      return reason
        ? [{ ...place, current, english, reason, type: 'broken' as const }]
        : []
    })
}

export function splitReleases(markdown: string): Map<string, string> {
  return new Map(
    markdown
      .split(/\n(?=## )/)
      .slice(1)
      .map(i => [/^## (\S+)/.exec(i)![1]!, i.trim()])
  )
}

function checkReleases(locale: string): Problem[] {
  let file = `CHANGELOG.${locale}.md`
  let area = 'releases' as const
  let english = splitReleases(read('CHANGELOG.md'))
  let changelog = read(file)
  let translated = splitReleases(changelog)
  let parsed = new Set(parseChangelog(changelog).map(i => i.version))
  let versions = [...english.keys()]
  let oldest = versions.findLastIndex(i => translated.has(i))
  let required = new Set(versions.slice(0, oldest + 1))
  if (isReleasePreparing() && english.has(VERSION)) required.add(VERSION)
  let problems: Problem[] = []
  for (let version of required) {
    let text = english.get(version)!
    let current = translated.get(version)
    let key = `<!-- en: ${hash(text)} -->`
    if (!current) {
      problems.push({ area, english: text, file, key, type: 'missing' })
      continue
    }
    let old = /<!-- en: (\w+) -->$/.exec(current)?.[1] ?? ''
    if (!key.includes(` ${old} `)) {
      let type = 'outdated' as const
      problems.push({ area, current, english: text, file, key, old: '', type })
      continue
    }
    let reason = parsed.has(version)
      ? findBroken(text, current.replace(key, ''))
      : 'wrong title or date line'
    if (reason) {
      let type = 'broken' as const
      problems.push({ area, current, english: text, file, key, reason, type })
    }
  }
  for (let key of translated.keys()) {
    if (!english.has(key)) problems.push({ area, file, key, type: 'extra' })
  }
  return problems
}

function parsePairs(
  text: string,
  pattern: RegExp
): Map<string, { current: string; old: string }> {
  return new Map(
    Array.from(text.matchAll(pattern), ({ groups }) => [
      groups!.key!,
      { current: groups!.text!, old: groups!.old ?? groups!.key! }
    ])
  )
}

function parsePlist(file: string, keys: string[]): Map<string, string> {
  let plist = read(file)
  return new Map(
    keys.map(key => [
      key,
      new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`).exec(
        plist
      )![1]!
    ])
  )
}

const ANDROID =
  /(?:<!-- (?<old>.*?) -->\s*)?<string name="(?<key>\w+)">(?<text>[^<]*)<\/string>/g
const IOS =
  /(?:\/\* (?<old>.*?) \*\/\s*)?"(?<key>(?:[^"\\]|\\.)+)" = "(?<text>(?:[^"\\]|\\.)*)";/g

function checkClients(locale: string): Problem[] {
  let area = 'clients' as const
  let android = parsePairs(
    read('android/src/main/res/values/strings.xml'),
    ANDROID
  )
  let swift = globSync('ios/**/*.swift', { cwd: ROOT }).flatMap(file => {
    let pattern = file.endsWith('FocusFilter.swift')
      ? /"([A-Z][^"]* [^"]*)"/g
      : /String\(\s*localized: "([^"]+)"/g
    return Array.from(read(file).matchAll(pattern), i => i[1]!)
  })
  let messages = JSON.parse(read('extension/_locales/en/messages.json')) as {
    [key: string]: { message: string }
  }
  let extension = `extension/_locales/${locale}/messages.json`
  let extensionJson = JSON.parse(read(extension) || '{}') as {
    [key: string]: { description?: string; message: string }
  }
  let limits: Record<string, number> = { description: 132, name: 75 }

  let androidFile = `android/src/main/res/values-${locale}/strings.xml`
  let swiftFile = `ios/Shared/${locale}.lproj/Localizable.strings`
  let appFile = `ios/App/${locale}.lproj/InfoPlist.strings`
  let shareFile = `ios/Share/${locale}.lproj/InfoPlist.strings`
  return [
    ...compare(
      { area, file: androidFile },
      new Map([...android].map(([key, i]) => [key, i.current])),
      parsePairs(read(androidFile), ANDROID)
    ),
    ...compare(
      { area, file: swiftFile },
      new Map(swift.map(i => [i, i])),
      parsePairs(read(swiftFile), IOS)
    ),
    ...compare(
      { area, file: appFile },
      parsePlist('ios/App/Info.plist', ['NSPhotoLibraryAddUsageDescription']),
      parsePairs(read(appFile), IOS)
    ),
    ...compare(
      { area, file: shareFile },
      parsePlist('ios/Share/Info.plist', ['CFBundleDisplayName']),
      parsePairs(read(shareFile), IOS)
    ),
    ...Object.entries(messages).flatMap(([key, { message }]) => {
      let value = extensionJson[key]
      // Page takes its `lang` attribute from this message
      let expected = key === 'lang' ? locale : undefined
      return compare(
        { area, file: extension },
        new Map([[key, message]]),
        new Map(
          value && [
            [key, { current: value.message, old: value.description ?? '' }]
          ]
        ),
        (text, { current }) => {
          if (expected && current !== expected) return `must be ${expected}`
          if (current.length > (limits[key] ?? Infinity)) {
            return `longer than ${limits[key]} characters`
          }
          return findBroken(text, current)
        }
      )
    }),
    ...Object.keys(extensionJson)
      .filter(key => !messages[key])
      .map(key => ({ area, file: extension, key, type: 'extra' as const }))
  ]
}

export async function checkTranslations(locale: string): Promise<Problem[]> {
  return [
    ...(await checkApp(locale)),
    ...checkLandings(locale),
    ...checkDocs(locale),
    ...checkReleases(locale),
    ...checkClients(locale)
  ]
}

/**
 * Full texts are for the agent, and a person needs only their beginning.
 */
export function printProblem(problem: Problem, limit = Infinity): string {
  function add(name: string, text: string): string {
    if (text.length <= limit) return `  ${name}: ${text}`
    return `  ${name}: ${text.slice(0, limit).split('\n', 1)[0]}…`
  }
  let lines = [`${problem.file}: ${problem.key}`]
  if (problem.type === 'missing') {
    lines.push(
      problem.english === problem.key
        ? '  Not translated'
        : add('Not translated', problem.english)
    )
  } else if (problem.type === 'changed') {
    lines.push(
      add('Changes in English', problem.changes),
      add('Old translation', problem.current)
    )
  } else if (problem.type === 'outdated') {
    if (problem.old) lines.push(add('Old English', problem.old))
    lines.push(
      add('New English', problem.english),
      add('Old translation', problem.current)
    )
  } else if (problem.type === 'broken') {
    lines.push(`  Broken: ${problem.reason}`)
    if (problem.english !== problem.key) {
      lines.push(add('English', problem.english))
    }
    lines.push(add('Translation', problem.current))
  } else {
    lines.push('  Not used anymore')
  }
  return lines.join('\n')
}

if (
  import.meta.main &&
  (process.argv.includes('--strict') || isReleasePreparing())
) {
  let failed = false
  for (let locale of TRANSLATIONS) {
    for (let problem of await checkTranslations(locale)) {
      let blocks = problem.area !== 'clients'
      if (blocks) failed = true
      process.stderr.write(
        styleText(blocks ? 'red' : 'yellow', printProblem(problem, 200)) + '\n'
      )
    }
  }
  if (failed) {
    process.stderr.write('\nRun pnpm translate\n')
    process.exit(1)
  }
}
