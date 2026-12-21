#!/usr/bin/env node
// Script to check size limits from `pnpm quick` only for big uncommitted
// changes, since the build takes 10 seconds.

import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { brotliCompressSync } from 'node:zlib'

if (process.env.SKIP_SIZE_LIMIT === '1') {
  process.stdout.write(
    'Skipping size limits on commit, since the build is slow\n'
  )
  process.exit(0)
}

const FOLDERS = ['api', 'core', 'landings', 'web']
const NOT_BUNDLED =
  /(^|\/)(test|stories|scripts|benchmark|demo|\.storybook)\/|\.test\.ts$|\.md$/

function git(...args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1e9 })
}

function run(...args: string[]): void {
  let result = spawnSync('pnpm', args, { stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

let changed = git(
  'status',
  '--porcelain',
  '--untracked-files=all',
  '--',
  'pnpm-lock.yaml',
  ...FOLDERS
)
  .split('\n')
  .filter(line => line !== '')
  .map(line => ({ code: line.slice(0, 2), path: line.slice(3) }))
  .filter(({ path }) => !NOT_BUNDLED.test(path))

let reason: string | undefined
if (changed.some(({ path }) => path === 'pnpm-lock.yaml')) {
  reason = 'dependencies changed'
}
let created = changed.find(({ code }) => code === '??' || code.includes('A'))
if (!reason && created) reason = `new ${created.path}`

if (!reason) {
  let file = ''
  let added = ''
  let removed = ''
  let diff = git(
    'diff',
    'HEAD',
    '--no-ext-diff',
    '--unified=0',
    '--',
    ...FOLDERS
  )
  for (let line of diff.split('\n')) {
    if (line.startsWith('diff --git ')) {
      file = line.slice(line.lastIndexOf(' b/') + 3)
    } else if (/^(\+\+\+|---) /.test(line) || NOT_BUNDLED.test(file)) {
      continue
    } else if (line.startsWith('+')) {
      added += line.slice(1) + '\n'
    } else if (line.startsWith('-')) {
      removed += line.slice(1) + '\n'
    }
  }
  let growth =
    brotliCompressSync(added).length - brotliCompressSync(removed).length
  if (growth >= 2000) {
    reason = `sources grew by ${(growth / 1000).toFixed(1)} kB`
  }
}

if (reason) {
  process.stdout.write(`Checking size limits, since ${reason}\n`)
  if (
    changed.some(({ path }) => path.startsWith('landings/')) ||
    !existsSync('landings/dist')
  ) {
    run('-F', 'landings', 'build', '--bypass-lock')
  }
  run('-F', 'web', 'build:web')
  run('-F', 'web', 'size')
}
