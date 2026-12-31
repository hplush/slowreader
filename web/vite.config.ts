import { encodeTelegramApp, LOCALES } from '@slowreader/api'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { execSync } from 'node:child_process'
import { X509Certificate } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import type { ServerResponse } from 'node:http'
import { extname, join, normalize } from 'node:path'
import sharp from 'sharp'
import {
  defineConfig,
  loadEnv,
  type PreviewServer,
  type ViteDevServer
} from 'vite'

import { getAppRoutes } from './stores/url-router.ts'
import { jsonc } from './vite/jsonc.ts'
import { allFeatures } from './vite/lightningcss.ts'
import { collectPackages, type Packages, sbom } from './vite/sbom.ts'

// Tracking pixels in posts get no cookies.
// Production headers are in nginx.conf.
const ISOLATION_HEADERS = {
  'Cross-Origin-Embedder-Policy': 'credentialless',
  'Cross-Origin-Opener-Policy': 'same-origin'
}

const LANDING_TYPES: Record<string, string> = {
  '.atom': 'application/atom+xml',
  '.avif': 'image/avif',
  '.css': 'text/css',
  '.html': 'text/html',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript',
  '.md': 'text/markdown',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2'
}

// Visitors from other sites get the landing in their browser’s language.
// nginx.conf does the same in production, change both.
const TRANSLATIONS = LOCALES.filter(i => i !== 'en').join('|')
const ENTRY_LOCALE = new RegExp(
  '^document (none|same-site|cross-site):' +
    `((?!\\s*(en|${TRANSLATIONS})\\b)[^,]*,)*` +
    `\\s*(?<first>${TRANSLATIONS})\\b`,
  'i'
)

function replaceIcon(html: string, icon: string): string {
  return html
    .replace('<link rel="icon" href="/favicon.ico" sizes="32x32" />', '')
    .replace(
      /<link rel="icon" href="[^"]+" type="image\/svg\+xml" \/>/,
      `<link rel="icon" href="/${icon}.svg" type="image/svg+xml" />`
    )
}

// Storybook copies public/ before build, so a file generated there is lost
function resizeIcon(): Promise<Buffer> {
  return sharp(join(import.meta.dirname, 'public', 'icon-512.png'))
    .resize(192, 192)
    .png({ palette: true })
    .toBuffer()
}

function loadCSP(): string {
  let nginxPath = join(import.meta.dirname, 'nginx.conf')
  let content = readFileSync(nginxPath, 'utf-8')
  let match = content.match(/add_header Content-Security-Policy "([^"]+)"/)
  let csp = match?.[1] ?? ''
  // Vite inserts a lot of inline <style> in development mode
  // and has no manifest.json with JS hashes
  return csp
    .replace(/style-src[^;]*;?/, '')
    .replace('__INLINE_SCRIPT_HASHES__', "'unsafe-inline'")
    .replaceAll('__SCRIPT_URLS__', "'self'")
}

// nginx resolves `/dir` to `/dir/index.html` by `try_files $uri/index.html`
function dirIndex(server: PreviewServer | ViteDevServer, root: string): void {
  server.middlewares.use((req, res, next) => {
    let [path, query] = req.url!.split('?')
    let dir = path!.replace(/\/$/, '')
    if (dir && !extname(dir)) {
      if (existsSync(join(import.meta.dirname, root, dir, 'index.html'))) {
        req.url = `${dir}/index.html${query ? `?${query}` : ''}`
      }
    }
    next()
  })
}

function appIndex(server: PreviewServer | ViteDevServer, root: string): void {
  let routes = getAppRoutes()
  server.middlewares.use((req, res, next) => {
    let [path, query] = req.url!.split('?')
    let isApp = false
    try {
      // nginx tests decoded path with merged slashes
      isApp = routes.test(decodeURIComponent(path!).replace(/\/{2,}/g, '/'))
    } catch {}
    if (req.headers.accept?.includes('text/html') && isApp) {
      let index = join(import.meta.dirname, root, 'index.html')
      if (path !== '/' || !existsSync(index)) {
        req.url = `/app.html${query ? `?${query}` : ''}`
      }
    }
    next()
  })
}

