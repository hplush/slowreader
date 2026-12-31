#!/usr/bin/env node
// Script to translate new and changed texts by an agent and to review them
// on screenshots by another one. `check LANG` only reviews all texts
// of the language. It uses Claude Code, or Codex with `AGENT=codex`.
// See docs/development/translations.md.

import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout } from 'node:timers/promises'

import { LOCALES } from '../api/index.ts'
import {
  type Browser,
  launchChromium,
  type Page
} from '../landings/chromium.ts'
import { TRANSLATIONS } from '../landings/vite/pages.ts'
import {
  checkTranslations,
  parseMessages,
  printProblem,
  splitReleases,
  toBlock
} from './check-translations.ts'
import {
  nextProgress,
  printAboveProgress,
  setProgress,
  startProgress
} from './progress.ts'
import {
  findStories,
  getStoryViewport,
  inParallel,
  openStory,
  serve
} from './scan-stories.ts'

const ROOT = join(import.meta.dirname, '..')
const GUIDE = 'docs/development/translations.md'
const FIXES = 'FIX_FOR_TRANSLATE.md'
const AGENT = process.env.AGENT === 'codex' ? 'codex' : 'claude'
const PHONE = { height: 844, width: 390 }
const DESKTOP = { height: 800, width: 1280 }

interface Text {
  area: 'app' | 'docs' | 'landings' | 'releases'
  current: string
  english: string
  file: string
  id: string
}

interface Picture {
  file: string
  texts: Text[]
}

interface Server {
  close(): void
  url: string
}

function getName(locale: string): string {
  return new Intl.DisplayNames('en', { type: 'language' }).of(locale)!
}

function checkAgent(): void {
  if (spawnSync(AGENT, ['--version'], { stdio: 'ignore' }).error) {
    let other = AGENT === 'codex' ? 'claude' : 'codex'
    printAboveProgress(
      `Install ${AGENT} or run AGENT=${other} pnpm translate`,
      'error'
    )
    process.exit(1)
  }
}

function readAnswer(output: string[]): string {
  if (AGENT === 'codex') return output.join('\n')
  let last = output.findLast(i => i.includes('"type":"result"')) ?? '{}'
  return (JSON.parse(last) as { result?: string }).result ?? ''
}

function saveFixes(locale: string, answer: string): void {
  for (let i of answer.matchAll(/<fix-code>([\s\S]*?)<\/fix-code>/g)) {
    appendFileSync(
      join(ROOT, FIXES),
      `- ${locale}: ${i[1]!.trim().replaceAll('\n', '\n  ')}\n`
    )
  }
}

async function runAgent(
  locale: string,
  prompt: string,
  onOutput: (line: string) => Promise<void> | void = () => {},
  pictures: string[] = []
): Promise<void> {
  let agent = spawn(
    AGENT,
    AGENT === 'codex'
      ? ['exec', '--full-auto', ...pictures.flatMap(i => ['--image', i]), '-']
      : [
          '-p',
          '--output-format',
          'stream-json',
          '--verbose',
          '--permission-mode',
          'acceptEdits',
          '--allowedTools',
          'Read,Grep,Glob,Edit,Write'
        ],
    { cwd: ROOT }
  )
  let closed = once(agent, 'close') as Promise<[number | null]>
  let errors = ''
  agent.stderr.on('data', (data: Buffer) => {
    errors += data.toString()
  })
  let known = readFile(FIXES)
  agent.stdin.end(
    `${prompt}\n\n` +
      'Nobody can answer during this run, so do not ask questions or offer ' +
      'next steps: decide by yourself. Change only translations and the ' +
      'list of words. If a problem needs changes in code, layout, or English ' +
      'text, or you can not find a good solution, finish all other texts ' +
      'and describe every such problem in your last answer in this format:\n' +
      '<fix-code>File or picture, what is wrong, and how to fix it</fix-code>' +
      '\nUser will see only these blocks, not the rest of the answer.' +
      (known ? ` Do not repeat problems, which we already know:\n${known}` : '')
  )
  let output: string[] = []
  for await (let line of createInterface({ input: agent.stdout })) {
    output.push(line)
    await onOutput(line)
  }
  let [status] = await closed
  let answer = readAnswer(output)
  if (status !== 0) {
    printAboveProgress(errors + answer)
    printAboveProgress(
      'Agent failed. Run pnpm translate again to continue',
      'error'
    )
    process.exit(1)
  }
  saveFixes(locale, answer)
}

