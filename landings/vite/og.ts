import { existsSync } from 'node:fs'
import { copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import type { Plugin } from 'vite'

import { launchChromium } from '../chromium.ts'
import { getLocalPath, isTranslated, TRANSLATIONS } from './pages.ts'

export function og(): Plugin {
  return {
    name: 'og',

    async writeBundle(options) {
      let dist = options.dir!
      let locales = TRANSLATIONS.filter(locale =>
        isTranslated({ locale, path: '/og' })
      )
      // Docker image build has no browser and takes the image from demo stage
      let ready = process.env.OG_IMAGE
      if (ready) {
        await copyFile(ready, join(dist, 'og.jpg'))
        for (let locale of locales) {
          // New language is not in the demo image yet
          let local = ready.replace(/\.jpg$/, `.${locale}.jpg`)
          await copyFile(
            existsSync(local) ? local : ready,
            join(dist, `og.${locale}.jpg`)
          )
        }
        return
      }
      let browser = await launchChromium()
      try {
        let page = await browser.newPage({
          viewport: { height: 630, width: 1200 }
        })
        await page.route('**/*', async route => {
          let path = new URL(route.request().url()).pathname
          await route.fulfill({
            path: join(dist, path.endsWith('/') ? `${path}index.html` : path)
          })
        })
        for (let locale of ['en', ...locales]) {
          let path = getLocalPath({ locale, path: '/og' })
          await page.goto(`http://localhost${path}/`)
          await page.waitForFunction(() =>
            [...document.images].every(image => image.complete)
          )
          await page.evaluate(() => document.fonts.ready)
          await sharp(await page.screenshot())
            .jpeg({ mozjpeg: true, quality: 85 })
            .toFile(join(dist, locale === 'en' ? 'og.jpg' : `og.${locale}.jpg`))
        }
      } finally {
        await browser.close()
      }
    }
  }
}
