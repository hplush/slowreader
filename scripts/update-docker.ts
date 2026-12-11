#!/usr/bin/env node
// Update images in FROM and COPY --from= inside Dockerfile and images with tag
// and hash in Dockerfile and GitHub workflows to a specific hash (and 1.2.3 tag
// to the latest version), and Wolfi packages in apk add to the latest version
// for security and having the same environment everywhere.

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { globSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { styleText } from 'node:util'

const ROOT = join(import.meta.dirname, '..')

const ACCEPT = [
  'application/vnd.oci.image.index.v1+json',
  'application/vnd.oci.image.manifest.v1+json',
  'application/vnd.docker.distribution.manifest.list.v2+json',
  'application/vnd.docker.distribution.manifest.v2+json'
].join(', ')

const FROM = /^\s*FROM\s+(?:--platform=\S+\s+)?(\S+)/i
const COPY = /^\s*COPY\s+--from=(\S+)/i
const PINNED = /([\w.-]+(?:\/[\w.-]+)+:[\w.-]+@sha256:[\da-f]{64})/
const PACKAGE = /(?<=apk add.*\s)([^-\s][^\s=]*)=(\S+)/g
const VERSION = /^\d+\.\d+\.\d+$/

function print(message: string): void {
  process.stdout.write(message + '\n')
}

interface Found {
  line: number
  text: string
}

interface Group {
  found: Found[]
  update(found: Found[]): Promise<string | undefined>
}

function printChanges(
  found: Found[],
  updated: string,
  same: string,
  show: (text: string) => string = text => text
): void {
  let old = new Set(found.map(i => i.text).filter(i => i !== updated))
  if (old.size === 0) print(styleText('gray', `  ${same}`))
  for (let text of old) {
    print(
      `  ${styleText(['red', 'bold'], show(text))} → ` +
        styleText(['green', 'bold'], show(updated))
    )
  }
}

function splitName(name: string): [string, string] {
  let slash = name.indexOf('/')
  let registry = name.slice(0, slash)
  if (registry === 'docker.io') {
    return ['registry-1.docker.io', name.slice(slash + 1)]
  }
  if (!registry.includes('.') && !registry.includes(':')) {
    return ['registry-1.docker.io', name]
  }
  return [registry, name.slice(slash + 1)]
}

async function getToken(
  challenge: string,
  repository: string
): Promise<string | undefined> {
  let realm = challenge.match(/realm="([^"]+)"/)?.[1]
  if (!realm) return undefined
  let url = new URL(realm)
  let service = challenge.match(/service="([^"]+)"/)?.[1]
  if (service) url.searchParams.set('service', service)
  let scope = challenge.match(/scope="([^"]+)"/)?.[1]
  url.searchParams.set('scope', scope ?? `repository:${repository}:pull`)
  let response = await fetch(url)
  if (!response.ok) return undefined
  let data = (await response.json()) as {
    access_token?: string
    token?: string
  }
  return data.token ?? data.access_token
}

async function loadFromRegistry(name: string, path: string): Promise<Response> {
  let [registry, repository] = splitName(name)
  let url = `https://${registry}/v2/${repository}/${path}`
  let headers: Record<string, string> = { accept: ACCEPT }
  let response = await fetch(url, { headers })
  if (response.status === 401) {
    let token = await getToken(
      response.headers.get('www-authenticate') ?? '',
      repository
    )
    if (token) {
      headers.authorization = `Bearer ${token}`
      response = await fetch(url, { headers })
    }
  }
  return response
}

async function getDigest(
  name: string,
  tag: string
): Promise<string | undefined> {
  let response = await loadFromRegistry(name, `manifests/${tag}`)
  let type = response.headers.get('content-type')?.split(';')[0]
  if (!response.ok || !type || !ACCEPT.includes(type)) return undefined
  let manifest = Buffer.from(await response.arrayBuffer())
  return 'sha256:' + createHash('sha256').update(manifest).digest('hex')
}