function isCommitted(file: string): boolean {
  return (
    spawnSync('git', ['cat-file', '-e', `HEAD:${file}`], {
      cwd: ROOT,
      stdio: 'ignore'
    }).status === 0
  )
}

function getStyle(locale: string): string {
  return `docs/development/translations.${locale}.md`
}

function writeStyle(locale: string): void {
  let style = getStyle(locale)
  if (!existsSync(join(ROOT, style))) {
    checkAgent()
    spawnSync(
      AGENT,
      [
        `We are adding ${getName(locale)} to Slow Reader. Do not translate ` +
          `the texts yet. Read ${GUIDE}, core/messages/*/en.ts, ` +
          'landings/root/root.html, landings/rss/rss.html, and docs/*.md. ' +
          `Then write the draft of ${style} with the sections, which ` +
          `${GUIDE} describes. Write it in ${getName(locale)}, but keep ` +
          '`## Style` and `## Words` titles in English. Ask me about style ' +
          'and words, where you see a few good options, with an example of each.'
      ],
      { cwd: ROOT, stdio: 'inherit' }
    )
  }
  printAboveProgress(
    `Edit and commit ${style}, then run pnpm translate again`,
    'warning'
  )
}

/**
 * Lists of languages and translated blocks, which builds need.
 */
function writeLists(): void {
  let gradle = join(ROOT, 'android/build.gradle.kts')
  writeFileSync(
    gradle,
    readFileSync(gradle, 'utf8').replace(
      /localeFilters \+= listOf\([^)]*\)/,
      `localeFilters += listOf(${LOCALES.map(i => `"${i}"`).join(', ')})`
    )
  )
  let project = join(ROOT, 'ios/SlowReader.xcodeproj/project.pbxproj')
  writeFileSync(
    project,
    readFileSync(project, 'utf8').replace(
      /(knownRegions = \(\n)[^)]*(\t+\);)/,
      (_, start: string, end: string) => {
        let regions = [...LOCALES, 'Base'].map(i => `\t\t\t\t${i},\n`)
        return start + regions.join('') + end
      }
    )
  )
  let messages = join(ROOT, 'core/messages')
  for (let locale of TRANSLATIONS) {
    let blocks = readdirSync(messages)
      .filter(i => existsSync(join(messages, i, `${locale}.jsonc`)))
      .map(
        i =>
          `export { default as ${toBlock(i)} } from './${i}/${locale}.jsonc'\n`
      )
    if (blocks.length > 0) {
      writeFileSync(join(messages, `${locale}.ts`), blocks.join(''))
    }
  }
}

function split<Item>(
  items: Item[],
  isFull: (batch: Item[]) => boolean
): Item[][] {
  let batches: Item[][] = [[]]
  for (let item of items) {
    if (isFull(batches.at(-1)!)) batches.push([])
    batches.at(-1)!.push(item)
  }
  return batches.filter(i => i.length > 0)
}

async function translate(locale: string): Promise<void> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    let problems = (await checkTranslations(locale)).map(i => printProblem(i))
    if (problems.length === 0) return
    printAboveProgress(
      `${getName(locale)}: translating ${problems.length} texts` +
        (attempt > 1 ? `, attempt ${attempt} of 3` : ''),
      'status'
    )
    startProgress(problems.length)
    for (let batch of split(problems, i => i.join('').length > 60_000)) {
      await runAgent(
        locale,
        `Translate texts of Slow Reader to ${getName(locale)} (${locale}). ` +
          `Read ${GUIDE} and ${getStyle(locale)} first. ` +
          'Our script found these missing, outdated, or broken texts. ' +
          'Fix all of them and only them. Do not run any commands.\n\n' +
          batch.join('\n\n'),
        async () => {
          // Agent can leave a broken JSON between edits
          let rest = await checkTranslations(locale).catch(() => undefined)
          if (rest) setProgress(Math.max(0, problems.length - rest.length))
        }
      )
      writeLists()
    }
    setProgress(problems.length)
  }
}

