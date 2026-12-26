#!/usr/bin/env node
// Claude Code Stop hook to ask the user before adding outside modifiers.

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

const FILE = 'web/scripts/check-names.ts'

let root = join(import.meta.dirname, '..')

function getModifiers(code: string): string[] {
  let list = /OUTSIDE_MODIFIERS = new Set\(\[([^\]]*)\]/.exec(code)?.[1] ?? ''
  return Array.from(list.matchAll(/'([^']+)'/g), i => i[1]!)
}

let before = getModifiers(
  execFileSync('git', ['show', `HEAD:${FILE}`], { cwd: root, encoding: 'utf8' })
)
let added = getModifiers(readFileSync(join(root, FILE), 'utf8')).filter(
  i => !before.includes(i)
)

let seenFile = join(tmpdir(), `claude-modifiers-${input.session_id}.json`)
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
    `You added outside modifiers to ${FILE}. With them a parent restyles ` +
      'a component, and neither its props nor its stories show it. ' +
      'Remove them and add a variant and a story to the component instead. ' +
      'If an outside modifier is a much better architecture than all other ' +
      'ways, do not add it on your own: explain why and ask the user ' +
      'to approve it. Keep it only if the user has already approved it.\n' +
      fresh.join('\n') +
      '\n'
  )
  process.exit(2)
}
