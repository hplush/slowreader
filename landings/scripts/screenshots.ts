// Script to make screenshots of the web client with the demo database
// and of its source code for the landing pages.

import { existsSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { styleText } from 'node:util'
import type { Locator, Page } from 'playwright'
import sharp, { type Sharp } from 'sharp'
import { createServer } from 'vite'

import { launchChromium } from '../chromium.ts'
import { TRANSLATIONS } from '../vite/pages.ts'

const WEB = join(import.meta.dirname, '..', '..', 'web')
const SCREENSHOTS = join(import.meta.dirname, '..', 'screenshots')
const CLIENT = join(WEB, '..', 'core', 'client.ts')
const CORE_URL = `/@fs${join(WEB, '..', 'core', 'index.ts')}`
const MONO_FONT = join(
  WEB,
  'node_modules',
  '@fontsource-variable',
  'noto-sans-mono',
  'files',
  'noto-sans-mono-latin-wght-normal.woff2'
)

// Code is escaped for HTML before, so the arrow function is `=&gt;` here
const CODE_TOKENS =
  /(?<comment>\/\/.*|\/\*.*?\*\/)|(?<string>'[^']*'|`[^`]*`)|(?<keyword>\b(?:async|await|catch|const|else|export|for|function|if|import|let|new|of|return|throw|try|void)\b|=&gt;|[!=]==)|(?<constant>\b(?:true|false|null|undefined|\d+|[A-Z][A-Z_\d]+)\b)|(?<entity>\b\w+(?=\())/g

const RECORDED = { height: 400, width: 640, x: 0, y: 0 }

const DEVICES = {
  laptop: { deviceScaleFactor: 2, viewport: { height: 860, width: 1290 } },
  phone: {
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    viewport: { height: 915, width: 412 }
  }
}

const SWIPED_FEEDS: { en: string } & Partial<Record<string, string>> = {
  en: 'Atlas Obscura',
  ru: 'Arzamas'
}

interface Reposts {
  dislike: string
  like: string
}

// Real feeds can have no reposts without photos
const FAKE_REPOSTS: { en: Reposts } & Partial<Record<string, Reposts>> = {
  en: {
    dislike: 'Giveaway! Repost and follow us to win a new phone. Only today!',
    like: 'Small tip: read one long article before you open any feed.'
  },
  ru: {
    dislike:
      'Розыгрыш! Сделайте репост и подпишитесь, чтобы выиграть телефон. ' +
      'Только сегодня!',
    like: 'Маленький совет: сначала прочитайте одну длинную статью, потом ленту.'
  }
}

interface Frame {
  image: Buffer
  time: number
}

interface Recording {
  end: number
  frames: Frame[]
}

interface Screenshot {
  /**
   * CSS selector to crop the UI.
   */
  area?: string
  colorScheme?: 'dark' | 'light'
  device: keyof typeof DEVICES
  height?: number
  path: string
  textSize?: number
  width?: number
  withoutNavbar?: boolean
  prepare?: (page: Page, locale: string) => Promise<void>
  record?: (page: Page) => Promise<Recording>
}

async function getMessages(
  page: Page,
  name: string
): Promise<Record<string, string>> {
  return page.evaluate(
    async ([core, store]) => {
      let stores = (await import(core!)) as Record<
        string,
        { get(): Record<string, string> }
      >
      return Object.fromEntries(
        Object.entries(stores[store!]!.get()).filter(
          ([, value]) => typeof value === 'string'
        )
      )
    },
    [CORE_URL, name]
  )
}

async function waitForPage(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(
    () => !document.querySelector('progress, [role="progressbar"]')
  )
  // Lazy images outside of the screen never load
  await page.waitForFunction(() =>
    [...document.images].every(image => {
      let { bottom, height, left, right, top } = image.getBoundingClientRect()
      return (
        image.complete ||
        height === 0 ||
        bottom < 0 ||
        right < 0 ||
        top > innerHeight ||
        left > innerWidth
      )
    })
  )
  await page.evaluate(() => document.fonts.ready)
}

async function holdLikeSwipe(page: Page, locale: string): Promise<void> {
  await page
    .locator('a[href^="/slow/"]', {
      hasText: SWIPED_FEEDS[locale] ?? SWIPED_FEEDS.en
    })
    .click()
  await waitForPage(page)
  let { height, width } = page.viewportSize()!
  let cdp = await page.context().newCDPSession(page)
  let x = width / 2 - 120
  let y = height / 2
  await cdp.send('Input.dispatchTouchEvent', {
    touchPoints: [{ x, y }],
    type: 'touchStart'
  })
  for (let i = 1; i <= 30; i++) {
    await cdp.send('Input.dispatchTouchEvent', {
      touchPoints: [{ x: x + i * 4, y }],
      type: 'touchMove'
    })
    await page.waitForTimeout(16)
  }
}

async function showFeed(page: Page, feed: Locator): Promise<void> {
  let previous = await page.locator('.page').innerText()
  await feed.click()
  await page.waitForFunction(
    text => document.querySelector<HTMLElement>('.page')!.innerText !== text,
    previous
  )
  await waitForPage(page)
}

async function switchFeeds(page: Page): Promise<Recording> {
  let links = await page.locator('.navbar a.navbar-item[href^="/slow/"]').all()
  let feeds = links.slice(0, 7)
  for (let feed of feeds) {
    await showFeed(page, feed)
    // Browser of the script keeps an image only while the page uses it,
    // and the animation must show the app, not the speed of other servers
    await page.evaluate(() => {
      let memory = window as unknown as { images?: HTMLImageElement[] }
      memory.images = [...(memory.images ?? []), ...document.images]
    })
  }
  await showFeed(page, feeds[0]!)
  let targets = await Promise.all(
    feeds.map(async (feed, index) => {
      let box = (await feed.boundingBox())!
      // A hand never stops at the same place of every menu item
      return {
        x: box.x + box.width * 0.72 + (index % 2) * 10,
        y: box.y + box.height / 2 + (index % 3) * 2
      }
    })
  )
  await page.evaluate(() => {
    let cursor = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    cursor.setAttribute('viewBox', '-1.5 -1.5 16 23')
    cursor.style.cssText =
      'position: fixed; inset: 0 auto auto 0; z-index: 1000; width: 14px; ' +
      'height: 20px; pointer-events: none; transform-origin: 0 0'
    let arrow = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    arrow.setAttribute('d', 'M0 0v17l4.5-4 3 7 2.5-1-3-7h6z')
    arrow.setAttribute('stroke', 'white')
    arrow.setAttribute('stroke-linejoin', 'round')
    arrow.setAttribute('stroke-width', '1.5')
    cursor.append(arrow)
    document.body.append(cursor)
    document.addEventListener('mousemove', event => {
      cursor.style.translate = `${event.clientX}px ${event.clientY}px`
    })
    document.addEventListener('mousedown', () => {
      cursor.style.scale = '0.8'
    })
    document.addEventListener('mouseup', () => {
      cursor.style.scale = '1'
    })
  })
  await page.mouse.move(targets[0]!.x, targets[0]!.y)
  await page.evaluate(
    () =>
      new Promise(painted => {
        requestAnimationFrame(() => requestAnimationFrame(painted))
      })
  )
  let frames: Frame[] = []
  // Screenshot in a loop takes CPU from the page on CI and slows it down
  let cdp = await page.context().newCDPSession(page)
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    void cdp.send('Page.screencastFrameAck', { sessionId })
    frames.push({
      image: Buffer.from(data, 'base64'),
      time: Math.round(metadata.timestamp! * 1000)
    })
  })
  await cdp.send('Page.startScreencast', {
    everyNthFrame: 1,
    format: 'jpeg',
    quality: 95
  })
  while (frames.length === 0) await page.waitForTimeout(16)
  for (let [index, from] of targets.entries()) {
    // After the last feed cursor opens the first one to loop the animation
    let to = targets[(index + 1) % targets.length]!
    let opened = Date.now()
    while (Date.now() < opened + 154) {
      // Mouse in a hand slows down at both ends and never goes straight
      let part = Math.min(1, Math.max(0, (Date.now() - opened - 31) / 123))
      let eased = part * part * (3 - 2 * part)
      await page.mouse.move(
        from.x + (to.x - from.x) * eased + Math.sin(Math.PI * part) * 8,
        from.y + (to.y - from.y) * eased
      )
      await page.waitForTimeout(16)
    }
    await page.mouse.move(to.x, to.y)
    await page.mouse.down()
    await page.waitForTimeout(16)
    await page.mouse.up()
  }
  await cdp.send('Page.stopScreencast')
  let end = Date.now()
  let scale = DEVICES.laptop.deviceScaleFactor
  for (let frame of frames) {
    frame.image = await sharp(frame.image)
      .extract({
        height: RECORDED.height * scale,
        left: RECORDED.x * scale,
        top: RECORDED.y * scale,
        width: RECORDED.width * scale
      })
      .png()
      .toBuffer()
  }
  return { end, frames }
}