function readTexts(
  locale: string,
  read: (file: string) => string
): Map<string, Text> {
  let texts: Text[] = []
  for (let folder of readdirSync(join(ROOT, 'core/messages'))) {
    let file = `core/messages/${folder}/${locale}.jsonc`
    for (let [key, { current, old }] of parseMessages(read(file))) {
      let id = `${toBlock(folder)}.${key}`
      texts.push({ area: 'app', current, english: old, file, id })
    }
  }
  for (let name of ['layout', 'root', 'rss']) {
    let file = `landings/${name}/${name}.${locale}.json`
    let json = JSON.parse(read(file) || '{}') as Record<string, string>
    for (let [id, current] of Object.entries(json)) {
      texts.push({ area: 'landings', current, english: id, file, id })
    }
  }
  for (let name of readdirSync(join(ROOT, 'docs'))) {
    if (!/^[\w-]+\.md$/.test(name)) continue
    let id = `docs/${name}`
    let file = id.replace(/\.md$/, `.${locale}.md`)
    texts.push({ area: 'docs', current: read(file), english: id, file, id })
  }
  let file = `CHANGELOG.${locale}.md`
  for (let [id, current] of splitReleases(read(file))) {
    let english = 'CHANGELOG.md'
    texts.push({ area: 'releases', current, english, file, id })
  }
  return new Map(texts.map(i => [`${i.file} ${i.id}`, i]))
}

function readFile(file: string): string {
  let path = join(ROOT, file)
  return existsSync(path) ? readFileSync(path, 'utf8') : ''
}

function readCommitted(file: string): string {
  if (!isCommitted(file)) return ''
  return execFileSync('git', ['show', `HEAD:${file}`], {
    cwd: ROOT,
    encoding: 'utf8'
  })
}

function findChanged(before: Map<string, Text>, locale: string): Text[] {
  return [...readTexts(locale, readFile)]
    .filter(([key, i]) => i.current && i.current !== before.get(key)?.current)
    .map(([, text]) => text)
}

async function startStorybook(): Promise<Server> {
  async function isReady(url: string): Promise<boolean> {
    let response = await fetch(`${url}/index.json`).catch(() => undefined)
    return response?.ok ?? false
  }
  let opened = 'http://localhost:2555'
  if (await isReady(opened)) return { close() {}, url: opened }

  let url = 'http://localhost:2561'
  let storybook = spawn(
    'pnpm',
    ['-F', 'web', 'exec', 'storybook', 'dev', '--ci', '--port', '2561'],
    { cwd: ROOT, detached: true, stdio: 'ignore' }
  )
  while (!(await isReady(url))) {
    if (storybook.exitCode !== null) throw new Error('Storybook did not start')
    await setTimeout(500)
  }
  return {
    close() {
      // pnpm does not stop Storybook with itself
      process.kill(-storybook.pid!)
    },
    url
  }
}

async function savePair(
  browser: Browser,
  file: string,
  english: Buffer,
  translated: Buffer,
  sideBySide: boolean
): Promise<void> {
  let page = await browser.newPage({ viewport: { height: 100, width: 100 } })
  let images = [english, translated].map(
    i => `<img src="data:image/png;base64,${i.toString('base64')}">`
  )
  await page.setContent(
    '<style>body { display: inline-flex; gap: 16px; margin: 0; ' +
      `align-items: start; background: oklch(0.6 0.2 300); ` +
      `flex-direction: ${sideBySide ? 'row' : 'column'} }</style>` +
      images.join('')
  )
  await page.locator('body').screenshot({ path: file })
  await page.close()
}

async function saveStory(
  page: Page,
  url: string,
  id: string,
  locale: string,
  dir: string
): Promise<string[]> {
  await openStory(page, url, id, { locale: 'en' })
  let own = await getStoryViewport(page)
  let files: string[] = []
  for (let size of own ? [own] : [PHONE, DESKTOP]) {
    await page.setViewportSize(size)
    await openStory(page, url, id, { locale: 'en' })
    let english = await page.screenshot({ fullPage: true })
    await openStory(page, url, id, { locale })
    let translated = await page.screenshot({ fullPage: true })
    let file = join(dir, `${id}-${size.width}.png`)
    let browser = page.context().browser()!
    await savePair(browser, file, english, translated, size.width < 700)
    files.push(file)
  }
  return files
}