function landing(server: ViteDevServer): void {
  let dist = join(import.meta.dirname, '../landings/dist')
  server.middlewares.use((req, res, next) => {
    let [url, query] = req.url!.split('?')
    let path = normalize(url!).replace(/^(\.\.[/\\])+/, '')
    let target = req.headers['sec-fetch-dest']
    let site = req.headers['sec-fetch-site']
    let language = req.headers['accept-language']
    let locale = ENTRY_LOCALE.exec(`${target} ${site}:${language}`)?.groups!
      .first
    if (
      locale &&
      !LOCALES.some(i => i === path.split('/')[1]) &&
      existsSync(join(dist, locale, path, 'index.html'))
    ) {
      let page = `/${locale}${path.replace(/\/$/, '')}`
      res.writeHead(302, { Location: query ? `${page}?${query}` : page })
      res.end()
      return
    }
    let file = join(dist, path)
    // Versions like 0.20261022.3 look like a file extension
    if (!LANDING_TYPES[extname(file)]) file = join(file, 'index.html')
    let type = LANDING_TYPES[extname(file)]
    if (type && existsSync(file)) {
      res.setHeader('Content-Type', type)
      for (let [name, value] of Object.entries(ISOLATION_HEADERS)) {
        res.setHeader(name, value)
      }
      if (type === 'text/html') {
        res.end(replaceIcon(readFileSync(file, 'utf-8'), 'icon-dev'))
      } else {
        res.end(readFileSync(file))
      }
    } else {
      next()
    }
  })
}

function sendJson(res: ServerResponse, data: unknown): void {
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(data))
}

// Production server gives Telegram app ID by server/entrypoint.ts
function telegramApp(server: ViteDevServer): void {
  let env = loadEnv('development', join(import.meta.dirname, '..'), 'TELEGRAM_')
  server.middlewares.use((req, res, next) => {
    if (req.url !== '/telegram-app.json') {
      next()
    } else if (
      env.TELEGRAM_API_ID &&
      env.TELEGRAM_API_HASH &&
      req.headers['sec-fetch-site'] === 'same-origin'
    ) {
      sendJson(
        res,
        encodeTelegramApp({
          apiHash: env.TELEGRAM_API_HASH,
          apiId: Number(env.TELEGRAM_API_ID)
        })
      )
    } else {
      res.statusCode = 404
      res.end()
    }
  })
}

function getDebugFingerprint(): string {
  let cert = execSync(
    'keytool -exportcert -alias androiddebugkey -storepass android ' +
      '-keystore ../android/keys/debug.keystore',
    { cwd: import.meta.dirname }
  )
  return new X509Certificate(cert).fingerprint256
}

function trustDebugApk(server: ViteDevServer): void {
  server.middlewares.use('/.well-known/assetlinks.json', (req, res) => {
    sendJson(res, [
      {
        relation: [
          'delegate_permission/common.handle_all_urls',
          'delegate_permission/common.use_as_origin'
        ],
        target: {
          namespace: 'android_app',
          package_name: 'app.slowreader.debug',
          sha256_cert_fingerprints: [getDebugFingerprint()]
        }
      }
    ])
  })
}

function noDemoCache(server: PreviewServer | ViteDevServer): void {
  server.middlewares.use((req, res, next) => {
    if (/^\/demo(\.[\w-]+)?\.(json|sqlite)$/.test(req.url ?? '')) {
      res.setHeader('Cache-Control', 'no-store')
    }
    next()
  })
}

let workerPackages: Packages = new Map()

