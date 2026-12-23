#!/usr/bin/env node
// Script to update Node.js, pnpm, Gradle, and Android SDK everywhere.
//
// By default it will keep major versions, but can update to the next major
// by `pnpm update-tools --major-node`, `--major-pnpm`, `--major-gradle`,
// `--major-androidx`, and `--major-android` arguments.
// You can specify version `--major-node 22`.
//
// If you change script and need to update result without new Node.js version
// run it with `pnpm update-tools --force` argument.

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { globSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { styleText } from 'node:util'

const FORCE = process.argv.includes('--force')

const ROOT = join(import.meta.dirname, '..')

const GOOGLE = 'https://dl.google.com/android'

const GRADLE_CONFIG = 'android/build.gradle.kts'

const GRADLE_PLUGIN = /(?<=application"\) version ")[^"]+/

const ANDROIDX_BROWSER = /(?<=androidx\.browser:browser:)[^"]+/

interface Tool {
  current: string
  major: 'android' | 'androidx' | 'gradle' | 'node' | 'pnpm'
  name: string
  update: (latest: string) => Promise<void> | void
  versions: string[]
}

async function fetchJson<Data>(url: string): Promise<Data> {
  let response = await fetch(url)
  return (await response.json()) as Data
}

async function fetchText(url: string): Promise<string> {
  let response = await fetch(url)
  return response.text()
}

async function fetchSha256(url: string): Promise<string> {
  let response = await fetch(url)
  return createHash('sha256')
    .update(await response.bytes())
    .digest('hex')
}

function read(file: string): string {
  return readFileSync(join(ROOT, file), 'utf-8')
}

function replace(files: string[], pattern: RegExp, value: string): void {
  for (let file of globSync(files, { cwd: ROOT })) {
    writeFileSync(join(ROOT, file), read(file).replace(pattern, value))
  }
}

function envPattern(name: string): RegExp {
  return new RegExp(`(?<= ${name}=)\\S+`)
}

function getEnv(name: string): string {
  return read('.devcontainer/Dockerfile').match(envPattern(name))![0]
}

function setEnv(values: Record<string, string>): void {
  for (let name in values) {
    replace(
      ['**/Dockerfile', '.devcontainer/Dockerfile'],
      envPattern(name),
      values[name]!
    )
  }
}

function setPackageKey(key: string, value: string): void {
  replace(['**/package.json'], new RegExp(`(?<="${key}": ")[^"]+`), value)
}

function findLatest({ current, major, versions }: Tool): string {
  let prefix = current.split('.')[0]
  let arg = process.argv.indexOf(`--major-${major}`)
  if (arg !== -1) prefix = process.argv[arg + 1]?.match(/^[\d.]+$/)?.[0]
  return versions
    .filter(i => !prefix || i.startsWith(`${prefix}.`))
    .toSorted((a, b) => {
      // By full version 12.0.0-rc.1 is newer than 12.0.0
      return b
        .split('-')[0]!
        .localeCompare(a.split('-')[0]!, 'en', { numeric: true })
    })[0]!
}

let updated = false

async function updateTool(tool: Tool): Promise<void> {
  let latest = findLatest(tool)
  if (tool.current === latest && !FORCE) return
  updated = true
  process.stderr.write(
    `${tool.name}: ${styleText('red', tool.current)} → ` +
      `${styleText('green', latest)}\n`
  )
  await tool.update(latest)
}

let nodeReleases = await fetchJson<{ version: string }[]>(
  'https://nodejs.org/dist/index.json'
)
await updateTool({
  current: getEnv('NODE_VERSION'),
  major: 'node',
  name: 'Node.js',
  async update(latest) {
    let checksums = await fetchText(
      `https://nodejs.org/dist/v${latest}/SHASUMS256.txt`
    )
    setEnv({
      NODE_CHECKSUM_ARM64: checksums.match(
        /\w+(?=.*-linux-arm64\.tar\.xz)/
      )![0],
      NODE_CHECKSUM_X64: checksums.match(/\w+(?=.*-linux-x64\.tar\.xz)/)![0],
      NODE_VERSION: latest
    })
    replace(['.node-version'], /\S+/, latest)
    setPackageKey('node', latest.replace(/^(\d+\.\d+).*/, '^$1.0'))
  },
  versions: nodeReleases
    .map(i => i.version.slice(1))
    .filter(i => !i.includes('-'))
})

// GitHub’s latest release is the last published one, which can be a fix
// for the older branch, since pnpm releases several branches
let pnpmReleases = await fetchJson<
  { assets: { digest: string; name: string }[]; tag_name: string }[]
>('https://api.github.com/repos/pnpm/pnpm/releases?per_page=100')
await updateTool({
  current: getEnv('PNPM_VERSION'),
  major: 'pnpm',
  name: 'pnpm',
  update(latest) {
    let { assets } = pnpmReleases.find(i => i.tag_name === `v${latest}`)!
    let checksums = Object.fromEntries(
      assets.map(i => [i.name, i.digest.replace('sha256:', '')])
    )
    setEnv({
      PNPM_CHECKSUM_ARM64: checksums['pnpm-linux-arm64.tar.gz']!,
      PNPM_CHECKSUM_X64: checksums['pnpm-linux-x64.tar.gz']!,
      PNPM_VERSION: latest
    })
    setPackageKey('packageManager', `pnpm@${latest}`)
  },
  versions: pnpmReleases
    .filter(i => i.tag_name.startsWith('v'))
    .map(i => i.tag_name.slice(1))
})

let gradleReleases = await fetchJson<
  { broken: boolean; checksum: string; final: boolean; version: string }[]
>('https://services.gradle.org/versions/all')
await updateTool({
  current: getEnv('GRADLE_VERSION'),
  major: 'gradle',
  name: 'Gradle',
  update(latest) {
    setEnv({
      GRADLE_CHECKSUM: gradleReleases.find(i => i.version === latest)!.checksum,
      GRADLE_VERSION: latest
    })
  },
  versions: gradleReleases.filter(i => i.final && !i.broken).map(i => i.version)
})

let oldGradleConfig = read(GRADLE_CONFIG)

let gradlePlugin = await fetchText(
  `${GOOGLE}/maven2/com/android/application/com.android.application.gradle.plugin/maven-metadata.xml`
)
await updateTool({
  current: read(GRADLE_CONFIG).match(GRADLE_PLUGIN)![0],
  major: 'gradle',
  name: 'Android Gradle plugin',
  update(latest) {
    replace([GRADLE_CONFIG], GRADLE_PLUGIN, latest)
  },
  versions: gradlePlugin.match(/(?<=<version>)\d+\.\d+\.\d+(?=<)/g)!
})

let androidxBrowser = await fetchText(
  `${GOOGLE}/maven2/androidx/browser/browser/maven-metadata.xml`
)
await updateTool({
  current: read(GRADLE_CONFIG).match(ANDROIDX_BROWSER)![0],
  major: 'androidx',
  name: 'AndroidX Browser',
  update(latest) {
    replace([GRADLE_CONFIG], ANDROIDX_BROWSER, latest)
  },
  versions: androidxBrowser.match(/(?<=<version>)\d+\.\d+\.\d+(?=<)/g)!
})

if (FORCE || read(GRADLE_CONFIG) !== oldGradleConfig) {
  replace(
    ['android/gradle/verification-metadata.xml'],
    /(?<=<components>).*(?=<\/components>)/s,
    ''
  )
  execFileSync(
    'gradle',
    [
      '--write-verification-metadata',
      'sha256',
      'assembleDebug',
      'assembleRelease'
    ],
    { cwd: join(ROOT, 'android'), stdio: 'inherit' }
  )
}

let androidSdk = await fetchText(`${GOOGLE}/repository/repository2-3.xml`)
await updateTool({
  current: getEnv('ANDROID_PLATFORM_VERSION'),
  major: 'android',
  name: 'Android platform',
  async update(latest) {
    setEnv({
      ANDROID_PLATFORM_CHECKSUM: await fetchSha256(
        `${GOOGLE}/repository/platform-${latest}.zip`
      ),
      ANDROID_PLATFORM_VERSION: latest
    })
    let [major, minor] = latest.split(/[._]/)
    replace([GRADLE_CONFIG], /(?<=release\()\d+/, major!)
    replace([GRADLE_CONFIG], /(?<=minorApiLevel = )\d+/, minor!)
  },
  versions: androidSdk.match(/(?<=<url>platform-)\d+\.\d+_r\d+(?=\.zip)/g)!
})
await updateTool({
  current: getEnv('ANDROID_BUILD_TOOLS_VERSION'),
  major: 'android',
  name: 'Android build tools',
  async update(latest) {
    let archive = latest.replace(/(\.0){1,2}$/, '')
    setEnv({
      ANDROID_BUILD_TOOLS_CHECKSUM: await fetchSha256(
        `${GOOGLE}/repository/build-tools_r${archive}_linux.zip`
      ),
      ANDROID_BUILD_TOOLS_VERSION: latest
    })
    replace([GRADLE_CONFIG], /(?<=buildToolsVersion = ")[^"]+/, latest)
  },
  versions: androidSdk.match(/(?<=path="build-tools;)\d+\.\d+\.\d+(?=")/g)!
})

if (!updated) {
  process.stderr.write(styleText('gray', 'No updates available\n'))
}
