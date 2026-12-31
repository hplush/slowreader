// Finds stories, which show the message. translate.ts takes screenshots
// of them, and check-message-stories.ts finds messages without a story.

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'

import {
  type Browser,
  launchChromium,
  type Page
} from '../landings/chromium.ts'
import { nextProgress, printAboveProgress, startProgress } from './progress.ts'

const ROOT = join(import.meta.dirname, '..')
const CACHE = join(ROOT, '.translations', 'stories.json')
const DESKTOP = { height: 720, width: 1280 }

const TYPES: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm'
}

export interface Shown {
  /**
   * Only for screen readers, in the page title, or in a closed select.
   */
  hidden: string[]
  visible: string[]
}

interface Cache {
  messages: Record<string, Shown>
  stories: string
}

type StorybookWindow = {
  __STORYBOOK_PREVIEW__?: {
    currentRender?: {
      phase?: string
      story: {
        parameters: {
          viewport: {
            options: Record<
              string,
              { styles: { height: string; width: string } }
            >
          }
        }
        storyGlobals: { viewport?: { value: string } }
      }
    }
  }
  markedMessages: string[]
} & Window

export interface StaticServer {
  close(): void
  url: string
}

export async function serve(dir: string): Promise<StaticServer> {
  let server = createServer((req, res) => {
    let path = decodeURIComponent(
      new URL(req.url!, 'http://localhost').pathname
    )
    let file = [path, `${path}/index.html`]
      .map(i => join(dir, i))
      .find(i => i.startsWith(dir) && extname(i) && existsSync(i))
    if (!file) {
      res.writeHead(404).end()
      return
    }
    res.setHeader('Content-Type', TYPES[extname(file)] ?? '')
    res.end(readFileSync(file))
  })
  await new Promise<void>(resolve => {
    server.listen(0, '127.0.0.1', resolve)
  })
  return {
    close() {
      server.closeAllConnections()
      server.close()
    },
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  }
}

export async function openStory(
  page: Page,
  url: string,
  id: string,
  globals: Record<string, string>
): Promise<void> {
  let list = Object.entries(globals).map(([key, value]) => `${key}:${value}`)
  await page.goto(
    `${url}/iframe.html?viewMode=story&id=${id}&globals=${list.join(';')}`
  )
  await page.waitForFunction(() => {
    let { __STORYBOOK_PREVIEW__: preview } =
      window as unknown as StorybookWindow
    return /finished|errored|aborted/.test(preview?.currentRender?.phase ?? '')
  })
}

/**
 * Size from `viewport` of the opened story.
 */
export function getStoryViewport(
  page: Page
): Promise<{ height: number; width: number } | undefined> {
  return page.evaluate(() => {
    let { __STORYBOOK_PREVIEW__: preview } =
      window as unknown as StorybookWindow
    let { story } = preview!.currentRender!
    let name = story.storyGlobals.viewport?.value
    let styles = name && story.parameters.viewport.options[name]?.styles
    return styles
      ? { height: parseInt(styles.height), width: parseInt(styles.width) }
      : undefined
  })
}

function readMarks(): Shown {
  let mark = /\u{E0001}([\u{E0030}-\u{E0039}]+)\u{E007F}/gu
  let names = (window as unknown as StorybookWindow).markedMessages
  function find(text: string): string[] {
    return Array.from(text.matchAll(mark), i => {
      let digits = Array.from(i[1]!, char => char.codePointAt(0)! - 0xe0030)
      return names[Number(digits.join(''))]!
    })
  }
  function isVisible(element: Element): boolean {
    if (element.closest('option')) return false
    if (!element.checkVisibility({ visibilityProperty: true })) return false
    // Text only for screen readers is cut to a single pixel
    for (let i: Element | null = element; i; i = i.parentElement) {
      let { height, width } = i.getBoundingClientRect()
      if (getComputedStyle(i).overflow !== 'visible' && height * width <= 1) {
        return false
      }
    }
    return true
  }
  let visible = new Set<string>()
  let walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    let marks = find(walker.currentNode.textContent!)
    if (marks.length > 0 && isVisible(walker.currentNode.parentElement!)) {
      for (let i of marks) visible.add(i)
    }
  }
  let all = new Set(find(document.documentElement.outerHTML))
  for (let field of document.querySelectorAll<
    HTMLInputElement | HTMLTextAreaElement
  >('input, textarea')) {
    for (let i of find(field.value || field.placeholder)) {
      all.add(i)
      if (isVisible(field)) visible.add(i)
    }
  }
  return {
    hidden: [...all].filter(i => !visible.has(i)),
    visible: [...visible]
  }
}

