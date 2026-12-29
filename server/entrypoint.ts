// Docker image starts with this file. ROLE environment variable chooses
// which part of Slow Reader container runs. `manifest` argument prints
// hashes of web client’s JS and HTML files to compare them with the deployed
// ones.

import { type ChildProcess, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

interface Manifest {
  integrity: Record<string, string>
}

function toSources(hashes: string[]): string {
  return hashes.map(hash => `'${hash}'`).join(' ')
}

function replace(conf: string, from: string, to: string): string {
  if (!conf.includes(from)) throw new Error(`No ${from} in nginx.conf`)
  return conf.replaceAll(from, to)
}

function hashInline(pattern: string, tag: RegExp): string[] {
  let hashes = new Set<string>()
  for (let file of globSync(pattern, { cwd: '/var/www' })) {
    if (file.startsWith('ui/')) continue
    let content = readFileSync(join('/var/www', file), 'utf8')
    for (let [, code] of content.matchAll(tag)) {
      hashes.add(
        `sha256-${createHash('sha256').update(code!).digest('base64')}`
      )
    }
  }
  return [...hashes].toSorted()
}

function buildNginxConfig(
  selfHosted: boolean,
  webOrigin: string,
  locales: readonly string[],
  telegramApp: string | undefined,
  countDevices: boolean
): string {
  let manifest = JSON.parse(
    readFileSync('/var/www/manifest.json', 'utf8')
  ) as Manifest
  let conf = replace(
    readFileSync('/etc/nginx/nginx.conf', 'utf8'),
    '__ROUTES__',
    readFileSync('/etc/nginx/routes.regexp', 'utf8').trim()
  )
  let scripts = Object.keys(manifest.integrity).filter(url =>
    url.endsWith('.js')
  )
  conf = replace(
    conf,
    '__INLINE_SCRIPT_HASHES__',
    toSources(
      hashInline(
        '**/*.html',
        /<script(?: type="importmap")?>([\s\S]*?)<\/script>/g
      )
    )
  )
  // Browsers open SVG as a document with our Content-Security-Policy
  conf = replace(
    conf,
    '__STYLE_HASHES__',
    toSources(hashInline('**/*.{html,svg}', /<style>([\s\S]*?)<\/style>/g))
  )
  // Safari ignores import map hashes in CSP and no browser checks worker’s
  // hash, so we allow JS by exact URLs. `integrity` still checks the content.
  conf = replace(
    conf,
    '__SCRIPT_URLS__',
    scripts.map(url => new URL(url, webOrigin).href).join(' ')
  )
  conf = replace(conf, '__WEB_ORIGIN__', webOrigin)
  conf = replace(
    conf,
    '__LOCALES__',
    // Empty group would match any language
    locales.filter(i => i !== 'en').join('|') || '(?!)'
  )
  let rules = ''

  if (process.env.STAGING || selfHosted) {
    rules +=
      '    location = /robots.txt {\n' +
      '      default_type text/plain;\n' +
      '      return 200 "User-agent: *\\nDisallow: /\\n";\n' +
      '    }\n\n'
  }

  if (process.env.BEHIND_BALANCER) {
    rules +=
      '    set_real_ip_from 10.0.0.0/8;\n' +
      '    set_real_ip_from 100.64.0.0/10;\n' +
      '    set_real_ip_from 127.0.0.0/8;\n' +
      '    set_real_ip_from 172.16.0.0/12;\n' +
      '    set_real_ip_from 192.168.0.0/16;\n' +
      '    set_real_ip_from ::1;\n' +
      '    set_real_ip_from fc00::/7;\n' +
      '    real_ip_header X-Forwarded-For;\n' +
      '    real_ip_recursive on;\n\n'
  }

  // Every server registers own app ID, so it is not in the repository
  if (telegramApp) {
    rules +=
      '    location = /telegram-app.json {\n' +
      // Only browsers send it, so scanners do not get the app ID by URL
      '      if ($http_sec_fetch_site != "same-origin") {\n' +
      '        return 404;\n' +
      '      }\n' +
      '      default_type application/json;\n' +
      '      add_header Cache-Control "no-store";\n' +
      '      add_header Strict-Transport-Security "max-age=31536000; includeSubDomains; preload";\n' +
      '      add_header X-Content-Type-Options "nosniff";\n' +
      `      return 200 '"${telegramApp}"';\n` +
      '    }\n\n'
  }

  if (countDevices) {
    conf = replace(
      conf,
      '    location = /sw.js {\n',
      '    location = /sw.js {\n      proxy_pass http://127.0.0.1:2554;\n'
    )
  }

  if (selfHosted) {
    // Self-hosted server has no landing, so the app opens on /
    conf = replace(
      conf,
      '      if ($prefers_markdown) {\n' +
        '        rewrite ^ /index.md last;\n' +
        '      }\n' +
        '      if (-f $document_root$entry_page) {\n' +
        '        return 302 /$entry_locale$is_args$args;\n' +
        '      }\n' +
        '      try_files /index.html /app.html =404;',
      '      try_files /app.html =404;'
    )
  }

  return replace(
    conf,
    '    location = /health {',
    rules + '    location = /health {'
  )
}

let children = new Set<ChildProcess>()
let stopping = false

function start(
  command: string,
  args: string[],
  stopSignal: NodeJS.Signals
): void {
  let child = spawn(command, args, { stdio: 'inherit' })
  children.add(child)
  // Container must restart if nginx or Node.js server stops
  child.on('exit', code => {
    children.delete(child)
    if (!stopping || children.size === 0) process.exit(code ?? 1)
  })
  for (let signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
      stopping = true
      child.kill(stopSignal)
    })
  }
}

