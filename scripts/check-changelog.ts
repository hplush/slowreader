#!/usr/bin/env node
// Claude Code Stop hook to make an agent re-read the whole changelog file
// it changed, because agents append a sentence per change instead of
// rewriting the file for users.

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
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
let changed = execFileSync(
  'git',
  [
    'diff',
    'HEAD',
    '--name-only',
    '--diff-filter=M',
    '--',
    'unreleased-changes/*.md',
    ':!unreleased-changes/README.md'
  ],
  { cwd: root, encoding: 'utf8' }
)
  .split('\n')
  .filter(Boolean)
  .map(file => {
    let content = readFileSync(join(root, file))
    return `${file} ${createHash('sha256').update(content).digest('hex')}`
  })

// Without it every answer of the session would stop on the same file
let seenFile = join(tmpdir(), `claude-changelog-${input.session_id}.json`)
let seen = new Set<string>(
  existsSync(seenFile)
    ? (JSON.parse(readFileSync(seenFile, 'utf8')) as string[])
    : []
)
let fresh = changed.filter(i => !seen.has(i))
if (fresh.length > 0) {
  for (let i of fresh) seen.add(i)
  writeFileSync(seenFile, JSON.stringify([...seen]))
  // Changes made before the user’s message are not from this agent
  if (input.hook_event_name === 'UserPromptSubmit') process.exit(0)
  process.stderr.write(
    'You changed an existing changelog file. Re-read it whole as a user, ' +
      'who never saw its earlier versions. It must be one story about what ' +
      'the user notices, grouped by topic, and its title must cover ' +
      'all of it. Do not append a sentence per change in the order ' +
      'you made them. Rewrite the file if it reads like a log of changes.\n' +
      fresh.map(i => i.split(' ')[0]).join('\n') +
      '\n'
  )
  process.exit(2)
}