async function cropSettingsPage(page: Page): Promise<void> {
  await page.addStyleTag({
    content:
      '.navbar { display: none } ' +
      '.page { min-height: auto !important; padding-block: 0 2rem !important; ' +
      'padding-inline: calc(var(--page-padding) + 0.5rem) !important } ' +
      '.page_center { margin-top: 0.5rem !important }'
  })
}

async function showOnlyFontSettings(page: Page): Promise<void> {
  await cropSettingsPage(page)
  await page.addStyleTag({
    content: '.page_center { margin-top: 1.25rem !important }'
  })
  let { applicationGroup } = await getMessages(page, 'interfaceMessages')
  await page
    .locator('.title', { hasText: applicationGroup })
    .locator('..')
    .evaluate((group: HTMLElement) => {
      group.style.display = 'none'
    })
}

async function cropSuggestionsPage(page: Page): Promise<void> {
  await page.addStyleTag({
    content:
      '.navbar { display: none } ' +
      '.page { min-height: auto !important; ' +
      'padding-block: 1.25rem 1.5rem !important }'
  })
}

async function checkRepostFilter(page: Page, locale: string): Promise<void> {
  await page.addStyleTag({
    content:
      '.popup_body { height: auto !important; ' +
      'padding-bottom: var(--page-padding) !important } ' +
      '.popup_content { min-height: auto !important }'
  })
  await page.evaluate(
    async ([core, reposts]) => {
      let { addPost, loadFeeds, setPostReaction } = (await import(core)) as {
        addPost(post: Record<string, unknown>): Promise<string>
        loadFeeds(): Promise<{ id: string }[]>
        setPostReaction(
          post: { feedId: string; id: string },
          type: 'dislike' | 'like'
        ): Promise<void>
      }
      let feedId = (await loadFeeds())[0]!.id
      let now = Math.floor(Date.now() / 1000)
      for (let type of ['like', 'dislike'] as const) {
        let id = await addPost({
          feedId,
          intro: reposts[type],
          originId: `screenshot-${type}`,
          publishedAt: now,
          read: 0,
          reading: 'fast',
          repostedBy: { name: 'Slow Reader' },
          sortedAt: now
        })
        await setPostReaction({ feedId, id }, type)
      }
    },
    [CORE_URL, FAKE_REPOSTS[locale] ?? FAKE_REPOSTS.en] as const
  )
  let { add } = await getMessages(page, 'filtersMessages')
  let { fast } = await getMessages(page, 'commonMessages')
  await page.getByText(add!).click()
  await page.locator('textarea').fill('is:repost and not has:photo')
  await page.locator('.popup label', { hasText: fast }).click()
  // Debounced check has no progress bar for waitForPage()
  await page.locator('.filter-popup_check > *').first().waitFor()
}