async function openLanding(page: Page, url: string): Promise<number> {
  await page.goto(url)
  return page.evaluate(async () => {
    for (let image of document.images) image.loading = 'eager'
    await Promise.all([...document.images].map(i => i.decode().catch(() => {})))
    await document.fonts.ready
    return document.documentElement.scrollHeight
  })
}

async function saveLanding(
  page: Page,
  url: string,
  path: string,
  locale: string,
  dir: string
): Promise<string[]> {
  let part = 1600
  let files: string[] = []
  for (let { height, width } of [PHONE, DESKTOP]) {
    await page.setViewportSize({ height, width })
    let shots: Buffer[][] = []
    for (let i of [path, `/${locale}${path === '/' ? '' : path}`]) {
      let total = await openLanding(page, url + i)
      let parts: Buffer[] = []
      for (let y = 0; y < total; y += part) {
        let clip = { height: Math.min(part, total - y), width, x: 0, y }
        parts.push(await page.screenshot({ clip, fullPage: true }))
      }
      shots.push(parts)
    }
    let [english, translated] = shots
    let name = path === '/' ? 'root' : path.slice(1).replaceAll('/', '-')
    for (let [index, image] of translated!.entries()) {
      let file = join(dir, `${name}-${width}-${index + 1}.png`)
      let browser = page.context().browser()!
      let same = english![Math.min(index, english!.length - 1)]!
      await savePair(browser, file, same, image, width < 700)
      files.push(file)
    }
  }
  return files
}

async function takePictures(locale: string, texts: Text[]): Promise<Picture[]> {
  let dir = join(ROOT, '.translations', locale)
  mkdirSync(dir, { recursive: true })

  let pictures: Picture[] = []
  let browser = await launchChromium()
  try {
    let messages = new Map(
      texts.filter(i => i.area === 'app').map(i => [i.id, i])
    )
    if (messages.size > 0) {
      printAboveProgress('Starting Storybook', 'status')
      let storybook = await startStorybook()
      try {
        let stories = await findStories(browser, storybook.url, [
          ...messages.keys()
        ])
        printAboveProgress(
          `Taking screenshots of ${stories.size} stories`,
          'status'
        )
        startProgress(stories.size)
        await inParallel(browser, [...stories], async (page, [id, shown]) => {
          let files = await saveStory(page, storybook.url, id, locale, dir)
          let visible = shown.map(i => messages.get(i)!)
          pictures.push(...files.map(file => ({ file, texts: visible })))
          nextProgress()
        })
      } finally {
        storybook.close()
      }
    }

    let pages = new Map<string, Text[]>()
    for (let text of texts) {
      let paths: string[] = []
      if (text.area === 'docs') {
        paths = [`/${text.id.replace('.md', '')}`]
      } else if (text.area === 'landings') {
        if (!text.file.includes('/rss.')) paths.push('/')
        if (!text.file.includes('/root.')) paths.push('/rss')
      }
      for (let i of paths) pages.set(i, [...(pages.get(i) ?? []), text])
    }
    if (pages.size > 0) {
      printAboveProgress(`Taking screenshots of ${pages.size} pages`, 'status')
      let dist = mkdtempSync(join(tmpdir(), 'slowreader-landings-'))
      execFileSync(
        'pnpm',
        ['-F', 'landings', 'exec', 'vite', 'build', '--bypass-lock'].concat(
          '--emptyOutDir',
          '--logLevel',
          'error',
          '--outDir',
          dist
        ),
        { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] }
      )
      let server = await serve(dist)
      startProgress(pages.size)
      try {
        await inParallel(browser, [...pages], async (page, [path, shown]) => {
          let files = await saveLanding(page, server.url, path, locale, dir)
          pictures.push(...files.map(file => ({ file, texts: shown })))
          nextProgress()
        })
      } finally {
        server.close()
        rmSync(dist, { force: true, recursive: true })
      }
    }
  } finally {
    await browser.close()
  }
  return pictures.toSorted((a, b) => a.file.localeCompare(b.file))
}

function printText(text: Text): string {
  if (text.area === 'docs' || text.area === 'releases') {
    return `- ${text.file}: ${text.id}`
  }
  return `- ${text.file}: ${text.english} → ${text.current}`
}