function startNginx(
  selfHosted: boolean,
  webOrigin: string,
  locales: readonly string[],
  telegramApp: string | undefined,
  countDevices: boolean
): void {
  writeFileSync(
    '/tmp/nginx.conf',
    buildNginxConfig(selfHosted, webOrigin, locales, telegramApp, countDevices)
  )
  start(
    '/usr/bin/nginx',
    ['-c', '/tmp/nginx.conf', '-e', '/dev/stderr', '-g', 'daemon off;'],
    'SIGQUIT'
  )
}

function startSandboxed(
  file: string,
  writable?: string,
  readable?: string
): void {
  start(
    process.execPath,
    [
      '--permission',
      '--allow-fs-read=/var/app',
      ...(readable ? [`--allow-fs-read=${readable}`] : []),
      ...(writable
        ? [`--allow-fs-read=${writable}`, `--allow-fs-write=${writable}`]
        : []),
      '--allow-net',
      '--disable-warning=ExperimentalWarning',
      file
    ],
    'SIGTERM'
  )
}

let role = process.env.ROLE ?? ''
if (process.argv[2] === 'manifest') {
  process.stdout.write(readFileSync('/var/www/manifest.json'))
} else if (role === 'proxy') {
  process.env.PORT = '2553'
  startSandboxed(fileURLToPath(import.meta.resolve('@slowreader/proxy/server')))
} else if (role === 'app' || role === '') {
  let { config } = await import('./lib/config.ts')
  let { encodeTelegramApp, LOCALES } = await import('@slowreader/api')
  startNginx(
    role === '',
    config.webOrigin,
    LOCALES,
    config.telegram && encodeTelegramApp(config.telegram),
    !!config.analyticsToken
  )
  process.env.LOGUX_HOST = '127.0.0.1'
  process.env.PORT = '2554'
  let data = config.db.startsWith('file://')
    ? config.db.slice('file://'.length)
    : undefined
  // PGlite can’t init database in a folder, which didn’t exist on Node.js
  // start with --permission
  if (data) mkdirSync(data, { recursive: true })
  startSandboxed(join(import.meta.dirname, 'index.ts'), data, '/var/www/sw.js')
} else {
  process.stderr.write(`Unknown ROLE=${role}, use "app", "proxy", or nothing\n`)
  process.exit(1)
}
