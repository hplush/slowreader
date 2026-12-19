// Script to make screenshots of the web client with the demo database
// for the landing pages.

import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { styleText } from 'node:util'
import type { Page } from 'playwright'
import sharp from 'sharp'
import { createServer } from 'vite'

import { launchChromium } from '../chromium.ts'

const WEB = join(import.meta.dirname, '..', '..', 'web')
const SCREENSHOTS = join(import.meta.dirname, '..', 'screenshots')

const DEVICES = {
  laptop: { deviceScaleFactor: 2, viewport: { height: 860, width: 1290 } },
  phone: {
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    viewport: { height: 915, width: 412 }
  }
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
  prepare?: (page: Page) => Promise<void>
}

async function openFeed(page: Page): Promise<void> {
  await page.locator('a[href^="/slow/"]').first().click()
}

async function waitForPage(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(
    () => !document.querySelector('progress, [role="progressbar"]')
  )
  await page.waitForFunction(() =>
    [...document.images].every(image => image.complete)
  )
  await page.evaluate(() => document.fonts.ready)
}

async function holdLikeSwipe(page: Page): Promise<void> {
  await openFeed(page)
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

async function cropSettingsPage(page: Page): Promise<void> {
  await page.addStyleTag({
    content:
      '.navbar { display: none } ' +
      '.thin-page { flex-grow: 0 !important; min-height: auto !important; ' +
      'padding-inline: calc(var(--page-padding) + 0.5rem) !important } ' +
      '.thin-page_center { margin-top: 0.5rem !important }'
  })
}

async function showOnlyFontSettings(page: Page): Promise<void> {
  await cropSettingsPage(page)
  await page.addStyleTag({
    content: '.thin-page_center { margin-top: 1.25rem !important }'
  })
  await page
    .locator('.title', { hasText: 'Application' })
    .locator('..')
    .evaluate((group: HTMLElement) => {
      group.style.display = 'none'
    })
}

async function cropSuggestionsPage(page: Page): Promise<void> {
  await page.addStyleTag({
    content:
      '.navbar { display: none } ' +
      '.popupable-page { min-height: auto !important; ' +
      'padding-block: 1.25rem 1.5rem !important }'
  })
}

async function checkRepostFilter(page: Page): Promise<void> {
  await page.addStyleTag({
    content:
      '.popup_body { height: auto !important } ' +
      '.popup_content { min-height: auto !important }'
  })
  await page.evaluate(
    async core => {
      let { getTables, setPostReaction } = (await import(core)) as {
        getTables(): {
          posts: {
            load(
              sql: TemplateStringsArray
            ): Promise<
              { feedId: string; id: string; media?: { type: string }[] }[]
            >
          }
        }
        setPostReaction(
          post: { feedId: string; id: string },
          type: 'dislike' | 'like'
        ): Promise<void>
      }
      let reposts = await getTables().posts.load`
        WHERE "repostedBy" IS NOT NULL
      `
      let [liked, disliked] = reposts.filter(
        post => !post.media?.some(media => media.type === 'image')
      )
      await setPostReaction(liked!, 'like')
      await setPostReaction(disliked!, 'dislike')
    },
    `/@fs${join(WEB, '..', 'core', 'index.ts')}`
  )
  await page.getByText('Add filter').click()
  await page.locator('textarea').fill('is:repost and not has:photo')
  await page.locator('.popup label', { hasText: 'Fun' }).click()
  // Debounced check has no progress bar for waitForPage()
  await page.getByText('liked post').first().waitFor()
}

async function enableCoach(page: Page): Promise<void> {
  await cropSettingsPage(page)
  await page.evaluate(
    async core => {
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
    },
    `/@fs${join(WEB, '..', 'core', 'index.ts')}`
  )
  await page.locator('label', { hasText: 'Show balance' }).click()
  await page.locator('label', { hasText: 'Lock Fun at night' }).click()
}

const LIST: Record<string, Screenshot> = {
  'coach-phone': {
    area: '.thin-page',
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
    area: '.thin-page',
    colorScheme: 'light',
    device: 'phone',
    height: 2400,
    path: '/settings/ui',
    prepare: showOnlyFontSettings
  },
  'slow-phone': { device: 'phone', path: '/slow', prepare: holdLikeSwipe },
  'suggestions-phone': {
    area: '.popupable-page',
    colorScheme: 'light',
    device: 'phone',
    height: 2400,
    path: '/feeds/suggestions',
    prepare: cropSuggestionsPage
  },
  'suggestions-laptop': {
    device: 'laptop',
    path: '/feeds/suggestions',
    textSize: 135
  }
}

if (
  !existsSync(join(WEB, 'public', 'demo.json')) ||
  !existsSync(join(WEB, 'public', 'demo.sqlite'))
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

let browser = await launchChromium()
try {
  for (let [name, screenshot] of Object.entries(LIST)) {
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
    let page = await context.newPage()
    await page.goto('/copy-demo-db')
    await page.waitForURL('**/app')
    if (screenshot.textSize) {
      await page.evaluate(size => {
        localStorage.setItem('slowreader:textSize', String(size))
      }, screenshot.textSize)
    }
    await page.goto(screenshot.path)
    await screenshot.prepare?.(page)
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
    let { size } = await sharp(
      screenshot.area
        ? await page.locator(screenshot.area).screenshot()
        : await page.screenshot()
    )
      .webp({ effort: 6, lossless: true })
      .toFile(join(SCREENSHOTS, `${name}.webp`))
    await context.close()
    process.stderr.write(
      `${name}.webp ${styleText('green', `${Math.round(size / 1024)} KB`)}\n`
    )
  }
} finally {
  await browser.close()
  await server.close()
}