async function review(
  locale: string,
  texts: Text[],
  pictures: Picture[]
): Promise<void> {
  let intro =
    `Review ${getName(locale)} (${locale}) translation of Slow Reader. ` +
    `Another agent wrote it. Read ${GUIDE} and ${getStyle(locale)} first. ` +
    'Look for cut text, broken layout, wrong meaning in this place, ' +
    'and words which differ from the list. Fix mistakes right in the files, ' +
    'but do not change good texts. Do not run any commands.\n\n'
  let done = 0
  if (pictures.length > 0) {
    printAboveProgress(
      `${getName(locale)}: reviewing ${pictures.length} pictures`,
      'status'
    )
    startProgress(pictures.length)
  }
  for (let batch of split(pictures, i => i.length >= 25)) {
    let files = batch.map(i => relative(ROOT, i.file))
    let groups = [...Map.groupBy(batch, i => i.texts)].map(
      ([shown, same]) =>
        `${same.map(i => relative(ROOT, i.file)).join('\n')}\n` +
        shown.map(printText).join('\n')
    )
    let opened = new Set<string>()
    await runAgent(
      locale,
      intro +
        'Open every picture. English and the translation are side by side ' +
        'or one above another. After pictures of the same page there are ' +
        'texts to find and check on them:\n\n' +
        groups.join('\n\n'),
      line => {
        for (let i of files) if (line.includes(i)) opened.add(i)
        // Agent still thinks after opening the last picture
        setProgress(done + Math.min(opened.size, files.length - 1))
      },
      files
    )
    done += files.length
    setProgress(done)
  }
  let seen = new Set(pictures.flatMap(i => i.texts))
  let hidden = texts.filter(i => !seen.has(i))
  if (hidden.length > 0) {
    printAboveProgress(
      `${getName(locale)}: reviewing ${hidden.length} texts without pictures`,
      'status'
    )
    await runAgent(
      locale,
      intro +
        'These texts have no picture. Find in the code, where we use them:\n' +
        hidden.map(printText).join('\n')
    )
  }
}

async function reviewUntilStable(
  locale: string,
  texts: Text[],
  afterReview: () => Promise<void> | void = () => {}
): Promise<void> {
  rmSync(join(ROOT, '.translations', locale), { force: true, recursive: true })
  let changed = texts
  for (let round = 1; round <= 3 && changed.length > 0; round++) {
    let before = readTexts(locale, readFile)
    await review(locale, changed, await takePictures(locale, changed))
    await afterReview()
    changed = findChanged(before, locale)
  }

  for (let problem of await checkTranslations(locale)) {
    printAboveProgress(printProblem(problem, 200), 'error')
  }
  if (changed.length > 0) {
    printAboveProgress(
      'Nobody reviewed the last fixes of these texts:\n' +
        changed.map(printText).join('\n'),
      'warning'
    )
  }
  printAboveProgress(
    `Look at .translations/${locale}/ and git diff, then commit`,
    'warning'
  )
}

async function translateNew(locale: string): Promise<void> {
  if (!isCommitted(getStyle(locale))) {
    writeStyle(locale)
    return
  }
  let problems = await checkTranslations(locale)
  if (problems.length === 0) {
    printAboveProgress(`${getName(locale)} is up to date`, 'status')
    return
  }
  checkAgent()
  for (let problem of problems) {
    printAboveProgress(printProblem(problem, 200), 'status')
  }
  await translate(locale)
  await reviewUntilStable(
    locale,
    findChanged(readTexts(locale, readCommitted), locale),
    () => translate(locale)
  )
}

let [command, checked = ''] = process.argv.slice(2)
if (!command) {
  for (let locale of TRANSLATIONS) await translateNew(locale)
} else if (command === 'check' && TRANSLATIONS.some(i => i === checked)) {
  checkAgent()
  await reviewUntilStable(checked, findChanged(new Map(), checked))
} else {
  printAboveProgress(
    'Usage:\n' +
      '  pnpm translate\n' +
      TRANSLATIONS.map(i => `  pnpm translate check ${i}`).join('\n'),
    'error'
  )
  process.exit(1)
}
if (existsSync(join(ROOT, FIXES))) {
  printAboveProgress(`Fix problems from ${FIXES} and delete it`, 'warning')
}
