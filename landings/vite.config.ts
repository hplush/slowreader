import { defineConfig } from 'vite'

import { allFeatures } from '../web/vite/lightningcss.ts'
import { sbom } from '../web/vite/sbom.ts'
import { docPages, docs } from './vite/docs.ts'
import { footer } from './vite/footer.ts'
import { images } from './vite/images.ts'
import { inlineCss } from './vite/inline-css.ts'
import { localePages, locales } from './vite/locales.ts'
import { landingsMarkdown } from './vite/markdown.ts'
import { og } from './vite/og.ts'
import { getLocalPath, parsePage } from './vite/pages.ts'
import { releasePages, releases } from './vite/releases.ts'

export default defineConfig({
  build: {
    assetsDir: 'landing',
    assetsInlineLimit: 0,
    emptyOutDir: true,
    outDir: 'dist',
    rolldownOptions: {
      input: [
        'root/root.html',
        'rss/rss.html',
        'og/og.html',
        ...docPages,
        ...localePages,
        ...releasePages
      ],
      output: {
        // Every orientation has its own size budget, see web/.size-limit.jsonc,
        // and only its biggest image is in it. OG page is only to render og.jpg
        assetFileNames(asset) {
          let source = asset.originalFileNames[0] ?? ''
          if (source.includes('/generated/small/')) {
            return 'landing/small/[name]-[hash][extname]'
          } else if (
            source.includes('/og/') ||
            asset.names.includes('og.css')
          ) {
            return 'landing/og/[name]-[hash][extname]'
          } else if (source.includes('-portrait.')) {
            return 'landing/portrait/[name]-[hash][extname]'
          } else {
            return 'landing/[name]-[hash][extname]'
          }
        }
      }
    }
  },
  css: {
    lightningcss: {
      exclude: allFeatures,
      targets: {}
    }
  },
  plugins: [
    docs(),
    footer(),
    locales(),
    images(),
    inlineCss(),
    landingsMarkdown(),
    og(),
    releases(),
    sbom('landing/sbom.cdx.json'),
    {
      enforce: 'post',
      // nginx and the server serve every page’s dir by index.html
      generateBundle(options, bundle) {
        for (let file of Object.values(bundle)) {
          if (!file.fileName.endsWith('.html')) continue
          let path = getLocalPath(parsePage(file.fileName)).slice(1)
          file.fileName = path ? `${path}/index.html` : 'index.html'
        }
      },
      name: 'page-index'
    }
  ]
})