async function openMastodonAccount(page: Page): Promise<void> {
  // Account popup updates the name and avatar from the service,
  // so the shot would depend on its answer to the fake token
  await page.route(
    url => url.hostname !== 'localhost',
    route => route.abort()
  )
  await page.evaluate(async core => {
    let { addAccount, deviceSessions, hasTelegram } = (await import(core)) as {
      addAccount(fields: Record<string, unknown>): Promise<string>
      deviceSessions: {
        set(sessions: Record<string, { device: string; service: string }>): void
      }
      hasTelegram: { set(value: boolean): void }
    }
    let credentials = {
      accessToken: 'token',
      clientId: 'client',
      tokenUrl: 'https://mastodon.social/oauth/token'
    }
    await addAccount({
      credentials,
      handle: '@sitnik_en@mastodon.social',
      server: 'https://mastodon.social',
      service: 'mastodon',
      title: 'Andrey Sitnik',
      url: 'https://mastodon.social/@sitnik_en'
    })
    await addAccount({
      credentials,
      handle: '@en.sitnik.es',
      server: 'https://bsky.social',
      service: 'bluesky',
      title: 'Andrey Sitnik',
      url: 'https://bsky.app/profile/en.sitnik.es'
    })
    let telegram = await addAccount({
      handle: '@sitnik',
      server: 'https://t.me',
      service: 'telegram',
      title: 'Andrey Sitnik',
      url: 'https://t.me/sitnik'
    })
    // Without a device session the list asks to sign in to Telegram again
    deviceSessions.set({
      [telegram]: { device: 'device', service: 'telegram' }
    })
    // Add Telegram button is hidden without Slow Reader server
    hasTelegram.set(true)
  }, CORE_URL)
  await page.locator('a', { hasText: '@sitnik_en@mastodon.social' }).click()
}