export async function inParallel<Item>(
  browser: Browser,
  items: Item[],
  run: (page: Page, item: Item) => Promise<void>
): Promise<void> {
  let queue = items.values()
  await Promise.all(
    Array.from({ length: Math.min(4, items.length) }, async () => {
      let page = await browser.newPage({ reducedMotion: 'reduce' })
      for (let item of queue) await run(page, item)
      await page.close()
    })
  )
}

async function openInOwnSize(
  page: Page,
  url: string,
  id: string
): Promise<void> {
  await openStory(page, url, id, { marks: 'on' })
  let size = (await getStoryViewport(page)) ?? DESKTOP
  let { height, width } = page.viewportSize()!
  if (size.height === height && size.width === width) return
  await page.setViewportSize(size)
  // play() must run in this size too
  await openStory(page, url, id, { marks: 'on' })
}

async function readStories(
  browser: Browser,
  url: string,
  ids: string[]
): Promise<Map<string, Shown>> {
  let result = new Map<string, Shown>()
  await inParallel(browser, ids, async (page, id) => {
    await openInOwnSize(page, url, id)
    result.set(id, await page.evaluate(readMarks))
    nextProgress()
  })
  return result
}

/**
 * Build Storybook and find, which stories show every message.
 */
export async function scanStories(): Promise<Record<string, Shown>> {
  let dir = mkdtempSync(join(tmpdir(), 'slowreader-storybook-'))
  let server: StaticServer | undefined
  let browser: Browser | undefined
  try {
    printAboveProgress('Building Storybook', 'status')
    execFileSync(
      'pnpm',
      ['-F', 'web', 'exec', 'storybook', 'build', '--quiet', '-o', dir],
      {
        cwd: ROOT,
        env: { ...process.env, NODE_ENV: 'test' },
        stdio: ['ignore', 'ignore', 'inherit']
      }
    )
    let { entries } = JSON.parse(
      readFileSync(join(dir, 'index.json'), 'utf8')
    ) as { entries: Record<string, { id: string; type: string }> }
    let ids = Object.values(entries)
      .filter(i => i.type === 'story')
      .map(i => i.id)
    server = await serve(dir)
    browser = await launchChromium()
    printAboveProgress(
      `Looking for messages in ${ids.length} stories`,
      'status'
    )
    startProgress(ids.length)
    let messages: Record<string, Shown> = {}
    for (let [id, shown] of await readStories(browser, server.url, ids)) {
      for (let type of ['hidden', 'visible'] as const) {
        for (let message of shown[type]) {
          messages[message] ??= { hidden: [], visible: [] }
          messages[message][type].push(id)
        }
      }
    }
    return messages
  } finally {
    await browser?.close()
    server?.close()
    rmSync(dir, { force: true, recursive: true })
  }
}

function hashStories(): string {
  let hash = createHash('sha256')
  let files = globSync('web/stories/**/*.{svelte,ts}', { cwd: ROOT }).toSorted()
  for (let file of files) {
    hash.update(file).update(readFileSync(join(ROOT, file)))
  }
  return hash.digest('hex')
}

/**
 * The smallest number of stories, which show all messages.
 */
function pickStories(
  messages: string[],
  cache: Record<string, Shown>
): Map<string, string[]> {
  let stories = new Map<string, string[]>()
  let rest = messages.filter(i => cache[i]?.visible.length)
  while (rest.length > 0) {
    let shown = new Map<string, string[]>()
    for (let message of rest) {
      for (let id of cache[message]!.visible) {
        shown.set(id, [...(shown.get(id) ?? []), message])
      }
    }
    let [id, found] = [...shown].reduce((a, b) => {
      return b[1].length > a[1].length ? b : a
    })
    stories.set(id, found)
    rest = rest.filter(i => !found.includes(i))
  }
  return stories
}

/**
 * Stories with visible messages from the list. It opens only stories
 * from the cache and scans all of them only if the cache is outdated.
 */
export async function findStories(
  browser: Browser,
  url: string,
  messages: string[]
): Promise<Map<string, string[]>> {
  let cache: Cache = existsSync(CACHE)
    ? (JSON.parse(readFileSync(CACHE, 'utf8')) as Cache)
    : { messages: {}, stories: '' }
  let hash = hashStories()
  let picked = pickStories(messages, cache.messages)
  printAboveProgress(`Checking messages in ${picked.size} stories`, 'status')
  startProgress(picked.size)
  let current = await readStories(browser, url, [...picked.keys()])
  let outdated =
    [...picked].some(([id, shown]) =>
      shown.some(i => !current.get(id)!.visible.includes(i))
    ) ||
    (cache.stories !== hash &&
      messages.some(i => !cache.messages[i]?.visible.length))
  if (!outdated) return picked

  cache = { messages: await scanStories(), stories: hash }
  mkdirSync(join(ROOT, '.translations'), { recursive: true })
  writeFileSync(CACHE, JSON.stringify(cache))
  return pickStories(messages, cache.messages)
}
