#!/usr/bin/env node
// Script to prepare new version for scripts/release.sh: move
// unreleased-changes/ to CHANGELOG.md, update the version, translate new texts,
// and commit it. Run it in Dev Container, because it needs the agent.

import { execFileSync, spawnSync } from 'node:child_process'
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { setTimeout } from 'node:timers/promises'

import { printAboveProgress } from './progress.ts'

const ROOT = join(import.meta.dirname, '..')
const REPO = 'hplush/slowreader'
const VERSION = /(?<=^export const VERSION = ').*(?='$)/m

function fail(message: string): never {
  printAboveProgress(message, 'error')
  process.exit(1)
}

function read(file: string): string {
  return readFileSync(join(ROOT, file), 'utf8')
}

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim()
}

function isSuccessful(command: string, ...args: string[]): boolean {
  return spawnSync(command, args, { cwd: ROOT, stdio: 'inherit' }).status === 0
}

function run(command: string, ...args: string[]): void {
  if (!isSuccessful(command, ...args)) process.exit(1)
}

async function fetchJson<Data>(url: string): Promise<Data> {
  let response = await fetch(url)
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
  return (await response.json()) as Data
}

async function confirm(question: string): Promise<void> {
  let terminal = createInterface({
    input: process.stdin,
    output: process.stdout
  })
  let answer = await terminal.question(`${question} [y/N] `).catch(() => '')
  terminal.close()
  if (answer !== 'y') process.exit(1)
}

function isReleased(version: string): boolean {
  return git('tag', '--list', version) !== ''
}

// It is not a CVE database check: Node.js marks releases with security fixes,
// so a newer one in the same line means that our version has known issues
async function checkNode(): Promise<void> {
  let current = read('.node-version').trim()
  let releases = await fetchJson<{ security: boolean; version: string }[]>(
    'https://nodejs.org/dist/index.json'
  )
  let fix = releases
    .filter(i => i.security)
    .map(i => i.version.slice(1))
    .filter(i => i.split('.')[0] === current.split('.')[0])
    .find(i => i.localeCompare(current, 'en', { numeric: true }) > 0)
  if (fix) {
    fail(`Node.js ${fix} is a security release, update by pnpm update-tools`)
  }
  printAboveProgress(`Node.js ${current} has no newer security release`)
}

// CI skips commits which change only paths-ignore from main.yml
function isSameForCi(commit: string): boolean {
  return (
    spawnSync(
      'git',
      ['diff', '--no-ext-diff', '--quiet', commit, 'HEAD', '--', '.'].concat(
        ':!*.md',
        ':!.vscode',
        ':!.githooks',
        ':!.devcontainer'
      ),
      { cwd: ROOT, stdio: 'ignore' }
    ).status === 0
  )
}

async function isDeployed(): Promise<boolean> {
  let manifest = await fetchJson<{ commit: string }>(
    'https://dev.slowreader.app/manifest.json'
  ).catch(() => undefined)
  return !!manifest && isSameForCi(manifest.commit)
}

async function checkCi(): Promise<void> {
  let answer = await fetchJson<{
    workflow_runs: {
      conclusion: null | string
      head_sha: string
      html_url: string
    }[]
  }>(
    `https://api.github.com/repos/${REPO}/actions/workflows/main.yml/runs` +
      '?branch=main&event=push&per_page=1'
  ).catch(() => undefined)
  let last = answer?.workflow_runs[0]
  if (!last?.conclusion || last.conclusion === 'success') return
  // Right after the push the last run can be from the previous commit
  if (isSameForCi(last.head_sha)) fail(`CI failed: ${last.html_url}`)
}

async function waitStaging(): Promise<void> {
  let head = git('rev-parse', 'HEAD')
  let remote = git(
    'ls-remote',
    `https://github.com/${REPO}.git`,
    'refs/heads/main'
  )
  if (!remote.startsWith(head)) fail('Push or pull main first')
  printAboveProgress(`Waiting for staging to deploy ${head.slice(0, 8)}`)
  for (let attempt = 0; !(await isDeployed()); attempt++) {
    // GitHub allows only 60 requests per hour without a token
    if (attempt % 4 === 0) await checkCi()
    await setTimeout(15_000)
  }
}

async function moveChanges(version: string): Promise<void> {
  let dir = mkdtempSync(join(tmpdir(), 'slowreader-release-'))
  let file = join(dir, 'changes.md')
  let printed = isSuccessful('./scripts/changelog.sh', version, file)
  let changes = printed ? readFileSync(file, 'utf8') : ''
  rmSync(dir, { recursive: true })
  if (!printed) process.exit(1)

  process.stdout.write('\n')
  await confirm(`Prepare ${version} with these changes?`)

  let [title, ...releases] = read('CHANGELOG.md').split('\n')
  writeFileSync(
    join(ROOT, 'CHANGELOG.md'),
    `${title}\n\n${changes}${releases.join('\n')}`
  )
  for (let name of readdirSync(join(ROOT, 'unreleased-changes'))) {
    if (name.endsWith('.md') && name !== 'README.md') {
      rmSync(join(ROOT, 'unreleased-changes', name))
    }
  }
  writeFileSync(
    join(ROOT, 'api/index.ts'),
    read('api/index.ts').replace(VERSION, version)
  )
}

let command = process.argv[2]
if (command && command !== 'fix') fail('Usage: pnpm prepare-release [fix]')
let branch = command === 'fix' ? 'release' : 'main'
if (git('branch', '--show-current') !== branch) {
  fail(`Switch to ${branch} branch`)
}

await checkNode()

let version = read('api/index.ts').match(VERSION)![0]
if (isReleased(version)) {
  if (git('status', '--porcelain') !== '') fail('Commit or stash changes first')
  let [major, date, patch] = version.split('.')
  if (command === 'fix') {
    version = `${major}.${date}.${Number(patch) + 1}`
  } else {
    let today = new Date().toISOString().slice(0, 10).replaceAll('-', '')
    version = `${major}.${today}.0`
    if (isReleased(version)) {
      fail(`${version} was already released, use pnpm prepare-release fix`)
    }
    // Changelog takes CVEs fixed by dependencies from the SBOM of staging
    await waitStaging()
  }
  await moveChanges(version)
} else {
  printAboveProgress(`${version} is not released yet, continue its preparation`)
}

run('node', '--no-experimental-webstorage', './scripts/translate.ts')
do {
  process.stdout.write(
    '\nCheck changes in the editor and pictures in .translations/\n'
  )
  await confirm('Commit them?')
} while (!isSuccessful('node', './scripts/check-translations.ts', '--strict'))

run('git', 'add', '-A')
if (command === 'fix') {
  run('git', 'commit', '-m', `Release ${version} version`)
  printAboveProgress('Run ./scripts/release.sh fix outside Dev Container')
} else {
  // The release commit is made by release.sh, when it knows the demo image
  run('git', 'commit', '-m', `Prepare ${version} release`)
  printAboveProgress('Run ./scripts/release.sh outside Dev Container')
}
