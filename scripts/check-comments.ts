#!/usr/bin/env node
// Claude Code Stop hook to make an agent re-read comments it added,
// because agents write comments, which report changes or repeat names.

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
  return execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
    cwd: root,
    encoding: 'utf8'
  })
}

function isComment(file: string, line: string): boolean {
  if (/\.(sh|ya?ml)$/.test(file)) return /^\s*#(?!!)/.test(line)
  if (!/\.(ts|js|svelte|css|html)$/.test(file)) return false
  return /^\s*(\/\/|\/\*|\*\s*\S|<!--)|\s\/\/\s/.test(line)
}

let added: string[] = []
let file = ''
let number = 0
for (let line of git('diff', 'HEAD', '--no-ext-diff', '-U0').split('\n')) {
  if (line.startsWith('+++ ')) {
    file = line.slice(6)
  } else if (line.startsWith('@@')) {
    number = Number(/\+(\d+)/.exec(line)![1])
  } else if (line.startsWith('+')) {
    if (isComment(file, line.slice(1))) {
      added.push(`${file}:${number}: ${line.slice(1).trim()}`)
    }
    number += 1
  }
}
for (let untracked of git('ls-files', '--others', '--exclude-standard')
  .split('\n')
  .filter(Boolean)) {
  readFileSync(join(root, untracked), 'utf8')
    .split('\n')
    .forEach((line, index) => {
      if (isComment(untracked, line)) {
        added.push(`${untracked}:${index + 1}: ${line.trim()}`)
      }
    })
}

// Without it every answer of the session would stop on the same comments
let seenFile = join(tmpdir(), `claude-comments-${input.session_id}.json`)
let seen = new Set<string>(
  existsSync(seenFile)
    ? (JSON.parse(readFileSync(seenFile, 'utf8')) as string[])
    : []
)
let fresh = added.filter(i => !seen.has(i.replace(/:\d+:/, ':')))
if (fresh.length > 0) {
  for (let i of fresh) seen.add(i.replace(/:\d+:/, ':'))
  writeFileSync(seenFile, JSON.stringify([...seen]))
  // Changes made before the user’s message are not from this agent
  if (input.hook_event_name === 'UserPromptSubmit') process.exit(0)
  process.stderr.write(
    'Re-read comments you added. A comment helps a reader answer ' +
      'the question they will have about this code. It is not a report ' +
      'about your changes. Ask yourself what questions a reader will have ' +
      'here. If a comment says what a function, variable, type field, ' +
      'or parameter is or does, rename it and delete the comment. ' +
      'If no reader would ask, delete it. An export can have a comment, ' +
      'but it must say where and how the app uses it, not repeat its name. ' +
      'Do it silently: do not tell the user what you kept, renamed, ' +
      'or deleted, and do not repeat your previous answer.\n' +
      fresh.join('\n') +
      '\n'
  )
  process.exit(2)
}
