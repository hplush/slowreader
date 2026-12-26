#!/usr/bin/env node
// Claude Code Stop hook to make an agent put new checks into existing tests

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let input = JSON.parse(readFileSync(0, 'utf8')) as {
  hook_event_name: string
  session_id: string
  stop_hook_active: boolean
}
if (input.stop_hook_active) process.exit(0)

let root = join(import.meta.dirname, '..')

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' })
}

function isTest(line: string): boolean {
  return /^\s*(test|it)(\.\w+)?\(/.test(line)
}

let added: string[] = []
let file = ''
for (let line of git('diff', 'HEAD', '--no-ext-diff', '-U0').split('\n')) {
  if (line.startsWith('+++ ')) {
    file = line.slice(6)
  } else if (
    line.startsWith('+') &&
    file.endsWith('.test.ts') &&
    isTest(line.slice(1))
  ) {
    added.push(`${file}: ${line.slice(1).trim()}`)
  }
}
for (let untracked of git('ls-files', '--others', '--exclude-standard')
  .split('\n')
  .filter(i => i.endsWith('.test.ts'))) {
  for (let line of readFileSync(join(root, untracked), 'utf8').split('\n')) {
    if (isTest(line)) added.push(`${untracked}: ${line.trim()}`)
  }
}

let seenFile = join(tmpdir(), `claude-tests-${input.session_id}.json`)
let seen = new Set<string>(
  existsSync(seenFile)
    ? (JSON.parse(readFileSync(seenFile, 'utf8')) as string[])
    : []
)
let fresh = added.filter(i => !seen.has(i))
if (fresh.length > 0) {
  for (let i of fresh) seen.add(i)
  writeFileSync(seenFile, JSON.stringify([...seen]))
  // Changes made before the user’s message are not from this agent
  if (input.hook_event_name === 'UserPromptSubmit') process.exit(0)
  process.stderr.write(
    'You added new tests. Every test runs its setup again and makes CI ' +
      'slower. For each one, find an existing test with the same setup ' +
      'and try to put the new check there as one more step or assertion. ' +
      'Keep a new test only if no existing test fits.\n' +
      fresh.join('\n') +
      '\n'
  )
  process.exit(2)
}