export default defineConfig(() => ({
  build: {
    assetsInlineLimit: path => (path.endsWith('.woff2') ? false : undefined),
    // Every browser from .browserslistrc supports <link rel="modulepreload">
    modulePreload: { polyfill: false },
    rolldownOptions: {
      input: {
        'app': join(import.meta.dirname, 'app.html'),
        'copy-demo-db': join(import.meta.dirname, 'demo/index.html'),
        'sw': join(import.meta.dirname, 'workers/sw.ts')
      },
      output: {
        // Size limit skips world fonts, browser loads them only for their text
        assetFileNames: asset =>
          asset.originalFileNames.some(i =>
            /@fontsource-variable\/noto-sans-(?!mono\/)/.test(i)
          )
            ? 'assets/world/[name]-[hash][extname]'
            : 'assets/[name]-[hash][extname]',
        chunkFileNames: chunk =>
          /\/core\/messages\/([^/]+\.ts|.+\.jsonc)$/.test(
            chunk.facadeModuleId ?? ''
          )
            ? 'assets/locale-[name]-[hash].js'
            : 'assets/[name]-[hash].js',
        comments: false,
        // Service worker must have the same URL in every version
        entryFileNames: chunk =>
          chunk.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js'
      }
    },
    sourcemap: true
  },
  css: {
    lightningcss: {
      exclude: allFeatures,
      targets: {}
    },
    transformer: 'postcss'
  },
  // Pre-bundling breaks the URL of SQLite’s WebAssembly file
  optimizeDeps: {
    exclude: ['@sqlite.org/sqlite-wasm']
  },
  preview: {
    headers: ISOLATION_HEADERS
  },
  server: {
    headers: ISOLATION_HEADERS
  },
  plugins: [
    svelte(),
    jsonc(),
    {
      configurePreviewServer: noDemoCache,
      configureServer(server) {
        noDemoCache(server)
        server.middlewares.use((req, res, next) => {
          if (req.url?.startsWith('/copy-demo-db')) {
            req.url = req.url.replace('/copy-demo-db', '/demo/index.html')
          }
          next()
        })
      },
      generateBundle: {
        handler(options, bundle) {
          let demo = bundle['demo/index.html']
          if (demo) demo.fileName = 'copy-demo-db/index.html'
        },
        order: 'post'
      },
      name: 'demo'
    },
    {
      configurePreviewServer(server) {
        dirIndex(server, 'dist')
      },
      configureServer(server) {
        dirIndex(server, '.')
      },
      name: 'dir-index'
    },
    {
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.headers.accept?.includes('text/html')) {
            res.setHeader('Content-Security-Policy', loadCSP())
          }
          next()
        })
      },
      name: 'csp'
    },
    {
      configureServer: telegramApp,
      name: 'telegram-app'
    },
    {
      configureServer: trustDebugApk,
      name: 'trust-debug-apk'
    },
    {
      configureServer: landing,
      name: 'landing'
    },
    {
      configureServer(server) {
        let print = server.printUrls
        server.printUrls = () => {
          let urls = server.resolvedUrls
          if (urls) {
            urls.local = urls.local.map(url =>
              url.replace('//localhost:', '//127.0.0.1:')
            )
          }
          print()
        }
      },
      name: 'loopback-url'
    },
    {
      configurePreviewServer(server) {
        appIndex(server, 'dist')
      },
      configureServer(server) {
        appIndex(server, 'public')
      },
      name: 'app-index'
    },
    {
      enforce: 'pre',
      load(id) {
        if (!id.endsWith('.svg?path')) return null
        let svg = readFileSync(id.replace('?path', ''), 'utf-8')
        let paths = [...svg.matchAll(/<path[^>]* d="([^"]+)"/g)]
        if (paths.length !== 1) {
          throw new Error(`${id} must have exactly one <path>`)
        }
        return `export default ${JSON.stringify(paths[0]![1])}`
      },
      name: 'svg-path'
    },
    {
      configureServer(server) {
        server.middlewares.use('/icon-192.png', (req, res, next) => {
          resizeIcon().then(png => {
            res.setHeader('Content-Type', 'image/png')
            res.end(png)
          }, next)
        })
      },
      async generateBundle() {
        this.emitFile({
          fileName: 'icon-192.png',
          source: await resizeIcon(),
          type: 'asset'
        })
      },
      name: 'small-icon'
    },
    {
      enforce: 'pre',
      name: 'html-transform',
      transformIndexHtml(html) {
        if (process.env.NODE_ENV === 'development') {
          return replaceIcon(html, 'icon-dev')
        } else {
          return html
        }
      }
    },
    sbom('.well-known/sbom', workerPackages)
  ],
  worker: {
    plugins: () => [collectPackages(workerPackages)],
    format: 'es',
    rolldownOptions: {
      output: { comments: false }
    }
  }
}))