async function enableCoach(page: Page): Promise<void> {
  await cropSettingsPage(page)
  await page.evaluate(async core => {
    let { getTables } = (await import(core)) as {
      getTables(): {
        usages: { create(row: Record<string, unknown>): Promise<void> }
      }
    }
    let hour = 3_600_000
    let sessions = [
      ['slow', 20, 40],
      ['fast', 14, 10],
      ['slow', 9, 25],
      ['fast', 4, 8],
      ['slow', 2, 30]
    ] as const
    for (let [type, ago, minutes] of sessions) {
      let from = Date.now() - ago * hour
      await getTables().usages.create({
        from,
        id: String(from),
        to: from + minutes * 60_000,
        type
      })
    }
  }, CORE_URL)
  let { nightLock, showBalance } = await getMessages(page, 'coachMessages')
  await page.locator('label', { hasText: showBalance }).click()
  await page.locator('label', { hasText: nightLock }).click()
}

async function write(name: string, webp: Sharp): Promise<void> {
  let { size } = await webp.toFile(join(SCREENSHOTS, `${name}.webp`))
  process.stderr.write(
    `${name}.webp ${styleText('green', `${Math.round(size / 1024)} KB`)}\n`
  )
}

async function save(name: string, image: Buffer): Promise<void> {
  await write(name, sharp(image).webp({ effort: 6, lossless: true }))
}

async function saveAnimation(
  name: string,
  { end, frames }: Recording
): Promise<void> {
  // Chromium encodes frames in parallel and can send them in the wrong order
  let sorted = frames.toSorted((a, b) => a.time - b.time)
  let changes = sorted.filter(
    (frame, index) => !sorted[index - 1]?.image.equals(frame.image)
  )
  let delay = changes.map(
    (frame, index) => (changes[index + 1]?.time ?? end) - frame.time
  )
  // sharp cuts the list in its own error
  if (delay.some(ms => ms < 0 || ms > 65535)) {
    throw new Error(`Wrong frame delays in ${name}: ${delay.join(', ')}`)
  }
  let animation = sharp(
    changes.map(frame => frame.image),
    { join: { animated: true } }
  )
  await write(name, animation.webp({ delay, effort: 6, loop: 0, quality: 50 }))
}