async function getLatestVersion(name: string): Promise<string | undefined> {
  let response = await loadFromRegistry(name, 'tags/list?n=1000')
  if (!response.ok) return undefined
  return ((await response.json()) as { tags: string[] }).tags
    .filter(i => VERSION.test(i))
    .toSorted((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .at(-1)
}

// Read tag from comment on previous line if image has no tag
function getTag(previous: string | undefined, name: string): string {
  let comment = previous?.match(/^\s*#\s*(\S+):([^@\s]+)\s*$/)
  if (comment && comment[1] === name) {
    return comment[2]!
  }
  return 'latest'
}

function imageGroup(
  name: string,
  tag: string,
  tagged: boolean
): Group['update'] {
  return async found => {
    let origin = tagged ? `${name}:${tag}` : name
    if (tagged && VERSION.test(tag)) {
      tag = (await getLatestVersion(name)) ?? tag
      origin = `${name}:${tag}`
    }
    let digest = await getDigest(name, tag)
    if (!digest) {
      print(styleText(['red', 'bold'], `  Could not get digest for ${tag}`))
      return undefined
    }
    let updated = `${origin}@${digest}`
    printChanges(found, updated, 'Already pinned to latest manifest digest')
    return updated
  }
}

let wolfi: Map<string, string> | undefined

// Wolfi has no API for a single package, only the index of all versions
async function loadWolfi(): Promise<Map<string, string>> {
  if (!wolfi) {
    wolfi = new Map()
    let response = await fetch(
      'https://packages.wolfi.dev/os/x86_64/APKINDEX.tar.gz'
    )
    let index = execFileSync('tar', ['-xzO', 'APKINDEX'], {
      input: Buffer.from(await response.arrayBuffer()),
      maxBuffer: Infinity
    }).toString()
    for (let [, name, version] of index.matchAll(/^P:(.+)\nV:(.+)$/gm)) {
      let latest = wolfi.get(name!)
      if (
        !latest ||
        version!.localeCompare(latest, 'en', { numeric: true }) > 0
      ) {
        wolfi.set(name!, version!)
      }
    }
  }
  return wolfi
}

function packageGroup(name: string): Group['update'] {
  return async found => {
    let version = (await loadWolfi()).get(name)
    if (!version) {
      print(styleText(['red', 'bold'], '  Could not find package in Wolfi'))
      return undefined
    }
    let updated = `${name}=${version}`
    printChanges(
      found,
      updated,
      `Already the latest version ${version}`,
      text => text.slice(name.length + 1)
    )
    return updated
  }
}

let files = globSync(
  ['**/Dockerfile', '.devcontainer/Dockerfile', '.github/workflows/*.yml'],
  {
    cwd: ROOT,
    exclude: ['**/node_modules/**', '**/dist/**']
  }
)

let printedGroup = false

for (let file of files) {
  let path = join(ROOT, file)
  let lines = readFileSync(path, 'utf-8').split('\n')
  let groups = new Map<string, Group>()

  function add(title: string, found: Found, update: Group['update']): void {
    let group = groups.get(title)
    if (group) {
      group.found.push(found)
    } else {
      groups.set(title, { found: [found], update })
    }
  }

  for (let [i, text] of lines.entries()) {
    if (text.includes('apk add')) {
      for (let [pinned, name] of text.matchAll(PACKAGE)) {
        add(name!, { line: i, text: pinned }, packageGroup(name!))
      }
    }
    let reference =
      text.match(FROM)?.[1] ?? text.match(COPY)?.[1] ?? text.match(PINNED)?.[1]
    if (!reference?.includes('/')) continue
    let origin = reference.split('@')[0]!
    let colon = origin.lastIndexOf(':')
    let tagged = colon > origin.lastIndexOf('/')
    let name = tagged ? origin.slice(0, colon) : origin
    let tag = tagged ? origin.slice(colon + 1) : getTag(lines[i - 1], origin)
    add(
      `${splitName(name)[1]}:${tag}`,
      { line: i, text: reference },
      imageGroup(name, tag, tagged)
    )
  }

  let changed = false
  for (let [title, group] of groups) {
    if (printedGroup) print('')
    printedGroup = true
    print(styleText('bold', title))
    for (let { line } of group.found) print(`${file}:${line + 1}`)
    let updated = await group.update(group.found)
    if (!updated) continue
    for (let { line, text } of group.found) {
      if (text !== updated) {
        let escaped = text.replaceAll(/[$()*+.?[\\\]^{|}]/g, '\\$&')
        let token = new RegExp(`(?<![^\\s=])${escaped}(?!\\S)`)
        lines[line] = lines[line]!.replace(token, updated)
        changed = true
      }
    }
  }
  if (changed) writeFileSync(path, lines.join('\n'))
}
