#!/usr/bin/env node
// Script to find messages, which are not used by the app, or which translation
// nobody will see on a screenshot, because they are not in any story.

import { spawnSync } from 'node:child_process'
import { globSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { styleText } from 'node:util'

import { loadEnglish, toBlock } from './check-translations.ts'
import { nextProgress, printAboveProgress, startProgress } from './progress.ts'
import { scanStories } from './scan-stories.ts'

const ROOT = join(import.meta.dirname, '..')

const WITHOUT_STORY = [
  // confirm()
  'accounts.deleteConfirm',
  'cloud.deleteWarning',
  'organize.deleteCategoryConform',
  'organize.deleteConform',
  'organize.deleteFinalConform',
  'organize.resetStatsConfirm',
  'storage.deleteWarning',
  'storage.rebuildWarning',
  // Text of the email
  'auth.email',
  // Core saves them to the database as titles of posts and feeds
  'add.releasesTitle',
  'coach.deadFeedsTitle',
  'coach.localDataTitle',
  'coach.suggestionsTitle',
  // Interface page hides the select until we have the second language
  'interface.language',
  // Native menu and toolbar of iOS
  'navbar.menuTab',
  'navbar.more',
  // Screen reader says them only after a click
  'filters.moved',
  'later.removed',
  'post.extracted',
  'post.markedRead',
  'post.markedUnread',
  'post.opened',
  'post.reactionRemoved',
  // Buttons over the video, which is playing or loading
  'post.playWithSound',
  'post.stopLoading',
  // Almost the same text is already in the story of this list
  'organize.noLikedPosts',
  'organize.noOpenedPosts',
  'organize.perYear',
  // Page of the demo is outside of the app
  'demo.appOpen',
  'demo.copying',
  'demo.differentBuilds',
  'demo.failed',
  'demo.hasData'
]

interface Message {
  file: string
  key: string
  name: string
  store: string
}

function readSources(pattern: string, exclude: string[] = []): string[] {
  return globSync(pattern, { cwd: ROOT, exclude }).map(file =>
    readFileSync(join(ROOT, file), 'utf8')
  )
}

function checkTypes(): { failed: boolean; output: string } {
  let { error, status, stderr, stdout } = spawnSync(
    './node_modules/.bin/svelte-check',
    [
      '--incremental',
      '--tsconfig',
      './tsconfig.svelte-check.json',
      '--output',
      'machine'
    ],
    { cwd: join(ROOT, 'web'), encoding: 'utf8' }
  )
  if (error) throw error
  return { failed: status !== 0, output: stdout + stderr }
}

function isMentioned({ key, store }: Message, source: string): boolean {
  return (
    new RegExp(`\\b${store}\\b`).test(source) &&
    new RegExp(`\\b${key}\\b`).test(source)
  )
}

function isReadDirectly({ key, store }: Message, source: string): boolean {
  let imported = new RegExp(
    `import\\s+\\{[^}]*\\b${store}\\b(?:\\s+as\\s+(\\w+))?[^}]*\\}`
  ).exec(source)
  if (!imported) return false
  let alias = imported[1] ?? store
  return new RegExp(
    `\\b${alias}\\.get\\(\\)\\.${key}\\b|\\$${alias}\\.${key}\\b`
  ).test(source)
}

function isUsedByTypes({ file, key }: Message): boolean {
  let original = readFileSync(file, 'utf8')
  writeFileSync(
    file,
    original.replace(new RegExp(`^  ${key}:`, 'm'), `  ${key}Unused:`)
  )
  try {
    // Story can show the message, which the app does not use anymore
    return / ERROR "(?!stories\/)/.test(checkTypes().output)
  } finally {
    writeFileSync(file, original)
  }
}

// Broken types would make every message look used
let types = checkTypes()
if (types.failed) {
  process.stderr.write(styleText('red', 'Fix types first\n') + types.output)
  process.exit(1)
}

let shown = await scanStories()
let messages = [...(await loadEnglish())].flatMap(([folder, block]) =>
  [...block.keys()].map((key): Message => ({
    file: join(ROOT, 'core', 'messages', folder, 'en.ts'),
    key,
    name: `${toBlock(folder)}.${key}`,
    store: `${toBlock(folder)}Messages`
  }))
)

let stories = readSources('web/stories/**/*.{svelte,ts}')
let app = readSources('{core,web}/**/*.{svelte,ts}', [
  '**/node_modules/**',
  'core/messages/**',
  'core/test/**',
  'web/dist/**',
  'web/stories/**'
])
let doubtful = messages.filter(i => {
  return (
    (!shown[i.name] || stories.some(source => isMentioned(i, source))) &&
    !app.some(source => isReadDirectly(i, source))
  )
})

printAboveProgress(`Checking types for ${doubtful.length} messages`, 'status')
startProgress(doubtful.length)
let unused = doubtful
  .filter(i => {
    let used = isUsedByTypes(i)
    nextProgress()
    return !used
  })
  .map(i => i.name)

let names = messages.map(i => i.name)
let missing = names.filter(i => {
  return !shown[i] && !WITHOUT_STORY.includes(i) && !unused.includes(i)
})
let extra = WITHOUT_STORY.filter(i => shown[i] || !names.includes(i))
for (let message of unused) {
  process.stderr.write(styleText('red', `${message} is not used\n`))
}
for (let message of missing) {
  process.stderr.write(styleText('red', `${message} is not in any story\n`))
}
for (let message of extra) {
  process.stderr.write(
    styleText('red', `Remove ${message} from WITHOUT_STORY\n`)
  )
}
if (unused.length + missing.length + extra.length > 0) {
  process.stderr.write(
    `\n${unused.length} of ${messages.length} messages are not used, ` +
      `${missing.length} have no story\n`
  )
  process.exit(1)
}