function highlight(line: string): string {
  return line
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replace(CODE_TOKENS, (...args) => {
      let groups = args.at(-1) as Record<string, string | undefined>
      let type = Object.keys(groups).find(i => groups[i] !== undefined)!
      return `<span class="${type}">${args[0]}</span>`
    })
}

async function renderEncryptionCode(): Promise<string> {
  let lines = (await readFile(CLIENT, 'utf8')).split('\n')
  let call = lines.findIndex(line => line.includes('encryptActions('))
  if (call === -1) {
    throw new Error('No encryptActions() call in core/client.ts')
  }
  let start = call
  while (lines[start - 1]!.trim().startsWith('//')) start--
  let end = call
  for (let depth = 0; ; end++) {
    depth += lines[end]!.split('(').length - lines[end]!.split(')').length
    if (depth <= 0) break
  }
  let indent = lines[start]!.search(/\S/)
  let font = await readFile(MONO_FONT, 'base64')
  return (
    '<style>' +
    '@font-face { font-family: Mono; font-weight: 100 900; ' +
    `src: url(data:font/woff2;base64,${font}) } ` +
    'body { margin: 0 } ' +
    '.code { width: 620px; font: 12px/20px Mono; white-space: pre; ' +
    'color: oklch(0.254 0.011 254); background: oklch(1 0 0) } ' +
    '.file { padding: 8px 16px; margin-bottom: 8px; font-weight: 600; ' +
    'background: oklch(0.978 0.003 247.9); ' +
    'border-bottom: 1px solid oklch(0.881 0.013 244.3) } ' +
    '.is-selected { background: oklch(0.972 0.066 101) } ' +
    '.number { display: inline-block; width: 40px; padding-right: 16px; ' +
    'text-align: right; color: oklch(0.495 0.022 250.8) } ' +
    '.comment { color: oklch(0.495 0.022 250.8) } ' +
    '.constant { color: oklch(0.451 0.164 258.2) } ' +
    '.entity { color: oklch(0.474 0.191 293.8) } ' +
    '.keyword { color: oklch(0.552 0.205 24.5) } ' +
    '.string { color: oklch(0.321 0.108 259.1) }' +
    '</style>' +
    '<div class="code"><div class="file">core/client.ts</div>' +
    lines
      .slice(start, start + 16)
      .map((line, index) => {
        let number = start + index
        // GitHub marks lines from a link like #L207-L210 this way
        let selected =
          number >= call && number <= end ? ' class="is-selected"' : ''
        return (
          `<div${selected}><span class="number">${number + 1}</span>` +
          `${highlight(line.slice(indent))}</div>`
        )
      })
      .join('') +
    '</div>'
  )
}

async function takeScreenshot(
  page: Page,
  screenshot: Screenshot,
  locale: string,
  name: string
): Promise<void> {
  await page.goto(`/copy-demo-db?locale=${locale}`)
  await page.waitForURL('**/app')
  if (screenshot.textSize) {
    await page.evaluate(size => {
      localStorage.setItem('slowreader:textSize', String(size))
    }, screenshot.textSize)
  }
  await page.goto(screenshot.path)
  // prepare() calls core, which starts only after the translation is loaded
  await page.locator('.page').waitFor()
  await screenshot.prepare?.(page, locale)
  await waitForPage(page)
  // Demo has no cloud account, so the app shows the offline badge
  await page.evaluate(
    async client => {
      let { syncStatus } = (await import(client)) as {
        syncStatus: { set(status: string): void }
      }
      syncStatus.set('synchronized')
    },
    `/@fs${join(WEB, '..', 'core', 'client.ts')}`
  )
  if (screenshot.record) {
    await saveAnimation(name, await screenshot.record(page))
  } else {
    let clip
    if (screenshot.withoutNavbar) {
      let { height, width } = page.viewportSize()!
      let { x } = (await page.locator('.page').boundingBox())!
      clip = { height, width: width - x, x, y: 0 }
    }
    await save(
      name,
      screenshot.area
        ? await page.locator(screenshot.area).screenshot()
        : await page.screenshot({ clip })
    )
  }
}

const LIST: Record<string, Screenshot> = {
  'accounts-laptop': {
    colorScheme: 'light',
    device: 'laptop',
    height: 440,
    path: '/settings/accounts',
    prepare: openMastodonAccount,
    // Desktop layout starts after 1088px, and a narrow shot keeps the text
    // big on the landing
    width: 1100,
    withoutNavbar: true
  },
  'feeds-laptop': {
    colorScheme: 'light',
    device: 'laptop',
    path: '/slow',
    record: switchFeeds
  },
  'coach-phone': {
    area: '.page',
    device: 'phone',
    height: 2400,
    path: '/settings/coach',
    prepare: enableCoach
  },
  'filter-phone': {
    area: '.popup_body',
    device: 'phone',
    height: 2400,
    path: '/settings/filters',
    prepare: checkRepostFilter,
    width: 470
  },
  'fonts-phone': {
    area: '.page',
    colorScheme: 'light',
    device: 'phone',
    height: 2400,
    path: '/settings/ui',
    prepare: showOnlyFontSettings
  },
  'slow-phone': {
    device: 'phone',
    // Landing draws system bars around the app
    height: 855,
    path: '/slow',
    prepare: holdLikeSwipe
  },
  'suggestions-phone': {
    area: '.page',
    colorScheme: 'light',
    device: 'phone',
    height: 2400,
    path: '/feeds/suggestions',
    prepare: cropSuggestionsPage
  },
  'suggestions-laptop': {
    device: 'laptop',
    // Landing draws browser tabs above the app
    height: 826,
    path: '/feeds/suggestions',
    textSize: 130
  }
}

if (
  ['', ...TRANSLATIONS.map(i => `.${i}`)].some(locale => {
    return (
      !existsSync(join(WEB, 'public', `demo${locale}.json`)) ||
      !existsSync(join(WEB, 'public', `demo${locale}.sqlite`))
    )
  })
) {
  process.stderr.write(
    styleText('red', 'Run pnpm -F web build-demo to make the demo database\n')
  )
  process.exit(1)
}

await mkdir(SCREENSHOTS, { recursive: true })

let server = await createServer({
  configFile: join(WEB, 'vite.config.ts'),
  logLevel: 'error',
  root: WEB,
  server: { port: 2560 }
})
await server.listen()

// Screencast ignores deviceScaleFactor of the context
let browser = await launchChromium(['--force-device-scale-factor=2'])
try {
  let code = await browser.newPage({ deviceScaleFactor: 2 })
  await code.setContent(await renderEncryptionCode())
  await code.evaluate(() => document.fonts.ready)
  await save('encryption-code', await code.locator('.code').screenshot())
  await code.close()

  for (let locale of ['en', ...TRANSLATIONS]) {
    for (let [id, screenshot] of Object.entries(LIST)) {
      let device = DEVICES[screenshot.device]
      let context = await browser.newContext({
        ...device,
        viewport: {
          ...device.viewport,
          height: screenshot.height ?? device.viewport.height,
          width: screenshot.width ?? device.viewport.width
        },
        baseURL: server.resolvedUrls!.local[0],
        colorScheme: screenshot.colorScheme ?? 'dark'
      })
      await takeScreenshot(
        await context.newPage(),
        screenshot,
        locale,
        locale === 'en' ? id : `${id}.${locale}`
      )
      await context.close()
    }
  }
} finally {
  await browser.close()
  await server.close()
}
